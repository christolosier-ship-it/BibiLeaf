const CACHE = 'bibileaf-v3.0.0';
const FILES = ['./', './index.html', './manifest.json', './styles.css', './app.js', './boot.js', './icons/icon-192.png', './icons/icon-512.png', './icons/garden.webp', './src/models/plant.js', './src/storage/idb.js', './src/platform.js', ...['date', 'html', 'calc'].map(x => './src/utils/' + x + '.js'), ...['tools', 'common', 'editor', 'photo', 'views'].map(x => './src/ui/' + x + '.js'), ...['actions', 'zip', 'xlsx', 'backup'].map(x => './src/import-export/' + x + '.js')];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(url => new Request(url, {
  cache: 'reload'
}))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('bibileaf-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(e.request.mode === 'navigate' ? './index.html' : e.request, {
      ignoreSearch: true
    })) || fetch(e.request);
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(self.registration.scope));
});
