import { SIM, reset, open, wait, until, check } from './kit.js';
import { rng } from './server.js';

/* Случайные нажатия: всё, что видно на экране, в любом порядке, с обрывами связи и перезапусками. */
export async function monkey(run, seed) {
  for (const [name, o] of [['без входа', {}], ['с входом и сбоями связи', { login: true, flaky: 0.1 }]]) {
    await run(`набор ${seed}, случайные нажатия ${name}`, async () => {
      reset(seed + 500, {}); const r = rng(seed + (o.login ? 900 : 300)); let app = await open(); const trail = [], seen = new Set();
      if (o.login) { await app.login(); await until(() => app.store.pulledAt, 'сверка'); SIM.server.flaky = o.flaky; }
      SIM.server.catalog.slice(0, 25).forEach((a, i) => app.store.update(a, i % 3 ? { status: 'watching' } : { status: 'planned' }));
      for (let i = 0; i < 900; i++) {
        const x = r();
        try {
          if (x < 0.02) { trail.push('перезапуск'); app = await open(app.win.location.hash); }
          else if (x < 0.07) { trail.push('назад'); app.win.history.back(); await wait(300); }
          else if (x < 0.09) { trail.push('вперёд'); app.win.history.forward(); await wait(300); }
          else if (x < 0.11) { SIM.online = !SIM.online; trail.push(SIM.online ? 'сеть есть' : 'сети нет'); if (SIM.online) app.win.dispatchEvent(new app.win.Event('online')); }
          else if (x < 0.12) { trail.push('прошло время'); SIM.skip(r.int(5) * 864e5 / 4); app.doc.dispatchEvent(new app.win.Event('visibilitychange')); }
          else if (x < 0.25) { app.win.scrollTo(0, r.int(app.doc.body.scrollHeight)); }
          else {
            const root = app.q('.gallery') || [...app.all('.shade')].at(-1) || app.doc;
            const l = [...root.querySelectorAll('a,button,input,textarea,summary')].filter(e => {
              const b = e.getBoundingClientRect(); if (!b.width || e.disabled || e.type === 'file' || e.target === '_blank' || b.bottom < 0 || b.top > app.win.innerHeight) return false;
              const h = app.doc.elementFromPoint(Math.min(392, Math.max(0, b.x + b.width / 2)), Math.min(851, Math.max(0, b.y + b.height / 2))); return h && (e.contains(h) || h.contains(e));
            }).filter(e => e.dataset.do !== 'yes' || r.chance(0.2));
            if (!l.length) { app.go('#/home'); continue; }
            const e = r.pick(l); trail.push(`${e.dataset.act || e.dataset.do || e.getAttribute('href') || e.type || e.tagName} «${(e.textContent || '').trim().slice(0, 20)}»`);
            if (/INPUT|TEXTAREA/.test(e.tagName)) { e.value = r.pick(['волчица', '', '5', '999999', '-3', '"){evil}', '<b>', '👍'.repeat(30), 'верный']); for (const n of ['input', 'change']) e.dispatchEvent(new app.win.Event(n, { bubbles: true })); }
            else e.click();
          }
          await wait(r.pick([0, 30, 300, 1500])); seen.add(app.win.location.hash.split(/[/?]/)[1] + (/comments/.test(app.win.location.hash) ? '/comments' : ''));
          check(app);
        } catch (e) { throw new Error(`${e.message}\n      шаг ${i}, экран ${app.win.location.hash}, перед этим: ${trail.slice(-7).join(' | ')}`); }
      }
      if (o.login && app.api.me()) { SIM.server.flaky = 0; SIM.online = true; await app.store.pull(); await app.settle(); check(app); }
      return `900 шагов, экраны: ${[...seen].join(', ')}`;
    });
  }
}
