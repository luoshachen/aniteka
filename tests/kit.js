import { Server } from './server.js';

export const SIM = window.SIM = {
  speed: 100, base: Date.parse('2027-01-10T12:00:00'), t0: performance.now(), online: true, server: null, errors: [], downloads: [],
  now() { return Math.floor(this.base + (performance.now() - this.t0) * this.speed); },
  skip(ms) { this.base += ms; },
};
window.boom = () => SIM.errors.push('выполнился чужой код');
export const real = ms => new Promise(r => setTimeout(r, ms));
/** Ждёт в часах приложения. */
export const wait = ms => real(ms / SIM.speed);
export async function until(f, what, limit = 8000) {
  const end = performance.now() + limit;
  for (let v; ;) {
    if ((v = await f())) return v;
    if (performance.now() > end) throw new Error('не дождались: ' + what);
    await real(8);
  }
}
export const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: получили ${JSON.stringify(a)}, ждали ${JSON.stringify(b)}`); };
export const ok = (v, what) => { if (!v) throw new Error(what); };

export function reset(seed, o) {
  localStorage.clear();
  Object.assign(SIM, { speed: 100, base: Date.parse('2027-01-10T12:00:00'), t0: performance.now(), online: true, errors: [], downloads: [] });
  SIM.server = new Server(SIM, seed, o);
}

/** Открывает приложение как после запуска со значка. Память телефона сохраняется. */
export async function open(hash = '', page = '/sim/') {
  const stage = document.getElementById('stage');
  stage.replaceChildren();
  const f = document.createElement('iframe');
  f.src = page + '?' + Math.random() + hash;
  const loaded = new Promise(r => { f.onload = r; });
  stage.append(f);
  await loaded;
  const win = f.contentWindow, mod = n => win.eval(`import('/${page === '/sim/' ? 'sim' : 'app'}/js/${n}.js')`);
  win.boom = window.boom;
  const [store, api, ui, router] = await Promise.all(['store', 'api', 'ui', 'router'].map(mod));
  const doc = win.document, q = s => doc.querySelector(s), all = s => [...doc.querySelectorAll(s)];
  await until(() => q('#app main'), 'первый экран');
  const app = {
    win, doc, store, api, ui, q, all, go: router.go,
    click(s) { const e = typeof s === 'string' ? q(s) : s; if (!e) throw new Error('нет элемента ' + s); e.click(); },
    async tap(s, what) { const e = await until(() => q(s), what || s); e.click(); },
    type(s, v) { const e = q(s); e.value = v; e.dispatchEvent(new win.Event('input', { bubbles: true })); e.dispatchEvent(new win.Event('change', { bubbles: true })); },
    idle: () => until(() => !q('#app .load'), 'конец загрузки', 15000),
    async sheet(action) { await until(() => q('.shade.on .sheet'), 'шторка'); q(`.shade.on [data-do="${action}"]`).click(); await until(() => !q('.shade.on'), 'закрытие шторки'); await wait(250); },
    async login() { this.go('#/settings'); await this.tap('[data-act=login]'); await until(() => q('.shade.on input'), 'поле кода'); q('.shade.on input').value = 'верный'; q('.shade.on [data-do=ok]').click(); await until(() => api.me(), 'вход'); },
    async settle() { await store.flush(); await until(() => !api.me() || !store.all().some(e => e.dirty), 'отправка списков', 20000); },
  };
  return app;
}

const LISTS = ['watching', 'rewatching', 'planned', 'completed', 'on_hold', 'dropped'];
/** Правила, которые верны всегда, что бы ни нажимали. */
export function check(app) {
  const bad = SIM.errors.splice(0);
  const text = app.q('#app').innerText, html = app.q('#app').innerHTML;
  const m = text.match(/.{0,30}\b(undefined|NaN|null|Infinity)\b.{0,30}|\[object .{0,20}/);
  if (m) bad.push('мусор в тексте: ' + m[0]);
  if (/(href|src|class|data-id)="[^"]*\b(undefined|NaN|null)\b/.test(html)) bad.push('мусор в разметке: ' + html.match(/[^<]*="[^"]*\b(undefined|NaN|null)\b[^>]*/)[0].slice(0, 160));
  if (app.all('#app > main').length !== 1) bad.push('на экране не один раздел');
  if (app.doc.documentElement.scrollWidth > app.win.innerWidth) bad.push('экран шире телефона');
  const W = app.win.innerWidth;
  for (const e of app.all('#app main *, .shade.on .sheet *')) {
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > W + 1 || r.left < -1) && !e.closest('.strip,.tabs,.chips.on-top,.seg,.bg,svg')) { bad.push(`вылезает за край: ${e.tagName}.${e.className} «${e.textContent.trim().slice(0, 40)}» на ${app.win.location.hash}`); break; }
  }
  const s = app.store.stats();
  let sum = 0;
  for (const e of app.store.all()) {
    const total = e.a?.episodes || 0;
    if (!e.a) bad.push('тайтл без сведений ' + e.id);
    if (!LISTS.includes(e.status)) bad.push('чужой список ' + e.status);
    if (!Number.isInteger(e.episodes) || e.episodes < 0 || (total && e.episodes > total)) bad.push(`серии ${e.episodes} из ${total} у ${e.id}`);
    if (!Number.isInteger(e.score) || e.score < 0 || e.score > 10) bad.push('оценка ' + e.score);
    sum += e.episodes;
  }
  if (s.episodes !== sum || Object.values(s.by).reduce((a, b) => a + b, 0) !== s.total) bad.push('статистика не сходится со списками');
  const saved = JSON.parse(localStorage.getItem('aniteka.v1'));
  if (JSON.stringify(Object.keys(saved.rates)) !== JSON.stringify(app.store.all().map(e => e.id))) bad.push('память телефона отстала от экрана');
  if (bad.length) throw new Error([...new Set(bad)].slice(0, 4).join('\n      '));
}
