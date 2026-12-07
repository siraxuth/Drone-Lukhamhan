import { DRONE_MODEL } from '@/lib/drone-assets';

const cacheName = 'drone-studio-offline-v1';
export const storageNamespace = (user: string) => `drone-studio:${user}`;

export async function offlineExpiry(user: string) {
  if (!('caches' in window)) return 0;
  const lease = await (await caches.open(cacheName)).match('/api/studio/lease');
  const grant = lease && await lease.json();
  return grant?.user === user ? Number(grant.expires) : 0;
}

export async function prepareOffline() {
  if (!('serviceWorker' in navigator)) throw new Error('เบราว์เซอร์นี้ยังใช้ Studio ออฟไลน์ไม่ได้');
  await navigator.serviceWorker.register('/studio-worker.js');
  const worker = (await navigator.serviceWorker.ready).active;
  if (!worker) throw new Error('เปิดโหมดออฟไลน์ไม่สำเร็จ');
  const assets = [
    ...Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]'), node => node.src),
    ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"], link[rel="preload"]'), node => node.href),
    ...performance.getEntriesByType('resource').map(entry => entry.name),
    DRONE_MODEL.low,
  ];
  return await new Promise<number>((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(() => {
      channel.port1.close();
      reject(new Error('บันทึกหน้า Studio ใช้เวลานานเกินไป'));
    }, 45_000);
    channel.port1.onmessage = ({ data }) => {
      window.clearTimeout(timeout);
      channel.port1.close();
      if (data.error) reject(new Error(data.error));
      else resolve(data.expires);
    };
    worker.postMessage({ action: 'prepare', assets }, [channel.port2]);
  });
}

export async function clearStudioOffline() {
  if (!('caches' in window)) return;
  const registration = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration('/studio');
  const worker = registration && registration.active;
  if (!worker) {
    await caches.delete(cacheName);
    return;
  }
  await new Promise<void>(resolve => {
    const channel = new MessageChannel();
    const finish = () => { window.clearTimeout(timeout); channel.port1.close(); resolve(); };
    const timeout = window.setTimeout(() => { void caches.delete(cacheName).finally(finish); }, 1500);
    channel.port1.onmessage = finish;
    worker.postMessage({ action: 'clear' }, [channel.port2]);
  });
}
