// Service Worker: Offline-Grundgerüst und Push-Nachrichten
const CACHE = 'skc-v223';
const V = CACHE.slice(5);
// Module mit Versionsnummer: Sonst liefert der Service Worker der alten Version beim ersten Öffnen nach einem Update alte Module zur neuen js/app.js, und die App startet nicht
const MODULE = ['app', 'logic', 'design', 'config', 'spielbericht', 'pdf', 'taktik', 'ligaliste', 'ligatabelle', 'historie', 'feste', 'liveticker', 'pokal', 'wurfauswertung', 'neues', 'duell', 'captcha', 'bahn', 'hilfe', 'netz', 'verlauf', 'teilbild'].map(m => `./js/${m}.js?v=${V}`);
const DATEIEN = ['./', './index.html', `./css/app.css?v=${V}`, './css/app.css', './js/supabase.js', ...MODULE, './manifest.webmanifest', './icons/icon-192.png', './css/fonts/anton.woff2', './css/fonts/inter.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(DATEIEN.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE && x !== DATEN).map(x => caches.delete(x)))));
  self.clients.claim();
});
// Netz mit Zeitlimit, sonst Cache
const mitZeitlimit = (p, ms) => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(new Error('zeit')), ms))]);
const DATEN = 'skc-daten-2';   // Name muss zu DATEN_CACHE in js/app.js passen
// Adressen mit sekundengenauer Uhrzeit kommen nie wieder vor: nicht ablegen, sonst wächst der Speicher ständig
const EINMALIG = /T\d\d(:|%3A)\d\d(:|%3A)\d\d/i;
// Gelesene Daten mit Uhrzeit ablegen, damit die App bei Funkloch den Stand nennen kann
const ablegen = async (req, r) => {
  const h = new Headers(r.headers); h.set('x-skc-stand', new Date().toISOString());
  const k = new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: h });
  (await caches.open(DATEN)).put(req, k);
};
// Nur gültige Antworten ablegen: Eine Fehlerseite des Servers würde sonst bis zum nächsten Update statt der App erscheinen
const merken = schluessel => r => { if (r.ok) { const k = r.clone(); caches.open(CACHE).then(c => c.put(schluessel, k)); } return r; };
const aufraeumen = async () => { const c = await caches.open(DATEN), k = await c.keys(); if (k.length > 150) await Promise.all(k.slice(0, k.length - 100).map(x => c.delete(x))); };
self.addEventListener('message', e => { if (e.data === 'daten-leeren') caches.delete(DATEN); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Supabase-Daten (nur Lesen): erst Netz, bei Funkloch oder nach 5 s die zuletzt geladenen Daten dieses Geräts
  if (url.hostname.endsWith('.supabase.co') && url.pathname.startsWith('/rest/v1/')) {
    const netz = fetch(e.request).then(r => { if (r.ok && !EINMALIG.test(url.search)) { const k = r.clone(); ablegen(e.request, k); } return r; });
    e.respondWith(mitZeitlimit(netz, 5000).catch(() => caches.open(DATEN).then(c => c.match(e.request)).then(r => {
      if (!r) return netz;
      // Der App sagen, dass sie gespeicherte Daten zeigt (Hinweis „Kein Netz · Stand …“)
      self.clients.get(e.clientId).then(k => k?.postMessage({ typ: 'aus-speicher', stand: r.headers.get('x-skc-stand') })).catch(() => {});
      return r;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  // Programmdateien dieser Version: sofort aus dem Cache (jede neue Version hat einen eigenen Cache)
  const istStart = url.pathname.endsWith('/') || url.pathname.endsWith('index.html');
  // Andere Seiten (z. B. datenschutz.html): erst Netz, offline aus dem Cache; nie als Startseite ablegen
  if (e.request.mode === 'navigate' && !istStart) {
    e.respondWith(fetch(e.request).then(merken(e.request))
      .catch(() => caches.match(e.request)));
    return;
  }
  if (!istStart) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(merken(e.request))));
    return;
  }
  // Startseite: erst Netz (damit Updates ankommen), nach 1,5 s, offline oder bei einer Störung des Servers aus dem Cache
  e.waitUntil(aufraeumen().catch(() => {}));
  const netz = fetch(e.request, { cache: 'no-cache' }).then(merken('./index.html'));
  e.respondWith(mitZeitlimit(netz.then(r => { if (!r.ok) throw new Error('störung'); return r; }), 1500).catch(() => caches.match('./index.html').then(r => r || netz)));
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
