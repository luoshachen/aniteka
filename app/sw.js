// Оболочка приложения открывается и без сети. Номер версии подставляет публикация (.github/workflows/pages.yml):
// новая версия скачивается целиком и включается со следующего запуска. Локально файлы всегда берутся с сервера.
const VERSION = 'dev';
const CACHE = 'aniteka-' + VERSION;
const SHELL = ['./', 'style.css', 'manifest.webmanifest', 'icons/mark.svg', 'icons/icon-192.png', 'icons/icon-180.png',
  ...['app', 'api', 'config', 'parts', 'router', 'store', 'ui', 'views'].map(n => `js/${n}.js`)];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('aniteka-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  const key = r.mode === 'navigate' ? './' : r;
  const saved = () => caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true }));
  e.respondWith(VERSION === 'dev'
    ? fetch(r, { cache: 'no-cache' }).catch(async err => { const s = await saved(); if (s) return s; throw err; })
    : saved().then(s => s || fetch(r)));
});
