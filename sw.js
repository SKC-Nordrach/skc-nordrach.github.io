// Service Worker: Offline-Grundgerüst und Push-Nachrichten
const CACHE = 'skc-v69';
const DATEIEN = ['./', './index.html', './css/app.css', './js/app.js', './js/logic.js', './js/config.js',
  './js/spielbericht.js', './js/pdf.js', './js/taktik.js', './js/ligaliste.js', './js/ligatabelle.js', './js/historie.js', './js/feste.js', './manifest.webmanifest', './icons/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(DATEIEN))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))));
  self.clients.claim();
});
// Eigene Dateien: erst Netz, bei Offline aus dem Cache. Supabase-Anfragen nie cachen.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const k = r.clone(); caches.open(CACHE).then(c => c.put(e.request, k)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { d = { titel: 'SKC Nordrach', text: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.titel || 'SKC Nordrach', {
    body: d.text || '', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { url: d.url || './' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const ziel = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.navigate(ziel); return c.focus(); }
    return clients.openWindow(ziel);
  }));
});
