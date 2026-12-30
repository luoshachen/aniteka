"""Прогоняет проверки приложения в настоящем Chrome без окна.

    python tests/run.py                    тесты логики, виртуальный зритель, случайные нажатия
    python tests/run.py --seeds 5          то же на пяти разных наборах случайностей
    python tests/run.py --live             обход настоящего каталога Shikimori (медленно из-за ограничений сервера)
    python tests/run.py --open             только сервер: страницу проверок можно открыть в браузере и смотреть

Страница /sim/ отдаёт те же файлы приложения, но с подставными часами, сетью и сервером (inject.js).
"""
import argparse, http.server, json, os, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHROMES = [os.environ.get("CHROME", ""), "C:/Program Files/Google/Chrome/Application/chrome.exe",
           "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", shutil.which("google-chrome") or "", shutil.which("chromium") or ""]
done, report = threading.Event(), {}


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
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
            report.update(data)
            done.set()


Handler.extensions_map = {**Handler.extensions_map, ".js": "text/javascript", ".webmanifest": "application/manifest+json"}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("--seeds", type=int, default=2)
    p.add_argument("--first", type=int, default=1)
    p.add_argument("--only", default="")
    p.add_argument("--live", action="store_true")
    p.add_argument("--open", action="store_true")
    p.add_argument("--port", type=int, default=8771)
    p.add_argument("--timeout", type=int, default=560)
    o = p.parse_args()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", o.port), Handler)
    srv.handle_error = lambda *a: None  # закрытая посреди загрузки страница обрывает соединение, это не ошибка
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://localhost:{o.port}/tests/?seeds={o.seeds}&first={o.first}&only={o.only}{'&live=1' if o.live else ''}"
    if o.open:
        print(url)
        while True:
            time.sleep(3600)
    exe = next(c for c in CHROMES if c and Path(c).exists())
    # Chrome на Windows не читает HTTPS_PROXY сам, а без прокси Shikimori открывается не из всякой сети.
    proxy = ["--proxy-server=" + os.environ["HTTPS_PROXY"]] if o.live and os.environ.get("HTTPS_PROXY") else []
    profile = tempfile.mkdtemp(prefix="aniteka-")
    proc = subprocess.Popen([exe, "--headless=new", "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check", "--mute-audio",
                             "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--window-size=460,1000", *proxy, url],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok = done.wait(o.timeout)
    proc.terminate()
    try:
        proc.wait(10)
    except subprocess.TimeoutExpired:
        proc.kill()
    shutil.rmtree(profile, ignore_errors=True)
    if not ok:
        print("Проверки не уложились в отведённое время")
        return 2
    print(f"\nПройдено: {report['passed']}, ошибок: {len(report['failed'])}")
    return 1 if report["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
