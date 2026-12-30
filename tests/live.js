import { SIM, open, until, check, real, ok } from './kit.js';

/* Обход настоящего каталога: случайные и популярные тайтлы, комментарии, все вкладки и поиск. */
export async function live(run, say) {
  SIM.server = null; localStorage.clear();
  let app = await open('#/home', '/live/'); SIM.speed = 1;
  const { api, store } = app;
  for (const t of ['new', 'ongoing', 'popular', 'movie', 'anons', 'my']) await run('вкладка ' + t, async () => {
    app.click(`.tabs [data-t=${t}]`); await until(() => app.q('.home .row'), 'список', 60000); check(app); return `строк ${app.all('.home .row').length}`;
  });
  let pool = [];
  await run('подборка тайтлов', async () => {
    for (const f of [{ order: 'random', limit: 14 }, { order: 'popularity', limit: 5 }, { status: 'anons', order: 'random', limit: 4 }, { status: 'ongoing', order: 'random', limit: 4 }, { kind: 'music', limit: 2, order: 'random' }, { kind: 'movie', order: 'aired_on', limit: 3 }]) pool.push(...await api.list(f));
    return `тайтлов ${pool.length}`;
  });
  for (const a of pool) await run(`тайтл ${a.id} ${(a.russian || a.name).slice(0, 40)}`, async () => {
    app.go('#/anime/' + a.id); await until(() => app.q('.title .mine') || app.q('.fail'), 'страница', 90000); ok(!app.q('.title .fail'), 'не открылся');
    await until(() => app.q('.talk h2') || !app.q('.tiles a span').textContent.match(/[1-9]/), 'комментарии', 60000); check(app);
    if (app.q('.eps [data-act=more]:not([disabled])')) { app.click('.eps [data-act=more]'); check(app); }
  });
  await run('комментарии листаются', async () => {
    app.go('#/anime/51179/comments'); await until(() => app.all('.com').length >= 20, 'первая страница', 60000); app.win.scrollTo(0, 1e6);
    await until(() => app.all('.com').length >= 40, 'вторая страница', 60000); check(app); return `комментариев ${app.all('.com').length}`;
  });
  for (const q of ['волчица', 'mushoku', '"кавычки" {', 'ывапролд']) await run('поиск ' + q, async () => {
    app.go('#/search?q=' + encodeURIComponent(q)); await until(() => app.q('main .row') || app.q('main .none'), 'ответ', 60000); check(app); return `найдено ${app.all('main .row').length}`;
  });
  for (const h of ['#/profile', '#/lists/watching']) await run('экран ' + h, async () => { app.go(h); await real(300); check(app); });
}
