"""Прогоняет проверки приложения в настоящем Chrome без окна.

    python tests/run.py                    тесты логики, виртуальный зритель, случайные нажатия
    python tests/run.py --seeds 5          то же на пяти разных наборах случайностей
    python tests/run.py --live             обход настоящего каталога Shikimori (медленно из-за ограничений сервера)
    python tests/run.py --open             только сервер: страницу проверок можно открыть в браузере и смотреть

Страница /sim/ отдаёт те же файлы приложения, но с подставными часами, сетью и сервером (inject.js).
"""
import argparse, http.server, json, os, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
CHROMES = [os.environ.get("CHROME", ""), "C:/Program Files/Google/Chrome/Application/chrome.exe",
           "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", shutil.which("google-chrome") or "", shutil.which("chromium") or ""]
reports = {}
KEEP_FRESH = False


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True


class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # соединение живёт долго: симуляция перезапускает приложение сотни раз

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        # Профиль Chrome у каждого прогона новый, поэтому кэш не может подсунуть вчерашний код.
        self.send_header("Cache-Control", "no-store" if KEEP_FRESH else "max-age=3600")
        super().end_headers()

    def translate_path(self, path):
        return super().translate_path("/app/" + path[5:] if path.startswith("/sim/") else path)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ("/sim/", "/live/"):
            html = (ROOT / "app/index.html").read_text("utf-8")
            if path == "/live/":
                html = html.replace("<head>", '<head><base href="/app/">')
            body = html.replace("<head>", '<head><script src="/tests/inject.js"></script>', 1).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif path == "/sim/js/config.js":
            body = b"export const CONFIG = { clientId: 'test', clientSecret: 'test' };"
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(204)
        self.end_headers()
        if "line" in data:
            print(data["line"], flush=True)
        else:
            reports[data["job"]] = data


Handler.extensions_map = {**Handler.extensions_map, ".js": "text/javascript", ".webmanifest": "application/manifest+json"}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("--seeds", type=int, default=2)
    p.add_argument("--jobs", type=int, default=max(1, min(4, (os.cpu_count() or 2) // 2)))
    p.add_argument("--first", type=int, default=1)
    p.add_argument("--only", default="")
    p.add_argument("--live", action="store_true")
    p.add_argument("--open", action="store_true")
    p.add_argument("--port", type=int, default=8771)
    p.add_argument("--timeout", type=int, default=560)
    o = p.parse_args()
    global KEEP_FRESH
    KEEP_FRESH = o.open
    srv = Server(("127.0.0.1", o.port), Handler)
    srv.handle_error = lambda *a: None  # закрытая посреди загрузки страница обрывает соединение, это не ошибка
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{o.port}/tests/"
    if o.open:
        print(base + "?logic=1&list=1")
        while True:
            time.sleep(3600)
    exe = next(c for c in CHROMES if c and Path(c).exists())
    # Chrome на Windows не читает HTTPS_PROXY сам, а без прокси Shikimori открывается не из всякой сети.
    proxy = ["--proxy-server=" + os.environ["HTTPS_PROXY"]] if o.live and os.environ.get("HTTPS_PROXY") else []
    jobs = 1 if o.live else max(1, min(o.jobs, o.seeds))
    running, started = [], time.time()
    for j in range(jobs):
        # Наборы делятся поровну, проверки логики достаются первому окну.
        mine = [o.first + k for k in range(o.seeds) if k % jobs == j]
        url = f"{base}?job={j}&list={','.join(map(str, mine))}&only={quote(o.only)}{'&live=1' if o.live else ''}{'&logic=1' if j == 0 else ''}"
        profile = tempfile.mkdtemp(prefix="aniteka-")
        proc = subprocess.Popen([exe, "--headless=new", "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check", "--mute-audio",
                                 "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--window-size=460,1000", *proxy, url],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        running.append((proc, profile))
    while len(reports) < jobs and time.time() - started < o.timeout:
        time.sleep(0.2)
    for proc, profile in running:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(profile, ignore_errors=True)
    passed, failed = sum(r["passed"] for r in reports.values()), sum((r["failed"] for r in reports.values()), [])
    hits = sum((r["hits"] for r in reports.values()), [])
    if len(hits) >= 6:
        # Одному зрителю подборка может не угадать, поэтому попадание во вкус оценивается по всем вместе.
        a, b = (sum(h[k] for h in hits) / len(hits) for k in (0, 1))
        good = a > b * 1.5
        print(f"  {'верно  ' if good else 'ОШИБКА '} подборка по вкусу: {a:.0%} при {b:.0%} в каталоге, зрителей {len(hits)}")
        passed, failed = passed + good, failed + ([] if good else ["подборка по вкусу"])
    if len(reports) < jobs:
        print(f"Не уложились в отведённое время: окон {jobs - len(reports)} из {jobs}")
        return 2
    print(f"\nПройдено: {passed}, ошибок: {len(failed)}, время {time.time() - started:.0f} с")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
