// Garde toute l'appli dans le téléphone pour qu'elle marche sans réseau.
// À chaque modification de l'appli : augmenter VERSION.
importScripts('fichiers.js');
const VERSION = 'muscu-8';
// Les photos et la police déjà dans le téléphone sont reprises sans être retéléchargées :
// la mise à jour est rapide, et reprend où elle en était si l'appli est fermée.
// Pour changer une photo, lui donner un nouveau nom.
const lourd = f => /^img\/|\.ttf$/.test(f);
async function garder(c, f) {
  const deja = lourd(f) && await caches.match(new URL(f, self.registration.scope).href);
  if (deja) return c.put(f, deja);
  const r = await fetch(new Request(f, { cache: 'reload' }));
  if (!r.ok) throw new Error(f + ' ' + r.status);
  return c.put(f, r);
}
self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => Promise.all(FICHIERS.map(f => garder(c, f)))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('muscu-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
