// Réseau d'abord (toujours la dernière version, sans la copie de 10 minutes du navigateur), copie locale si pas de réseau ou trop lent.
const CACHE = 'revilou-v4';
const FICHIERS = ['./', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('revilou-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Seulement les fichiers du site : le relais (IA, partage) ne doit jamais recevoir la page en secours.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if(e.request.method !== 'GET' || u.origin !== location.origin) return;
  const cle = e.request.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('/index.html') ? './' : e.request;
  const reseau = fetch(u.href, {cache: 'no-cache'}).then(async r => { if(r.ok){ const cp = r.clone(); await (await caches.open(CACHE)).put(cle, cp); } return r; });
  e.waitUntil(reseau.catch(() => {}));
  e.respondWith((async () => {
    const local = await caches.match(cle, {ignoreSearch: true});
    if(!local) return reseau;
    return Promise.race([reseau.then(r => r.ok ? r : local, () => local), new Promise(ok => setTimeout(() => ok(local), 4000))]);
  })());
});
