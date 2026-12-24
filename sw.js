/* 投资消化笔记 Service Worker —— 保底离线可读，内容始终网络优先取新 */
const VERSION = 'v9';
const CACHE = 'invest-digest-' + VERSION;
const SCOPE = new URL('./', self.location.href).href;
const CORE = [
  SCOPE,
  SCOPE + 'index.html',
  SCOPE + 'charts-manifest.json',
  SCOPE + 'manifest.json',
  SCOPE + 'icon-192.png',
  SCOPE + 'icon-512.png',
  SCOPE + 'icon-maskable-512.png',
  SCOPE + 'apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    const c = await caches.open(CACHE);
    await Promise.all(CORE.map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    const keys = await caches.keys();
    await Promise.all(keys.filter(function (k) {
      return k.indexOf('invest-digest-') === 0 && k !== CACHE;
    }).map(function (k) { return caches.delete(k); }));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.href.indexOf(SCOPE) !== 0) return;

  /* 页面导航：网络优先，断网回落缓存（保证每天推送的新内容立即可见） */
  if (req.mode === 'navigate') {
    e.respondWith((async function () {
      const c = await caches.open(CACHE);
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.status === 200) {
          c.put(SCOPE + 'index.html', fresh.clone()).catch(function () {});
        }
        return fresh;
      } catch (err) {
        return (await c.match(req)) ||
               (await c.match(SCOPE + 'index.html')) ||
               (await c.match(SCOPE)) ||
               new Response('离线且无缓存，请联网后再打开一次。', {
                 status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
               });
      }
    })());
    return;
  }

  /* 静态资源：缓存优先，命中即返回，未命中走网络并回填 */
  e.respondWith((async function () {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.status === 200 && res.type === 'basic') {
        c.put(req, res.clone()).catch(function () {});
      }
      return res;
    } catch (err) {
      return new Response('', { status: 504 });
    }
  })());
});
