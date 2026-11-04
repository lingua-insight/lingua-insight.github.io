/* Scope caching to Thai Lexicon; unrelated pages on this GitHub origin are untouched. */
const VERSION = 'thai-atlas-github-root-v2-20261104';
const SHELL = `${VERSION}-shell`, MEDIA = `${VERSION}-media`, FULL = `${VERSION}-full`;
const CURRENT = [FULL, SHELL, MEDIA];
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k =>
    (k.startsWith('thai-atlas-github-root-') || k.startsWith('thai-atlas-v1')) && !k.startsWith(VERSION)
  ).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
async function cached(req) {
  for (const name of CURRENT) { const hit = await (await caches.open(name)).match(req); if (hit) return hit; }
}
async function store(req, response, name) {
  if (response.ok && response.status === 200) await (await caches.open(name)).put(req, response);
}
function isOwnPath(path) {
  return path === '/' || path === '/index.html' || /^\/(atlas|assets|content|brand|sfx)\//.test(path)
    || ['/manifest.webmanifest', '/asset-manifest.json', '/favicon.svg', '/icon-512.png'].includes(path);
}
async function rangeResponse(req, hit) {
  const data = await hit.arrayBuffer(), size = data.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!match) return new Response(data, { headers: hit.headers });
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const headers = new Headers(hit.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  headers.set('Accept-Ranges', 'bytes');
  return new Response(data.slice(start, end + 1), { status: 206, statusText: 'Partial Content', headers });
}
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !isOwnPath(url.pathname)) return;
  const isAudio = /^\/atlas\/audio\//.test(url.pathname);
  if (req.headers.has('range')) {
    if (!isAudio) return;
    event.respondWith((async () => {
      const fullRequest = new Request(url.href);
      const hit = await cached(fullRequest);
      if (hit) return rangeResponse(req, hit);
      return fetch(req);
    })());
    // Cache the complete MP3 independently; Safari may only request small byte ranges.
    event.waitUntil((async () => {
      const fullRequest = new Request(url.href);
      if (!await cached(fullRequest)) {
        try { await store(fullRequest, await fetch(fullRequest), MEDIA); } catch { /* offline */ }
      }
    })());
    return;
  }
  const fresh = req.mode === 'navigate' || /\/(index|stats)\.json$/.test(url.pathname) || url.pathname === '/asset-manifest.json';
  event.respondWith((async () => {
    if (fresh) {
      try {
        const response = await fetch(req);
        if (response.ok) { await store(req, response.clone(), SHELL); return response; }
        return (await cached(req)) || response;
      } catch {
        return (await cached(req)) || (req.mode === 'navigate' ? await cached('/') : null) || Response.error();
      }
    }
    const hit = await cached(req);
    if (hit) return hit;
    const response = await fetch(req);
    if (response.ok) await store(req, response.clone(), isAudio ? MEDIA : SHELL);
    return response;
  })());
});
