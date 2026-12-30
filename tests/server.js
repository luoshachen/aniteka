/* Подставной Shikimori: каталог с намеренно неудобными записями, списки, комментарии, ключи и ограничения. */
export function rng(seed) {
  let a = seed * 2654435761 >>> 0;
  const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.int = n => Math.floor(f() * n);
  f.pick = l => l[f.int(l.length)];
  f.chance = p => f() < p;
  return f;
}

export const GENRES = [['1', 'Экшен', 'genre'], ['2', 'Приключения', 'genre'], ['4', 'Комедия', 'genre'], ['8', 'Драма', 'genre'], ['10', 'Фэнтези', 'genre'], ['14', 'Ужасы', 'genre'], ['22', 'Романтика', 'genre'], ['30', 'Спорт', 'genre'], ['36', 'Повседневность', 'genre'], ['27', 'Сёнен', 'demographic'], ['25', 'Сёдзё', 'demographic'], ['23', 'Школа', 'theme'], ['130', 'Исэкай', 'theme'], ['19', 'Музыка', 'theme'], ['114', 'Удостоено наград', 'theme'], ['12', 'Хентай', 'genre']]
  .map(([id, russian, kind]) => ({ id, russian, kind }));

const NAMES = ['Волчица и пряности', 'Сага о <b>Винланде</b>', '"Кавычки" & \'апострофы\'', 'Очень длинное название, которое не помещается ни в одну строку и продолжается, пока у переводчика не кончится терпение', 'Я', 'Сверхдлинноесловобезпробеловкотороенельзяперенестиникак', 'Твоё имя', '<img src=x onerror=boom()>', 'Клинок', '√ буква А'];
const COMMENTS = ['Отличное аниме', '<div class="b-spoiler_block"><span tabindex="0">концовка</span><div>все <b>живы</b></div></div>', '<img src=x onerror=boom()><script>boom()</script>', '<a href="javascript:boom()">нажми</a>', '<span class="b-spoiler_inline"><span>тайна</span></span>', 'ОченьДлинноеСлово'.repeat(12), '<div class="b-quote"><div class="quoteable"><a class="b-mention"><s>@</s><span>Кот</span></a></div><div class="quote-content">цитата</div></div>ответ', '<a class="b-image" href="//x.ru/1.png"><img src="//x.ru/1.png"><span class="marker">1920x1080</span></a>', ''];

export class Server {
  constructor(sim, seed, o = {}) {
    this.sim = sim; this.rnd = rng(seed + 1000); this.flaky = o.flaky || 0; this.hits = []; this.tooMany = 0; this.log = [];
    this.rates = new Map(); this.nextId = 5000; this.tokens = new Map(); this.comments = new Map(); this.posted = [];
    const r = rng(seed), t0 = sim.now();
    this.catalog = Array.from({ length: 260 }, (_, i) => this.make(i + 1, r, t0));
    this.byId = new Map(this.catalog.map(a => [a.id, a]));
  }

  make(n, r, t0) {
    const id = String(n * 7), status = r.pick(['released', 'released', 'released', 'released', 'ongoing', 'anons']);
    const kind = r.pick(['tv', 'tv', 'tv', 'movie', 'ova', 'ona', 'special', 'tv_special', null]);
    const total = kind === 'movie' ? 1 : status === 'anons' ? 0 : status === 'ongoing' && r.chance(0.4) ? 0 : r.pick([1, 6, 12, 12, 12, 13, 24, 25, 64]);
    const year = status === 'released' ? 1975 + r.int(51) : 2026 + r.int(2), g = new Set();
    while (g.size < r.pick([0, 1, 2, 3, 3, 4, 5])) g.add(r.pick(GENRES.slice(0, 15)));
    const votes = status === 'anons' || r.chance(0.1) ? [] : Array.from({ length: 10 }, (_, i) => ({ score: 10 - i, count: r.int(3000) })).filter(x => x.count);
    return {
      id, malId: id, name: 'Title ' + id, russian: r.chance(0.1) ? null : `${r.pick(NAMES)} ${id}`, kind, status, episodes: total,
      episodesAired: status === 'ongoing' ? 1 + r.int(total ? Math.max(1, total - 1) : 1100) : 0,
      duration: r.chance(0.1) ? null : r.pick([3, 12, 23, 24, 110]), airedOn: status === 'anons' && r.chance(0.5) ? null : { year, date: `${year}-0${1 + r.int(9)}-1${r.int(10)}` },
      poster: r.chance(0.08) ? null : { mainUrl: '/tests/poster.svg?' + id }, genres: [...g], scoresStats: votes,
      description: r.chance(0.15) ? null : `[character=1]Герой[/character] живёт <i>мирно</i> [i]и[/i] ${'долго '.repeat(r.int(60))}`,
      descriptionHtml: r.chance(0.15) ? null : `<div class="b-text_with_paragraphs"><a href="https://shikimori.io/characters/1-x">Герой</a> ${'живёт '.repeat(r.int(90))}<a href="https://shikimori.io/animes/14-x">другое</a></div>`,
      english: null, rating: r.pick(['g', 'pg_13', 'r', 'none', null]), origin: r.pick(['manga', 'light_novel', 'unknown', null]), season: r.pick([`spring_${year}`, null]),
      nextEpisodeAt: status === 'ongoing' && r.chance(0.7) ? new Date(t0 + 3 * 864e5).toISOString() : null, score: null,
      studios: r.chance(0.2) ? [] : [{ name: 'Studio & Co' }], statusesStats: votes.length ? [{ status: 'completed', count: r.int(90000) }, { status: 'planned', count: r.int(9000) }, { status: 'watching', count: 3 }] : [],
      screenshots: r.chance(0.3) ? [] : Array.from({ length: 1 + r.int(9) }, () => ({ originalUrl: '/tests/poster.svg', x332Url: '/tests/poster.svg' })),
      videos: r.chance(0.4) ? [] : [{ kind: 'pv', name: null, url: 'https://youtu.be/1', imageUrl: '/tests/poster.svg' }, { kind: 'op', name: 'OP "1"', url: 'https://youtu.be/2', imageUrl: null }, { kind: 'ed', name: 'x', url: 'javascript:boom()', imageUrl: null }],
      personRoles: r.chance(0.3) ? [] : [{ rolesRu: ['Режиссёр'], person: { name: 'Name', russian: null } }],
      topic: r.chance(0.12) ? null : { id: String(n + 90000), commentsCount: r.int(50) }, group: Math.floor(n / 6),
    };
  }

  find(args) {
    let l = this.catalog.slice();
    const list = v => v.split(',').filter(Boolean);
    if (args.ids !== undefined) { const s = new Set(list(args.ids)); l = l.filter(a => s.has(a.id)); }
    if (args.excludeIds) { const s = new Set(list(args.excludeIds)); l = l.filter(a => !s.has(a.id)); }
    if (args.status) l = l.filter(a => list(args.status).includes(a.status));
    if (args.kind && !args.kind.includes('!')) l = l.filter(a => list(args.kind).includes(a.kind));
    if (args.genre) l = l.filter(a => list(args.genre).every(g => a.genres.some(x => x.id === g)));
    if (args.season) { const [f, t = f] = args.season.split('_').map(Number); l = l.filter(a => a.airedOn && a.airedOn.year >= f && a.airedOn.year <= t); }
    if (args.search) { const q = args.search.toLowerCase(); l = l.filter(a => `${a.russian} ${a.name}`.toLowerCase().includes(q)); }
    if (args.order === 'aired_on') l.sort((a, b) => (b.airedOn?.date || '').localeCompare(a.airedOn?.date || ''));
    const limit = Number(args.limit || 2), page = Number(args.page || 1);
    return l.slice((page - 1) * limit, page * limit).map(a => ({ ...a, chronology: this.catalog.filter(x => x.group === a.group) }));
  }

  graphql(query) {
    const data = {}, re = /(?:(\w+):)?(animes|genres)\(((?:[^()"]|"(?:[^"\\]|\\.)*")*)\)/g;
    for (let m; (m = re.exec(query));) {
      const args = {};
      for (const x of m[3].matchAll(/(\w+):("(?:[^"\\]|\\.)*"|[\w.]+)/g)) args[x[1]] = x[2][0] === '"' ? JSON.parse(x[2]) : x[2];
      data[m[1] || m[2]] = m[2] === 'genres' ? GENRES : this.find(args);
    }
    if (!Object.keys(data).length) throw new Error('непонятный запрос: ' + query);
    return { data };
  }

  talk(id) {
    if (!this.comments.has(id)) {
      const r = rng(Number(id));
      this.comments.set(id, Array.from({ length: r.pick([0, 1, 4, 5, 20, 21, 45]) }, (_, i) => ({
        id: Number(id) * 100 + i, user_id: 1 + i % 5, html_body: r.pick(COMMENTS), created_at: new Date(this.sim.now() - i * 36e5 * 9).toISOString(),
        user: r.chance(0.1) ? null : { nickname: r.pick(['Кот', '<b>x</b>', 'Оченьдлинноеимяпользователябезпробеловвообще']), avatar: '/tests/poster.svg', image: r.chance(0.5) ? { x80: '/tests/poster.svg' } : null },
      })));
    }
    return this.comments.get(id);
  }

  /** Правка на самом сайте, мимо приложения. */
  site(target, patch) {
    let r = [...this.rates.values()].find(x => x.target_id === Number(target));
    if (patch === null) { if (r) this.rates.delete(r.id); return; }
    const t = new Date(this.sim.now()).toISOString();
    if (!r) { r = { id: this.nextId++, target_id: Number(target), target_type: 'Anime', status: 'planned', episodes: 0, score: 0, rewatches: 0, created_at: t }; this.rates.set(r.id, r); }
    Object.assign(r, patch, { updated_at: t });
  }

  handle(path, o) {
    const u = new URL(path, 'https://x'), p = u.pathname, m = o.method || 'GET', q = u.searchParams, body = o.body ? JSON.parse(o.body) : null;
    const now = this.sim.now();
    if (p === '/api/graphql') return [200, this.graphql(body.query)];
    if (p === '/oauth/token') {
      if (body.grant_type === 'authorization_code' ? body.code !== 'верный' : !this.tokens.has('R' + body.refresh_token)) return [400, { error: 'invalid_grant' }];
      if (body.refresh_token) this.tokens.delete('R' + body.refresh_token);
      const a = 'a' + this.nextId++, r = 'r' + this.nextId++;
      this.tokens.set(a, now + 864e5); this.tokens.set('R' + r, 1);
      return [200, { access_token: a, refresh_token: r, expires_in: 86400 }];
    }
    let x;
    if ((x = p.match(/^\/api\/animes\/(\d+)\/similar$/))) return [200, Number(x[1]) % 3 ? this.catalog.slice(0, 5).map(a => ({ id: Number(a.id) })) : []];
    if (p === '/api/comments' && m === 'GET') {
      const l = Number(q.get('limit')), g = Number(q.get('page'));
      return [200, this.talk(q.get('commentable_id')).slice((g - 1) * l, g * l + 1)];
    }
    const token = (o.headers?.Authorization || '').slice(7);
    if (!(this.tokens.get(token) > now)) return [401, { error: 'invalid_token' }];
    if (p === '/api/users/whoami') return [200, { id: 7, nickname: 'Зритель', avatar: '/tests/poster.svg' }];
    if (p === '/api/comments') {
      const c = { id: this.nextId++, user_id: 7, html_body: body.comment.body.replace(/</g, '&lt;'), created_at: new Date(now).toISOString(), user: { nickname: 'Зритель', avatar: '' } };
      this.talk(String(body.comment.commentable_id)).unshift(c); this.posted.push(body.comment);
      return [201, c];
    }
    if (p === '/api/v2/user_rates') {
      if (m === 'GET') {
        const all = [...this.rates.values()].filter(r => !q.get('target_id') || r.target_id === Number(q.get('target_id'))), l = Number(q.get('limit') || 1000), g = Number(q.get('page') || 1);
        return [200, all.slice((g - 1) * l, g * l).map(r => ({ ...r }))];
      }
      const f = body.user_rate;
      if ([...this.rates.values()].some(r => r.target_id === f.target_id)) return [422, ['уже в списке']];
      const t = new Date(now).toISOString(), r = { id: this.nextId++, ...f, created_at: t, updated_at: t };
      this.rates.set(r.id, r);
      return [201, { ...r }];
    }
    if ((x = p.match(/^\/api\/v2\/user_rates\/(\d+)$/))) {
      const r = this.rates.get(Number(x[1]));
      if (!r) return [404, { message: 'нет' }];
      if (m === 'DELETE') { this.rates.delete(r.id); return [204, null]; }
      Object.assign(r, body.user_rate, { updated_at: new Date(now).toISOString() });
      return [200, { ...r }];
    }
    throw new Error('непонятный запрос: ' + m + ' ' + path);
  }

  async fetch(path, o) {
    const now = this.sim.now();
    this.hits = this.hits.filter(t => t > now - 60000);
    this.hits.push(now);
    const pause = ms => new Promise(r => setTimeout(r, ms / this.sim.speed));
    await pause(60 + this.rnd() * 400);
    if (!this.sim.online) throw new TypeError('Failed to fetch');
    if (this.hits.filter(t => t <= now).length > 90) { this.tooMany++; return new Response('', { status: 429, headers: { 'Retry-After': '5' } }); }
    const bad = this.rnd.chance(this.flaky) ? this.rnd.pick(['net', '500', 'html', 'hang', 'late']) : '';
    if (bad === 'net') throw new TypeError('Failed to fetch');
    if (bad === '500') return new Response('<h1>500</h1>', { status: 500 });
    if (bad === 'html') return new Response('<html>проверка браузера</html>', { status: 503 });
    if (bad === 'hang') await new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))));
    const [status, data] = this.handle(path, o);
    // Ответ потерян, хотя сервер запрос выполнил: самый неприятный сбой связи.
    if (bad === 'late') throw new TypeError('Failed to fetch');
    return new Response(status === 204 ? null : JSON.stringify(data), { status });
  }
}
