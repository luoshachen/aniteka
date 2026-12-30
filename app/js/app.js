import * as store from './store.js';
import * as api from './api.js';
import * as views from './views.js';
import { start } from './router.js';
import { icon, toast } from './ui.js';
import { saveFailed } from './parts.js';

const NAV = [['home', 'home', 'Главная'], ['lists', 'mark', 'Закладки'], ['profile', 'user', 'Профиль']];
const nav = document.getElementById('nav');
nav.innerHTML = `<div>${NAV.map(([k, i, n]) => `<a href="#/${k}" data-n="${k}" aria-label="${n}">${icon(i)}<span>${n}</span></a>`).join('')}</div><a class="find" href="#/search" data-n="search" aria-label="Поиск">${icon('search')}</a>`;

function route(hash) {
  const [path, query] = hash.slice(2).split('?'), [name, id, sub] = path.split('/'), q = new URLSearchParams(query);
  if (name === 'anime' && /^\d+$/.test(id)) return sub === 'comments' ? views.comments(id) : views.anime(id);
  if (name === 'lists') return views.lists(store.STATUSES.some(s => s[0] === id) ? id : '', q);
  if (name === 'search') return views.search(q);
  if (name === 'profile') return views.profile();
  if (name === 'settings') return views.settings();
  return views.home();
}

store.onChange(ok => { if (!ok) saveFailed(); });
start(route, p => {
  nav.hidden = !p.nav;
  nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.n === p.nav));
});

api.onExpired(() => toast('Войдите в Shikimori снова'));
const sync = () => { if (api.me()) store.pull().catch(() => {}); };
sync();
addEventListener('online', () => store.flush());
let updated = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (updated) return location.reload();
  if (Date.now() - store.pulledAt > 10 * 60000) sync(); else store.flush();
});
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) {
  const had = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => { updated = had; });
  navigator.serviceWorker.register('sw.js');
}
