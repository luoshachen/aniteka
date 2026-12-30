import { CONFIG } from './config.js';

export const HOST = 'https://shikimori.io';
const REDIRECT = 'urn:ietf:wg:oauth:2.0:oob';
const AUTH_KEY = 'aniteka.auth';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Shikimori допускает 5 запросов в секунду и 90 в минуту. Держимся чуть ниже обоих пределов.
let slots = [];
async function slot() {
  const now = Date.now();
  slots = slots.filter(t => t > now - 60000);
  const at = Math.max(now, slots.length ? slots[slots.length - 1] + 230 : 0, slots.length >= 80 ? slots[slots.length - 80] + 60000 : 0);
  slots.push(at);
  if (at > now) await sleep(at - now);
}

export class ApiError extends Error {
  constructor(status, body) { super('HTTP ' + status); this.status = status; this.body = body; }
}

async function raw(path, { method = 'GET', body, token } = {}) {
  for (let attempt = 0; ; attempt++) {
    await slot();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = 'Bearer ' + token;
      const res = await fetch(HOST + path, {
        method, headers, credentials: 'omit', signal: ctl.signal,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status === 429 && attempt < 5) {
        await sleep((Number(res.headers.get('Retry-After')) || 2 * (attempt + 1)) * 1000);
        continue;
      }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { /* не JSON */ }
      if (!res.ok) throw new ApiError(res.status, data);
      return data;
    } finally { clearTimeout(timer); }
  }
}

/* ---------- Каталог ---------- */

const memo = new Map();
async function gql(query, ttl = 5 * 60000) {
  const hit = memo.get(query);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const res = await raw('/api/graphql', { method: 'POST', body: { query } });
  if (!res || !res.data) throw new ApiError(200, res);
  if (memo.size > 120) memo.delete(memo.keys().next().value);
  memo.set(query, { t: Date.now(), v: res.data });
  return res.data;
}

const CARD = `id russian name kind status episodes episodesAired duration airedOn{year date}
  poster{mainUrl} genres{id russian kind} scoresStats{score count}`;
const ROW = CARD + ' description';

function args(o) {
  return Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== '' && v !== null)
    .map(([k, v]) => `${k}:${['order', 'limit', 'page', 'censored'].includes(k) ? v : JSON.stringify(String(v))}`)
    .join(',');
}

const KINDS = '!music,!pv,!cm';
const base = { limit: 20, censored: true, kind: KINDS };

export async function list(filter) {
  return (await gql(`{animes(${args({ ...base, ...filter })}){${ROW}}}`)).animes;
}

/** Несколько подборок одним запросом. */
export async function lists(filters) {
  const q = filters.map((f, i) => `l${i}:animes(${args({ ...base, ...f })}){${ROW}}`).join(' ');
  const d = await gql(`{${q}}`);
  return filters.map((_, i) => d['l' + i]);
}

export async function byIds(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    out.push(...(await gql(`{animes(${args({ ids: part.join(','), limit: 50 })}){${CARD}}}`)).animes);
  }
  return out;
}

export async function title(id) {
  const d = await gql(`{animes(${args({ ids: id, limit: 1 })}){${CARD}
    english rating origin season nextEpisodeAt descriptionHtml score studios{name}
    statusesStats{status count} screenshots{originalUrl x332Url} videos{kind name url imageUrl}
    chronology{id russian name kind airedOn{year date} poster{mainUrl}}
    personRoles{rolesRu person{name russian}} topic{id commentsCount}}}`);
  if (!d.animes[0]) throw new ApiError(404);
  return d.animes[0];
}

export async function similar(a) {
  const rows = await raw(`/api/animes/${a.id}/similar`);
  const ids = rows.slice(0, 12).map(r => String(r.id));
  if (!ids.length) {
    // Похожие никто не указал: берём популярное с теми же жанрами, кроме частей этой же франшизы.
    const genre = a.genres.filter(g => g.kind !== 'demographic').slice(0, 3).map(g => g.id).join(',');
    if (!genre) return [];
    return list({ genre, order: 'popularity', limit: 12, excludeIds: [a.id, ...a.chronology.map(c => c.id)].join(',') });
  }
  const found = new Map((await byIds(ids)).map(a => [a.id, a]));
  return ids.map(i => found.get(i)).filter(Boolean);
}

export async function genres() {
  return (await gql('{genres(entryType:Anime){id russian kind}}', 864e5)).genres;
}

export function comments(topicId, page, limit = 20) {
  // Shikimori добавляет одну лишнюю запись, если есть следующая страница.
  return raw(`/api/comments?commentable_id=${topicId}&commentable_type=Topic&page=${page}&limit=${limit}&desc=1`);
}

/* ---------- Учётная запись ---------- */

let auth = null;
try { auth = JSON.parse(localStorage.getItem(AUTH_KEY)); } catch { /* пусто */ }
let expired = () => {};
export const onExpired = f => { expired = f; };
const saveAuth = a => {
  auth = a;
  if (a) localStorage.setItem(AUTH_KEY, JSON.stringify(a)); else localStorage.removeItem(AUTH_KEY);
};

export const canLogin = () => Boolean(CONFIG.clientId && CONFIG.clientSecret);
export const me = () => (auth ? auth.user : null);
export const loginUrl = () => `${HOST}/oauth/authorize?client_id=${encodeURIComponent(CONFIG.clientId)}` +
  `&redirect_uri=${encodeURIComponent(REDIRECT)}&response_type=code&scope=user_rates+comments`;

const tokenCall = extra => raw('/oauth/token', {
  method: 'POST',
  body: { client_id: CONFIG.clientId, client_secret: CONFIG.clientSecret, ...extra },
});
const pack = (t, user) => ({
  access: t.access_token, refresh: t.refresh_token, user,
  expires: Date.now() + (t.expires_in || 86400) * 1000,
});

export async function login(code) {
  const t = await tokenCall({ grant_type: 'authorization_code', code: code.trim(), redirect_uri: REDIRECT });
  const u = await raw('/api/users/whoami', { token: t.access_token });
  saveAuth(pack(t, { id: u.id, name: u.nickname, avatar: (u.image && u.image.x160) || u.avatar }));
  return auth.user;
}
export const logout = () => saveAuth(null);

let refreshing = null;
function refresh() {
  refreshing ||= tokenCall({ grant_type: 'refresh_token', refresh_token: auth.refresh })
    .then(t => { if (auth) saveAuth(pack(t, auth.user)); }, e => {
      // Ключ отозван или устарел: нужен новый вход. Списки на телефоне остаются.
      if (e.status === 400 || e.status === 401) { saveAuth(null); expired(); }
      throw e;
    })
    .finally(() => { refreshing = null; });
  return refreshing;
}
async function authed(path, opt = {}) {
  if (!auth) throw new ApiError(401);
  if (Date.now() > auth.expires - 60000) await refresh();
  try { return await raw(path, { ...opt, token: auth.access }); }
  catch (e) {
    if (e.status !== 401) throw e;
    await refresh();
    return raw(path, { ...opt, token: auth.access });
  }
}

export async function remoteRates() {
  const out = [];
  for (let page = 1; ; page++) {
    const part = await authed(`/api/v2/user_rates?user_id=${auth.user.id}&target_type=Anime&limit=1000&page=${page}`);
    out.push(...part);
    if (part.length < 1000) return out;
  }
}
export const findRate = async id =>
  (await authed(`/api/v2/user_rates?user_id=${auth.user.id}&target_id=${id}&target_type=Anime`))[0];
export function pushRate(e) {
  const f = { status: e.status, episodes: e.episodes, score: e.score, rewatches: e.rewatches || 0 };
  return e.rateId
    ? authed('/api/v2/user_rates/' + e.rateId, { method: 'PATCH', body: { user_rate: f } })
    : authed('/api/v2/user_rates', {
      method: 'POST',
      body: { user_rate: { ...f, user_id: auth.user.id, target_id: Number(e.id), target_type: 'Anime' } },
    });
}
export const dropRate = rateId => authed('/api/v2/user_rates/' + rateId, { method: 'DELETE' });
export const postComment = (topicId, body) => authed('/api/comments', {
  method: 'POST',
  body: { comment: { body, commentable_id: Number(topicId), commentable_type: 'Topic' } },
});
