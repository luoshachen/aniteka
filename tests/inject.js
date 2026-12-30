/* Выполняется в окне приложения раньше его кода: подменяет часы, таймеры, сеть и установку. */
(() => {
  const S = parent.SIM;
  const fail = (kind, e) => S.errors.push(`${kind}: ${e?.stack || e?.message || e}`);
  addEventListener('error', e => { if (e.message) fail('ошибка', e.error || e.message); });
  addEventListener('unhandledrejection', e => fail('необработанный отказ', e.reason));
  const log = console.error; console.error = (...a) => { fail('console.error', a.join(' ')); log(...a); };
  Object.defineProperty(navigator, 'serviceWorker', { value: { register: async () => {}, addEventListener() {}, controller: null } });
  Object.defineProperty(navigator, 'canShare', { value: () => false });
  Object.defineProperty(navigator, 'onLine', { get: () => S.online });
  HTMLAnchorElement.prototype.click = function () { if (this.download) S.downloads.push(this.download); else HTMLElement.prototype.click.call(this); };
  HTMLInputElement.prototype.click = function () { if (this.type !== 'file') HTMLElement.prototype.click.call(this); };
  if (!S.server) return;                       // обход настоящего каталога идёт с настоящей сетью
  const Real = Date;
  window.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(S.now()); }
    static now() { return S.now(); }
  };
  const st = window.setTimeout.bind(window);
  window.setTimeout = (f, ms = 0, ...a) => st(f, ms / S.speed, ...a);
  window.fetch = (u, o = {}) => (String(u).startsWith('https://shikimori.io') ? S.server.fetch(String(u).slice(20), o) : Promise.reject(new Error('лишний запрос ' + u)));
})();
