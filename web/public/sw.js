// Service worker del Aula EFA Renacer.
// Solo guarda la "cáscara" de la app (páginas, código, imágenes y fuentes propias).
// NUNCA guarda datos de Supabase (notas, entregas, fotos): esos siempre van por la red.
const VERSION = 'aula-v2'; // v2: logo nuevo (1/12/2026)

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(['./', 'manifest.webmanifest', 'app-192.png', 'emblema.webp', 'logo.webp'])));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase y todo lo externo: directo a la red

  // Páginas: primero la red (siempre la versión nueva); sin señal, la última guardada.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => { const copia = r.clone(); caches.open(VERSION).then((c) => c.put('./', copia)); return r; })
        .catch(() => caches.match('./')),
    );
    return;
  }

  // Código con nombre versionado (assets/...): no cambia nunca, se sirve del celular.
  if (url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.match(req).then((g) => g || fetch(req).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); }
        return r;
      })),
    );
    return;
  }

  // Resto (íconos, imágenes de fondo): lo guardado al instante y se actualiza por detrás.
  e.respondWith(
    caches.match(req).then((g) => {
      const red = fetch(req).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); }
        return r;
      }).catch(() => g);
      return g || red;
    }),
  );
});
