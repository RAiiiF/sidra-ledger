// Keeps a copy of the game on the phone so it opens without internet.
// Change VERSION whenever any file changes, so phones fetch the new copy.
const VERSION = 'sidra-v1';
const FILES = ['./', 'index.html', 'style.css', 'engine.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png',
  ...['accounts', 'terms', 'placement', 'week1', 'week2', 'week3', 'week4', 'case'].map(n => `content/${n}.json`)];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION)
    .then(cache => cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('sidra-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(caches.match(event.request, { ignoreSearch: true }).then(hit => hit || fetch(event.request)));
});
