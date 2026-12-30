import { SIM, reset, open, wait, until, eq, ok, check } from './kit.js';
import { rng } from './server.js';

/* Виртуальный зритель живёт с приложением несколько месяцев: ищет, откладывает в планы, смотрит по сериям,
   ставит оценки по своему вкусу, бросает, перезапускает приложение, теряет сеть, правит списки на сайте.
   Рядом ведётся независимая запись того, что он сделал, и после каждого дня приложение сверяется с ней. */
const PEOPLE = [
  { name: 'без учётной записи', days: 120 },
  { name: 'с учётной записью', days: 90, login: 5 },
  { name: 'с учётной записью и плохой связью', days: 90, login: 3, flaky: 0.12, offline: 0.2 },
];

// Одному зрителю подборка может не угадать, поэтому попадание во вкус оценивается по всем вместе.
const hits = [];
export async function tasteCheck(run) {
  if (hits.length < 6) return;
  await run('подборка по вкусу', async () => {
    const [a, b] = [0, 1].map(i => hits.reduce((n, x) => n + x[i], 0) / hits.length);
    ok(a > b * 1.5, `в среднем ${a} против ${b} в каталоге`);
    return `в среднем ${Math.round(a * 100)}% при ${Math.round(b * 100)}% в каталоге, зрителей ${hits.length}`;
  });
}

export async function viewer(run, seed) {
  for (const [k, who] of PEOPLE.entries()) await run(`зритель ${who.name}, ${who.days} дней`, () => live(who, seed * 10 + k));
}

async function live(who, seed) {
  reset(seed, { flaky: 0 });
  const r = rng(seed + 77), S = SIM.server, mine = new Map();
  const love = [r.pick(['1', '8', '22']), r.pick(['10', '30', '23'])], hate = r.pick(['14', '4', '19']);
  const has = (a, g) => a.genres.some(x => x.id === g);
  const taste = a => (has(a, hate) ? 4 : love.some(g => has(a, g)) ? 10 : 6);
  let app = await open(), watched = 0, today = 0, reloads = 0, logins = 0;
  const put = (a, status, episodes, score) => mine.set(a.id, { a, status, episodes, score });

  /** Открывает тайтл; при плохой связи нажимает «Повторить», как сделал бы человек. */
  async function openTitle(id) {
    app.go('#/anime/' + id);
    for (let i = 0; i < 12; i++) {
      await until(() => app.q('.title .mine') || app.q('.title .fail'), 'страница тайтла', 15000);
      if (app.q('.title .mine')) return true;
      if (!SIM.online) return false;
      app.click('.title [data-act=retry]');
    }
    throw new Error('тайтл не открылся после двенадцати попыток');
  }
  async function add() {
    let found;
    if (r.chance(0.5)) {
      app.go('#/home'); app.click(`.tabs [data-t=${r.pick(['my', 'new', 'ongoing', 'popular', 'movie', 'anons'])}]`);
      await until(() => app.q('.home .row') || app.q('.home .fail'), 'главная', 15000);
      const l = app.all('.home .row .dots').map(b => S.byId.get(b.dataset.id)).filter(a => !mine.has(a.id));
      found = l.length ? r.pick(l.slice(0, 15)) : null;
    } else {
      const a = r.pick(S.catalog);
      app.go('#/search'); app.type('.field input', a.id); await wait(700);
      await until(() => app.q('main .row') || app.q('main .none') || app.q('main .fail'), 'поиск', 15000);
      if (app.q('main .row')) { ok(app.all('.row .dots').some(b => b.dataset.id === a.id), 'поиск не нашёл ' + a.id); found = mine.has(a.id) ? null : a; }
    }
    if (!found || !app.q(`.row .dots[data-id="${found.id}"]`)) return;
    const s = r.pick(['planned', 'planned', 'watching', 'completed']);
    app.click(`.row .dots[data-id="${found.id}"]`); await app.sheet(s);
    put(found, s, s === 'completed' ? found.episodes || found.episodesAired : 0, 0);
    ok(app.q(`.row .dots[data-id="${found.id}"]`).closest('.row').querySelector('.c-' + s), 'отметка списка в строке');
  }
  async function watch() {
    const l = [...mine.values()].filter(e => ['watching', 'planned'].includes(e.status) && e.a.status !== 'anons' && e.a.episodes !== 1);
    if (!l.length) return;
    const e = r.pick(l); if (!await openTitle(e.a.id)) return;
    for (let n = 1 + r.int(4); n-- && e.status !== 'completed';) {
      app.click('.eps [data-act=more]'); e.episodes++; watched++; today++;
      e.status = e.a.episodes && e.episodes === e.a.episodes ? 'completed' : 'watching';
    }
    eq(app.q('.eps b').textContent, `${e.episodes} из ${e.a.episodes || '?'}`, 'счётчик серий');
    if (e.status === 'completed') { app.click('.tiles [data-act=score]'); e.score = taste(e.a); await app.sheet(e.score / 2); }
    else if (r.chance(0.08)) { app.click('.tiles [data-act=status]'); await app.sheet('dropped'); e.status = 'dropped'; }
  }
  async function rethink() {
    const l = [...mine.values()]; if (!l.length) return;
    const e = r.pick(l); app.go('#/lists/' + e.status); await wait(50);
    app.click(`.row .dots[data-id="${e.a.id}"]`);
    if (r.chance(0.3)) { await app.sheet('remove'); mine.delete(e.a.id); return; }
    const to = r.pick(['on_hold', 'dropped', 'planned']); await app.sheet(to);
    if (to !== e.status) { if (to === 'planned') e.episodes = 0; e.status = to; }
  }
  async function site() {
    if (!app.api.me() || !SIM.online || !app.store.pulledAt) return;
    await app.settle(); if (!app.api.me()) return; const e = r.pick([...mine.values()]); if (!e || !S.rates.size) return;
    // Дожидаемся сверки, начатой раньше: её ответ ещё не знает о правке на сайте.
    await app.store.pull().catch(() => {}); if (!app.api.me()) return;
    if (r.chance(0.3)) { S.site(e.a.id, null); mine.delete(e.a.id); } else { e.score = 2 * (1 + r.int(5)); S.site(e.a.id, { score: e.score }); }
    for (let i = 0; ; i++) try { if (!app.api.me()) await again(); await app.store.pull(); break; } catch (x) { if (i > 30) throw x; }
  }
  /** Ключ доступа пропал вместе с потерянным ответом: человек входит заново. */
  async function again() { const f = S.flaky; S.flaky = 0; await app.login(); await until(() => app.store.pulledAt, 'сверка после входа'); S.flaky = f; logins++; }
  const compare = when => {
    const a = app.store.all().map(e => [e.id, e.status, e.episodes, e.score]).sort((x, y) => x[0] - y[0]);
    const b = [...mine.values()].map(e => [e.a.id, e.status, e.episodes, e.score]).sort((x, y) => x[0] - y[0]);
    const i = Math.max(0, a.findIndex((x, j) => JSON.stringify(x) !== JSON.stringify(b[j])));
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${when}: приложение ${JSON.stringify(a[i])}, на деле ${JSON.stringify(b[i])} (тайтлов ${a.length} и ${b.length})`);
  };

  for (let d = 0; d < who.days; d++) {
    today = 0; SIM.online = !r.chance(who.offline || 0);
    if (r.chance(0.3)) { app = await open(); reloads++; }
    if (who.login === d) { SIM.online = true; S.flaky = 0; await app.login(); await until(() => app.store.pulledAt, 'сверка'); S.flaky = who.flaky || 0; }
    else if (who.login < d && !app.api.me() && SIM.online) await again();
    for (let n = 1 + r.int(3); n--;) await r.pick(SIM.online ? [add, add, watch, watch, watch, rethink, site] : [watch, rethink])();
    compare(`день ${d + 1}`); check(app);
    app.go('#/profile');
    const n = s => Number(app.q(`.legend .b-${s}`).parentElement.querySelector('b').textContent);
    for (const s of ['watching', 'planned', 'completed', 'on_hold', 'dropped']) eq(n(s), [...mine.values()].filter(e => e.status === s).length, 'профиль, ' + s);
    const removedToday = app.store.stats().days.at(-1).n; ok(removedToday <= today, `динамика ${removedToday} больше просмотренного ${today}`);
    check(app);
    SIM.skip(864e5 - (SIM.now() - Date.parse('2027-01-10T12:00:00')) % 864e5);
  }
  if (who.login !== undefined) {
    SIM.online = true; S.flaky = 0; app = await open();
    await wait(3000); if (!app.api.me()) await again();
    await until(() => app.store.pulledAt, 'последняя сверка', 15000); await app.settle(); await app.store.pull();
    compare('после последней сверки');
    const srv = [...S.rates.values()].map(x => [String(x.target_id), x.status, x.episodes, x.score]).sort((x, y) => x[0] - y[0]);
    eq(srv, app.store.all().map(e => [e.id, e.status, e.episodes, e.score]).sort((x, y) => x[0] - y[0]), 'сервер');
  }
  // Подборка «Моя вкладка» должна попадать во вкус заметно чаще, чем каталог в среднем.
  app.go('#/home'); app.click('.tabs [data-t=my]'); await until(() => app.all('.home .row').length > 9, 'подборка', 15000);
  const top = app.all('.home .row .dots').slice(0, 10).map(b => S.byId.get(b.dataset.id)), share = l => l.filter(a => love.some(g => has(a, g))).length / l.length;
  ok(top.every(a => !mine.has(a.id)), 'в подборке уже знакомый тайтл');
  hits.push([share(top), share(S.catalog)]);
  return `тайтлов ${mine.size}, серий ${watched}, перезапусков ${reloads}, повторных входов ${logins}, по вкусу ${Math.round(share(top) * 100)}% подборки при ${Math.round(share(S.catalog) * 100)}% в каталоге`;
}
