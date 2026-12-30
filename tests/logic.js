import { SIM, reset, open, wait, until, eq, ok, check, real } from './kit.js';

const rate = (app, id) => { const e = app.store.get(id); return e && [e.status, e.episodes, e.score]; };
const pick = (f, n = 0) => SIM.server.catalog.filter(f)[n];
const serverRates = () => Object.fromEntries([...SIM.server.rates.values()].map(r => [r.target_id, [r.status, r.episodes, r.score]]));
const localRates = app => Object.fromEntries(app.store.all().map(e => [e.id, [e.status, e.episodes, e.score]]));
const same = app => { const s = o => JSON.stringify(Object.entries(o).sort((a, b) => a[0] - b[0])); if (s(serverRates()) !== s(localRates(app))) throw new Error(`списки разошлись\n      телефон ${s(localRates(app))}\n      сервер  ${s(serverRates())}`); };

export async function logic(run) {
  await run('серии и списки меняются по правилам', async () => {
    reset(11); const app = await open(), u = (a, p) => { app.store.update(a, p); return rate(app, a.id); };
    const t = pick(a => a.status === 'released' && a.episodes === 12), id = t.id;
    eq(u(t, { status: 'planned' }), ['planned', 0, 0], 'в планы');
    eq(u(t, { episodes: 1 }), ['watching', 1, 0], 'первая серия');
    eq(u(t, { episodes: 12 }), ['completed', 12, 0], 'последняя серия');
    eq(u(t, { episodes: 99 }), ['completed', 12, 0], 'больше, чем есть');
    eq(u(t, { episodes: 11 }), ['watching', 11, 0], 'минус серия');
    eq(u(t, { status: 'dropped' }), ['dropped', 11, 0], 'брошено');
    eq(u(t, { episodes: 11 }), ['dropped', 11, 0], 'то же число серий');
    eq(u(t, { status: 'completed' }), ['completed', 12, 0], 'просмотрено');
    eq(u(t, { status: 'watching' }), ['watching', 0, 0], 'пересмотр');
    eq(u(t, { episodes: -5 }), ['watching', 0, 0], 'меньше нуля');
    eq(u(t, { episodes: NaN }), ['watching', 0, 0], 'не число');
    eq(u(t, { score: 10 }), ['watching', 0, 10], 'оценка');
    app.store.remove(id); eq(rate(app, id), undefined, 'убрано');
    eq(u(t, { score: 8 }), ['completed', 12, 8], 'оценка без списка');
    const o = pick(a => a.status === 'ongoing' && !a.episodes);
    eq(u(o, { score: 6 }), ['watching', 0, 6], 'оценка онгоинга');
    eq(u(o, { status: 'completed' }), ['completed', o.episodesAired, 6], 'онгоинг без числа серий');
    check(app);
  });

  await run('динамика считает только новые серии', async () => {
    reset(12); const app = await open(), day = () => app.store.stats().days.at(-1).n;
    const t = pick(a => a.status === 'released' && a.episodes === 24), t2 = pick(a => a.status === 'released' && a.episodes === 64);
    app.store.update(t2, { status: 'completed' }); eq(day(), 0, 'старое просмотренное');
    for (let i = 1; i <= 3; i++) app.store.update(t, { episodes: i });
    eq(day(), 3, 'три серии'); app.store.update(t, { episodes: 2 }); eq(day(), 2, 'отмена серии');
    app.store.update(t, { episodes: 6 }); eq(day(), 6, 'ввод числа');
    SIM.skip(864e5); eq(day(), 0, 'новый день'); eq(app.store.stats().days.at(-2).n, 6, 'вчера');
    app.store.update(t, { episodes: 5 }); eq(app.store.stats().days.at(-2).n, 6, 'вчерашнее не меняется');
  });

  await run('копия восстанавливается, а чужой файл отвергается', async () => {
    reset(13); let app = await open();
    SIM.server.catalog.slice(0, 40).forEach((a, i) => app.store.update(a, i % 2 ? { score: 7 } : { status: 'planned' }));
    app.store.setProfile({ name: 'Имя', status: '<b>x</b>' }); app.store.addRecent('волчица');
    const before = localRates(app), text = app.store.dump();
    app.store.wipe(); eq(app.store.all().length, 0, 'после удаления');
    app.store.restore(text); eq(localRates(app), before, 'после восстановления'); eq(app.store.profile().name, 'Имя', 'имя');
    for (const bad of ['', '{}', '[]', 'null', '{"app":"aniteka"}', '{"app":"другое","rates":{}}']) { let threw = false; try { app.store.restore(bad); } catch { threw = true; } ok(threw, 'принят файл ' + bad); }
    eq(localRates(app), before, 'после чужих файлов');
    app.store.restore(JSON.stringify({ app: 'aniteka', rates: { a: { id: '1" onclick="boom()', status: 'planned', a: {} }, b: { id: '5', status: '"><img src=x onerror=boom()>', a: {} }, c: { id: '9', status: 'watching', episodes: '3', score: 99, a: { russian: '<img src=x onerror=boom()>', genres: [{ id: '"><b' }, null] } }, d: null }, log: [1, null], comments: [{ anime: '1"' }], profile: { avatar: 'https://зло' } }));
    eq(localRates(app), { 9: ['watching', 3, 10] }, 'испорченный файл');
    for (const h of ['#/lists/watching', '#/profile', '#/settings']) { app.go(h); await wait(300); check(app); }
    app = await open('#/lists/watching'); check(app);
  });

  await run('первый вход объединяет телефон и сайт', async () => {
    reset(14); const app = await open(), c = SIM.server.catalog.filter(a => a.status === 'released' && a.episodes > 1);
    SIM.server.site(c[0].id, { status: 'completed', episodes: c[0].episodes, score: 9 });      // только на сайте
    SIM.server.site(c[1].id, { status: 'dropped', episodes: 1, score: 3 });                    // на телефоне новее
    app.store.update(c[2], { status: 'planned' });                                             // на сайте новее
    app.store.update(c[3], { score: 8 });                                                      // только на телефоне
    await wait(2000); app.store.update(c[1], { score: 10 }); await wait(2000);
    SIM.server.site(c[2].id, { status: 'watching', episodes: 1, score: 0 });
    await app.login(); await until(() => app.store.all().length === 4, 'объединение'); await app.settle();
    eq(rate(app, c[0].id), ['completed', c[0].episodes, 9], 'с сайта'); eq(rate(app, c[1].id)[2], 10, 'с телефона');
    eq(rate(app, c[2].id), ['watching', 1, 0], 'сайт новее'); eq(rate(app, c[3].id)[2], 8, 'только телефон');
    same(app); check(app);
  });

  await run('отметки без сети доходят после её появления', async () => {
    reset(15); let app = await open(); await app.login(); await until(() => app.store.pulledAt, 'сверка');
    const c = SIM.server.catalog.filter(a => a.status === 'released' && a.episodes > 2);
    c.slice(0, 5).forEach(a => app.store.update(a, { episodes: 1 })); await app.settle();
    SIM.online = false;
    app.store.update(c[0], { episodes: 2 }); app.store.remove(c[1].id); app.store.update(c[6], { status: 'planned' });
    app.store.remove(c[2].id); app.store.update(c[2], { score: 4 });
    app = await open('#/lists'); check(app); eq(app.store.all().length, 5, 'после перезапуска');
    SIM.online = true; app.win.dispatchEvent(new app.win.Event('online')); await app.settle(); await until(() => SIM.server.rates.size === 5, 'удаление'); same(app);
  });

  await run('правки на сайте приходят на телефон', async () => {
    reset(16); const app = await open(); await app.login(); await until(() => app.store.pulledAt, 'сверка');
    const c = SIM.server.catalog.filter(a => a.status === 'released' && a.episodes > 2);
    c.slice(0, 4).forEach(a => app.store.update(a, { episodes: 1 })); await app.settle();
    SIM.server.site(c[0].id, null); SIM.server.site(c[1].id, { score: 7 }); SIM.server.site(c[9].id, { status: 'planned' });
    await app.store.pull(); same(app); eq(rate(app, c[0].id), undefined, 'удалено на сайте');
    // Отметка во время сверки не теряется.
    const p = app.store.pull(); app.store.update(c[1], { score: 2 }); app.store.remove(c[2].id); await p; await app.settle();
    eq(rate(app, c[1].id)[2], 2, 'отметка во время сверки'); eq(rate(app, c[2].id), undefined, 'удаление во время сверки'); await app.store.pull(); same(app);
    // Тайтл добавили и там и тут.
    SIM.server.site(c[12].id, { status: 'planned' }); app.store.update(c[12], { score: 10 }); await app.settle(); same(app);
  });

  await run('убранный тайтл не возвращается, даже если ответ на добавление потерян', async () => {
    reset(23); let app = await open(); await app.login(); await until(() => app.store.pulledAt, 'сверка');
    const t = SIM.server.catalog[0], f = SIM.server.fetch.bind(SIM.server); let lost = 0;
    SIM.server.fetch = async (p, o) => { const r = await f(p, o); if (o.method === 'POST' && p.startsWith('/api/v2') && !lost++) throw new TypeError('Failed to fetch'); return r; };
    app.store.update(t, { status: 'planned' }); await until(() => lost, 'потерянный ответ'); await wait(500);
    eq(SIM.server.rates.size, 1, 'сервер запомнил'); app.store.remove(t.id); await until(() => !SIM.server.rates.size, 'удаление на сервере');
    await app.store.pull(); eq(app.store.all().length, 0, 'тайтлов на телефоне');
  });

  await run('отказ по одному тайтлу не держит остальные', async () => {
    reset(17); const app = await open(); await app.login(); await until(() => app.store.pulledAt, 'сверка');
    const c = SIM.server.catalog, h = SIM.server.handle.bind(SIM.server);
    SIM.server.handle = (p, o) => (o.method === 'POST' && p.startsWith('/api/v2') && JSON.parse(o.body).user_rate.target_id === Number(c[0].id) ? [422, {}] : h(p, o));
    c.slice(0, 5).forEach(a => app.store.update(a, { status: 'planned' }));
    await until(() => SIM.server.rates.size === 4, 'остальные тайтлы'); await app.store.flush(); ok(app.store.get(c[0].id).dirty, 'отметка осталась в очереди');
    SIM.server.handle = h; await app.settle(); same(app);
  });

  await run('ключ обновляется, а отозванный просит войти снова', async () => {
    reset(18); let app = await open(); await app.login(); await until(() => app.store.pulledAt, 'сверка');
    const c = SIM.server.catalog;
    SIM.skip(3 * 864e5); app.store.update(c[0], { status: 'planned' }); app.store.update(c[1], { status: 'planned' }); await app.settle(); same(app);
    SIM.server.tokens.clear(); app.store.update(c[2], { status: 'planned' }); await until(() => !app.api.me(), 'выход');
    app = await open('#/settings'); ok(app.store.get(c[2].id), 'отметка на месте'); check(app);
    await app.login(); await until(() => app.store.pulledAt, 'сверка'); await app.settle(); same(app); eq(SIM.server.rates.size, 3, 'тайтлов на сервере');
  });

  await run('вход с неверным кодом', async () => {
    reset(19); const app = await open('#/settings'); await app.tap('[data-act=login]'); await until(() => app.q('.shade.on input'), 'поле');
    app.q('.shade.on input').value = 'не тот'; app.click('.shade.on [data-do=ok]'); await until(() => app.q('.toast'), 'сообщение'); ok(!app.api.me(), 'не должен войти'); check(app);
  });

  await run('большой список отправляется в пределах ограничений', async () => {
    reset(20); const app = await open(); SIM.speed = 100;
    SIM.server.catalog.slice(0, 180).forEach(a => app.store.update(a, { status: 'planned' }));
    await app.login(); await until(() => SIM.server.rates.size === 180, 'отправка 180 тайтлов', 20000); await app.settle(); same(app);
    eq(SIM.server.tooMany, 0, 'отказов по частоте');
    return `лишних запросов нет`;
  });

  await run('комментарий и ответ', async () => {
    reset(21); const app = await open(), t = pick(a => a.topic && SIM.server.talk(a.topic.id).length > 20);
    app.go(`#/anime/${t.id}/comments`); await app.idle(); ok(!app.q('.write'), 'без входа писать нельзя'); await app.login();
    app.go(`#/anime/${t.id}/comments`); await until(() => app.q('[data-act=reply]'), 'кнопка ответа'); app.click('[data-act=reply]');
    app.type('.write textarea', 'Мой <b>ответ</b>'); app.click('.write button'); await until(() => SIM.server.posted.length, 'отправка');
    ok(/^\[comment=\d+;\d+\], Мой <b>ответ<\/b>$/.test(SIM.server.posted[0].body), 'вид ответа ' + SIM.server.posted[0].body);
    await until(() => app.q('.com .body')?.textContent.includes('Мой'), 'свой комментарий сверху'); eq(app.all('.com').filter(x => x.textContent.includes('Мой')).length, 1, 'копий комментария');
    app.go('#/profile'); app.click('.seg [data-t=talk]'); ok(app.q('.said p').textContent === 'Мой <b>ответ</b>', 'комментарий в профиле'); check(app);
  });

  await run('экраны возвращаются с той же прокруткой', async () => {
    reset(22); const app = await open('#/home'); await until(() => app.all('.row').length >= 20, 'список'); await app.idle();
    app.win.scrollTo(0, 1200); await wait(100); app.all('.row')[9].click(); await until(() => app.q('.title h1'), 'тайтл'); await app.idle(); check(app);
    app.win.history.back(); await until(() => app.q('.home'), 'главная'); await real(50); ok(Math.abs(app.win.scrollY - 1200) < 3, 'прокрутка ' + app.win.scrollY);
    app.win.history.forward(); await until(() => app.q('.title h1'), 'вперёд'); app.click('[data-act=back]'); await until(() => app.q('.home'), 'назад кнопкой');
  });
}
