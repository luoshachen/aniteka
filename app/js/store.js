import * as api from './api.js';

const KEY = 'aniteka.v1';
const empty = () => ({
  rates: {}, removed: [], log: [], comments: [], recent: [],
  profile: { name: '', status: '', avatar: '', since: Date.now() },
});

export const STATUSES = [
  ['watching', 'Смотрю'], ['planned', 'В планах'], ['completed', 'Просмотрено'],
  ['on_hold', 'Отложено'], ['dropped', 'Брошено'],
];
export const statusName = s => (STATUSES.find(x => x[0] === group(s)) || [])[1];
export const group = s => (s === 'rewatching' ? 'watching' : s);

let db = empty();
try { db = { ...empty(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* первый запуск */ }

export let rev = 0;
const subs = new Set();
export const onChange = f => subs.add(f);

function save() {
  rev++;
  let ok = true;
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { ok = false; }
  subs.forEach(f => f(ok));
}
save();

export const average = a => {
  const s = a.scoresStats;
  if (!s) return a.avg || 0;
  let n = 0, sum = 0;
  for (const x of s) { n += x.count; sum += x.count * x.score; }
  return n ? sum / n / 2 : 0;
};

/** Краткая копия тайтла: списки и статистика работают без сети. */
const snap = a => (a.scoresStats || a.poster ? {
  id: String(a.id), russian: a.russian, name: a.name, kind: a.kind, status: a.status,
  episodes: a.episodes, episodesAired: a.episodesAired, duration: a.duration,
  year: a.airedOn ? a.airedOn.year : a.year, posterUrl: a.poster ? a.poster.mainUrl : a.posterUrl,
  genres: a.genres || [], avg: average(a),
} : a);

export const profile = () => db.profile;
export const setProfile = p => { Object.assign(db.profile, p); save(); };
export const get = id => db.rates[id];
export const all = () => Object.values(db.rates);
export const inList = s => all().filter(e => group(e.status) === s);
export const comments = () => db.comments;
export const recent = () => db.recent;
export function addRecent(q) {
  db.recent = [q, ...db.recent.filter(x => x !== q)].slice(0, 8);
  save();
}
export const clearRecent = () => { db.recent = []; save(); };
export function addComment(c) { db.comments.unshift(c); save(); }

const WATCHING = ['watching', 'rewatching'];

/** Записывает просмотренные серии в динамику. Отмена в тот же день убирает их обратно. */
function record(id, d) {
  if (d > 0) {
    db.log.push({ t: Date.now(), id, n: d });
    if (db.log.length > 5000) db.log.splice(0, db.log.length - 5000);
  }
  const today = new Date().setHours(0, 0, 0, 0);
  for (let i = db.log.length - 1; d < 0 && i >= 0 && db.log[i].t >= today; i--) {
    const x = db.log[i];
    if (x.id !== id) continue;
    const k = Math.min(-d, x.n);
    d += k; x.n -= k;
    if (!x.n) db.log.splice(i, 1);
  }
}

export function update(anime, patch) {
  const id = String(anime.id), now = Date.now(), cur = db.rates[id];
  const e = cur ? { ...cur } : { id, status: 'planned', episodes: 0, score: 0, rewatches: 0, createdAt: now };
  e.a = snap(anime);
  const total = e.a.episodes || 0, was = e.episodes;
  if (patch.status && (!cur || group(cur.status) !== patch.status)) {
    e.status = patch.status;
    if (e.status === 'completed') e.episodes = total || Math.max(was, e.a.episodesAired || 0);
    // Просмотренное снова смотрят или откладывают с первой серии.
    if (e.status === 'planned' || (cur?.status === 'completed' && e.status === 'watching')) e.episodes = 0;
  }
  if (patch.episodes !== undefined) {
    const n = Math.max(0, Math.min(total || 1e4, Math.trunc(patch.episodes) || 0));
    if (n !== was) {
      e.episodes = n;
      if (total && n === total) e.status = 'completed';
      else if (e.status === 'completed' || (n > 0 && !WATCHING.includes(e.status))) e.status = 'watching';
    }
  }
  if (patch.score !== undefined) {
    e.score = Math.max(0, Math.min(10, patch.score));
    e.scoredAt = e.score ? now : 0;
    if (!cur && e.score) {
      e.status = e.a.status === 'released' ? 'completed' : 'watching';
      if (e.status === 'completed') e.episodes = total;
    }
  }
  // Серии тайтла, который смотрели раньше приложения, в динамику не попадают.
  const d = e.episodes - was;
  if (d > 0 && patch.episodes !== undefined && d === 1) record(id, 1);
  else if (d > 0 && cur && WATCHING.includes(cur.status) && was > 0) record(id, d);
  else if (d < 0 && patch.episodes !== undefined) record(id, d);
  e.updatedAt = e.touched = now;
  e.dirty = (e.dirty || 0) + 1;
  // Если тайтл убрали и вернули до отправки, старая запись на сервере остаётся в работе.
  const back = db.removed.find(r => r.id === id);
  if (back) { e.rateId = back.rateId; db.removed = db.removed.filter(r => r !== back); }
  db.rates[id] = e;
  save();
  flush();
  return e;
}

const goneAt = new Map();
export function remove(id) {
  const e = db.rates[id];
  if (!e) return;
  // Номера записи может не быть, если ответ на добавление потерялся. Тогда он выясняется при отправке.
  if (e.rateId || db.linked) db.removed.push({ id, rateId: e.rateId });
  goneAt.set(id, Date.now());
  delete db.rates[id];
  save();
  flush();
}

/** Обновляет сведения о тайтле, не трогая отметки. */
export function touch(anime) {
  const e = db.rates[anime.id];
  if (!e) return;
  const s = snap(anime);
  if (JSON.stringify(s) !== JSON.stringify(e.a)) { e.a = s; save(); }
}

/* ---------- Обмен с Shikimori ---------- */

/* Отправка начинается только после первой сверки с сервером: до неё неизвестно,
   какие тайтлы там уже есть. db.linked хранит номер учётной записи, с которой сверились. */
let busy = null, pulling = null, again = 0;
const linked = () => api.me() && db.linked === api.me().id;

export function flush() {
  if (!linked() || !navigator.onLine) return Promise.resolve();
  // Пока идёт сверка, отправка ждёт: иначе устаревший ответ сервера затёр бы новую отметку.
  if (pulling) return pulling.catch(() => {}).then(flush);
  clearTimeout(again);
  busy ||= push().catch(() => { again = setTimeout(flush, 30000); }).finally(() => { busy = null; });
  return busy;
}

// Отказ по одному тайтлу не должен задерживать остальные, а сбой связи останавливает очередь.
const refused = e => e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status);

async function push() {
  const skip = new Set();
  while (linked()) {
    const r = db.removed.find(x => !skip.has(x));
    if (r) {
      try {
        r.rateId ||= (await api.findRate(r.id))?.id;
        if (r.rateId) await api.dropRate(r.rateId);
      } catch (e) {
        if (!refused(e)) throw e;
        if (e.status !== 404) { skip.add(r); continue; }
      }
      db.removed = db.removed.filter(x => x !== r);
      save();
      continue;
    }
    const e = all().find(x => x.dirty && !skip.has(x.id));
    if (!e) return;
    const mark = e.dirty, id = e.id;
    let res;
    try { res = await api.pushRate(e); } catch (err) {
      if (!refused(err)) throw err;
      const now = db.rates[id];
      if (err.status === 404 && e.rateId) { if (now) delete now.rateId; continue; }
      const there = e.rateId ? null : await api.findRate(id);
      if (there && now) now.rateId = there.id; else skip.add(id);
      continue;
    }
    const now = db.rates[id];
    if (!now) {
      const gone = db.removed.find(x => x.id === id);
      if (gone) gone.rateId = res.id; else if (!e.rateId) db.removed.push({ id, rateId: res.id });
      save();
      continue;
    }
    now.rateId = res.id;
    if (now.dirty === mark) {
      delete now.dirty;
      Object.assign(now, { status: res.status, episodes: res.episodes, score: res.score });
    }
    save();
  }
}

export let pulledAt = 0;
export function pull() {
  if (!api.me()) return Promise.resolve();
  pulling ||= Promise.resolve(busy).then(merge).finally(() => { pulling = null; });
  return pulling.then(flush);
}

async function merge() {
  const from = Date.now(), user = api.me().id;
  const remote = await api.remoteRates();
  // Сведения о новых тайтлах запрашиваем заранее, чтобы списки обновились целиком или никак.
  const missing = remote.map(r => String(r.target_id)).filter(id => !db.rates[id]?.a);
  const found = new Map((missing.length ? await api.byIds(missing) : []).map(a => [String(a.id), snap(a)]));
  if (api.me()?.id !== user) return;

  const first = db.linked !== user;
  if (first) {
    for (const e of all()) { delete e.rateId; }
    db.removed = [];
  }
  const seen = new Set(), pending = new Set(db.removed.map(r => r.id));
  for (const r of remote) {
    const id = String(r.target_id), e = db.rates[id], at = Date.parse(r.updated_at);
    seen.add(id);
    // Отметки, сделанные во время сверки, новее полученного ответа.
    if (pending.has(id) || goneAt.get(id) >= from) continue;
    // Неотправленная отметка важнее ответа сервера. Даты сравниваются только при первом входе,
    // когда на телефоне и на сайте могли независимо сложиться разные списки.
    if (e && (e.touched >= from || (e.dirty && (!first || e.updatedAt > at)))) { e.rateId = r.id; continue; }
    const a = e?.a || found.get(id);
    if (!a) continue;
    db.rates[id] = {
      id, rateId: r.id, status: r.status, episodes: r.episodes, score: r.score, rewatches: r.rewatches || 0,
      createdAt: Date.parse(r.created_at), updatedAt: at,
      scoredAt: e && e.score === r.score ? e.scoredAt : (r.score ? at : 0), a,
    };
  }
  for (const e of all()) {
    if (seen.has(e.id) || e.touched >= from) continue;
    if (e.rateId && !e.dirty) delete db.rates[e.id];
    else e.dirty ||= 1;
  }
  db.linked = user;
  pulledAt = Date.now();
  save();
}

/* ---------- Резервная копия ---------- */

export const dump = () => JSON.stringify({ app: 'aniteka', version: 1, ...db }, null, 1);

const int = (v, max = 1e5) => Math.min(max, Math.max(0, Math.trunc(Number(v)) || 0));
const str = (v, n = 1000) => (typeof v === 'string' ? v.slice(0, n) : '');
const arr = v => (Array.isArray(v) ? v : []);
export function restore(text) {
  const d = JSON.parse(text);
  if (d?.app !== 'aniteka' || !d.rates || typeof d.rates !== 'object') throw new Error('format');
  const next = empty(), known = [...STATUSES.map(s => s[0]), 'rewatching'];
  for (const e of Object.values(d.rates)) {
    if (!/^\d+$/.test(e?.id) || !known.includes(e.status) || !e.a) continue;
    const a = e.a, id = String(e.id);
    next.rates[id] = {
      id, status: e.status, episodes: int(e.episodes), score: int(e.score, 10), rewatches: int(e.rewatches),
      createdAt: int(e.createdAt, 1e14), updatedAt: int(e.updatedAt, 1e14), scoredAt: int(e.scoredAt, 1e14), dirty: 1,
      ...(e.rateId ? { rateId: int(e.rateId, 1e12) } : {}),
      a: {
        id, russian: str(a.russian), name: str(a.name), kind: str(a.kind, 20), status: str(a.status, 20),
        episodes: int(a.episodes), episodesAired: int(a.episodesAired), duration: int(a.duration), year: int(a.year) || null,
        posterUrl: /^https:\/\//.test(a.posterUrl) ? a.posterUrl : '', avg: Math.min(5, Math.max(0, Number(a.avg) || 0)),
        genres: arr(a.genres).filter(g => /^\d+$/.test(g?.id)).map(g => ({ id: String(g.id), russian: str(g.russian, 60), kind: str(g.kind, 20) })),
      },
    };
  }
  next.log = arr(d.log).filter(x => next.rates[x?.id]).map(x => ({ t: int(x.t, 1e14), id: String(x.id), n: int(x.n) || 1 }));
  next.comments = arr(d.comments).filter(c => /^\d+$/.test(c?.anime)).map(c => ({ id: int(c.id, 1e12), anime: String(c.anime), title: str(c.title), text: str(c.text, 20000), t: int(c.t, 1e14) }));
  next.recent = arr(d.recent).filter(x => typeof x === 'string').slice(0, 8);
  const p = d.profile || {};
  next.profile = { name: str(p.name, 30), status: str(p.status, 80), avatar: /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(p.avatar) ? p.avatar : '', since: int(p.since, 1e14) || Date.now() };
  if (d.linked) next.linked = d.linked;
  db = next;
  save();
  if (api.me()) pull().catch(() => {});
}
export const wipe = () => { db = empty(); save(); };

/* ---------- Статистика и вкус ---------- */

export function stats() {
  const list = all().filter(e => e.a);
  const by = Object.fromEntries(STATUSES.map(([s]) => [s, 0]));
  let episodes = 0, minutes = 0, tags = 0;
  const cnt = {};
  for (const e of list) {
    by[group(e.status)]++;
    episodes += e.episodes;
    minutes += e.episodes * (e.a.duration || 0);
    if (e.status === 'planned') continue;
    for (const g of e.a.genres) {
      tags++;
      (cnt[g.id] ||= { ...g, n: 0 }).n++;
    }
  }
  const top = (kind, k) => Object.values(cnt).filter(g => g.kind === kind)
    .sort((a, b) => b.n - a.n).slice(0, k)
    .map(g => ({ id: g.id, name: g.russian.toLowerCase(), pct: Math.round(g.n / tags * 100) }));
  const days = [];
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13);
  for (let i = 0; i < 14; i++) {
    const from = d.getTime(); d.setDate(d.getDate() + 1);
    const to = d.getTime();
    days.push({ day: from, n: db.log.reduce((n, x) => n + (x.t >= from && x.t < to ? x.n || 1 : 0), 0) });
  }
  return { total: list.length, by, episodes, minutes, days, genres: top('genre', 3), audience: top('demographic', 1), themes: top('theme', 2) };
}

/** Вес жанров: насколько тайтлы жанра нравятся больше обычного. Оценка весит больше, чем место в списке,
    а жанр из одного случайного тайтла не перевешивает тот, который смотрят постоянно. */
export function taste() {
  const list = all().filter(e => e.a);
  const like = e => (e.score ? (e.score - 5.5) / 2
    : { completed: 0.3, watching: 0.4, rewatching: 1, planned: 0.2, on_hold: 0, dropped: -1 }[e.status]);
  const mean = list.length ? list.reduce((n, e) => n + like(e), 0) / list.length : 0;
  const sum = {}, w = {};
  for (const e of list) {
    for (const g of e.a.genres) {
      if (g.kind === 'demographic' || g.id === '114') continue;
      const x = (sum[g.id] ||= { n: 0, v: 0 });
      x.n++; x.v += like(e) - mean * 0.6;
    }
  }
  for (const [g, x] of Object.entries(sum)) w[g] = x.v / Math.sqrt(x.n + 5);
  return w;
}
