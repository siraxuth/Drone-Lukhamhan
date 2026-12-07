const cacheName = 'drone-studio-offline-v1';
const leasePath = '/api/studio/lease';
const snapshotPath = '/studio/offline-snapshot';
const snapshotRequest = new Request(new URL(snapshotPath, self.location.origin));
const leaseRequest = new Request(new URL(leasePath, self.location.origin));
const allowedAsset = url => url.origin === self.location.origin && (
  url.pathname.startsWith('/_next/static/') || /^\/models\/drone(?:-lite)?\.glb$/.test(url.pathname)
);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

let operations = Promise.resolve();
self.addEventListener('message', event => {
  const message = event.data;
  if (message?.action !== 'prepare' && message?.action !== 'clear') return;

  operations = operations.catch(() => {}).then(async () => {
    if (message.action === 'clear') {
      await caches.delete(cacheName);
      return 0;
    }
    const lease = await fetch(leasePath, { cache: 'no-store', redirect: 'error' });
    if (!lease.ok) throw new Error('กรุณาเข้าสู่ระบบก่อนเตรียมใช้แบบออฟไลน์');
    const { expires } = await lease.clone().json();
    const response = await fetch('/studio', { cache: 'no-store', redirect: 'error' });
    const html = await response.clone().text();
    if (!response.ok || !html.includes('data-studio-shell')) throw new Error('โหลดหน้า Studio ไม่สำเร็จ');
    const cache = await caches.open(cacheName);
    const shellAssets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(match => match[1]);
    const candidates = [...message.assets, ...shellAssets]
      .flatMap(path => path.split(/(?:\s+|%20)(?=\/_next\/static\/)/))
      .map(path => new URL(path, self.location.origin));
    const assets = [...new Set(candidates.filter(allowedAsset).map(url => url.href))];
    try {
      await cache.addAll(assets.map(url => new Request(url, { cache: 'reload' })));
      await cache.put(snapshotRequest, response);
      await cache.put(leaseRequest, lease);
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
    return expires;
  });
  event.waitUntil(operations.then(
    expires => event.ports[0]?.postMessage({ expires }),
    error => event.ports[0]?.postMessage({ error: error.message }),
  ));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && (url.pathname === '/studio' || url.pathname === '/studio/')) {
    event.respondWith((async () => {
      let response;
      try {
        response = await fetch(request);
      } catch {
        const cache = await caches.open(cacheName);
        const lease = await cache.match(leaseRequest);
        const expires = lease && (await lease.json()).expires;
        if (expires > Date.now()) {
          const saved = await cache.match(snapshotRequest);
          if (saved) return saved;
        }
        await caches.delete(cacheName);
        return new Response('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Drone Studio</title><p>เชื่อมต่ออินเทอร์เน็ตและเข้าสู่ระบบเพื่อเปิด Drone Studio</p>', {
          status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      if (response.redirected || response.status === 401 || response.status === 403) await caches.delete(cacheName);
      return response;
    })());
  } else if (allowedAsset(url)) {
    event.respondWith((async () => {
      try { return await fetch(request); }
      catch { return (await (await caches.open(cacheName)).match(request)) ?? Response.error(); }
    })());
  }
});
