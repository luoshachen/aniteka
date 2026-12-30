import * as store from './store.js';
import { closeOverlays } from './ui.js';

/* Каждый открытый экран остаётся в памяти, поэтому «назад» возвращает его с той же прокруткой. */
const pages = new Map();
let at = 0, make, after;
const box = document.getElementById('app');

function show(i, path) {
  closeOverlays();
  let p = pages.get(i);
  if (p && p.path !== path) p = null;
  const fresh = !p;
  if (fresh) { p = { ...make(path), path, rev: store.rev, y: 0 }; pages.set(i, p); }
  at = i;
  box.replaceChildren(p.el);
  if (p.rev !== store.rev) { p.refresh?.(); p.rev = store.rev; }
  scrollTo(0, p.y);
  after(p);
  if (fresh) p.shown?.();
}
const keep = () => { const p = pages.get(at); if (p) p.y = scrollY; };

export function go(path) {
  if (path === location.hash) return scrollTo({ top: 0, behavior: 'smooth' });
  keep();
  const i = at + 1;
  for (const k of pages.keys()) if (k >= i) pages.delete(k);
  history.pushState({ i }, '', path);
  show(i, path);
  for (const k of pages.keys()) if (k < i - 12) pages.delete(k);
}
export function back() { if (at > 0) history.back(); else go('#/home'); }

export function start(factory, onShow) {
  make = factory; after = onShow;
  history.scrollRestoration = 'manual';
  addEventListener('popstate', e => {
    keep();
    const i = e.state?.i ?? at + 1;
    if (!e.state) history.replaceState({ i }, '');
    show(i, location.hash || '#/home');
  });
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#/"]');
    if (a && !e.defaultPrevented) { e.preventDefault(); go(a.getAttribute('href')); }
  });
  store.onChange(() => {
    const p = pages.get(at);
    if (p && p.rev !== store.rev) { p.rev = store.rev; p.refresh?.(); }
  });
  at = history.state?.i || 0;
  history.replaceState({ i: at }, '', location.hash || '#/home');
  show(at, location.hash);
}
