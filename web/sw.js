// Service worker: guarda la app en el celular para que abra rápido.
// Los datos (validaciones) SIEMPRE van al servidor, nunca se cachean.
const VERSION = 'tmc-pases-v7';
const ARCHIVOS = ['./', 'index.html', 'css/app.css', 'js/config.js', 'js/api.js', 'js/demo.js', 'js/pases.js', 'js/app.js', 'js/docx-base.js',
  'lib/supabase.js', 'lib/jszip.min.js', 'lib/qrcode.min.js', 'lib/jsqr.min.js', 'img/frente.jpg', 'img/reverso.jpg', 'img/icono-192.png', 'img/logo.jpg', 'img/logo-mini.jpg',
  'fonts/poppins-latin-500-normal.woff2', 'fonts/poppins-latin-600-normal.woff2', 'fonts/poppins-latin-700-normal.woff2', 'fonts/libre-baskerville-latin-700-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS))); self.skipWaiting() });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))); self.clients.claim() });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // Supabase y todo lo externo: siempre en línea
  // Primero la red (para tener siempre la última versión); si no hay red, la copia guardada
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
