export type DroneAsset = {
  hash: string;
  name: string;
  type: 'glb' | 'stl';
  bytes: Uint8Array;
};
export const maxAssetBytes = 20 * 1024 * 1024;
export const maxArchiveBytes = 100 * 1024 * 1024;
const request = <T>(value: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error);
  });
let opening: Promise<IDBDatabase> | undefined;
function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('drone-workspace', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('assets', { keyPath: 'hash' });
      open.result.createObjectStore('projects', { keyPath: 'id' });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => {
      opening = undefined;
      reject(open.error);
    };
  }));
}
export function validateModelBytes(bytes: Uint8Array, type: 'glb' | 'stl') {
  if (bytes.length > maxAssetBytes || bytes.length < 12)
    throw new Error('ไฟล์โมเดลไม่ถูกต้องหรือใหญ่เกิน 20 MB');
  if (type === 'stl') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = bytes.length >= 84 ? view.getUint32(80, true) : 0;
    if (bytes.length >= 84 && 84 + count * 50 === bytes.length) {
      if (count < 1 || count > 250000)
        throw new Error('STL ต้องมี 1–250,000 triangles');
      for (let i = 84; i < bytes.length; i += 50)
        for (let j = 0; j < 12; j++) {
          const value = view.getFloat32(i + j * 4, true);
          if (!Number.isFinite(value) || Math.abs(value) > 1e6)
            throw new Error('พิกัด STL ไม่ถูกต้อง');
        }
    } else {
      const text = new TextDecoder().decode(bytes);
      const count = (text.match(/facet\s+normal/g) ?? []).length;
      if (!text.trimStart().startsWith('solid') || count < 1 || count > 250000)
        throw new Error('STL ไม่สมบูรณ์หรือมี triangles มากเกินกำหนด');
    }
  }
  if (type === 'glb') {
    if (bytes.length < 20) throw new Error('GLB header ไม่ครบ');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (
      view.getUint32(0, true) !== 0x46546c67 ||
      view.getUint32(4, true) !== 2 ||
      view.getUint32(8, true) !== bytes.length
    )
      throw new Error('ต้องเป็น GLB รุ่น 2 ที่สมบูรณ์');
    const length = view.getUint32(12, true);
    if (length + 20 > bytes.length || view.getUint32(16, true) !== 0x4e4f534a)
      throw new Error('ไม่พบ JSON ใน GLB');
    const json = JSON.parse(
      new TextDecoder().decode(bytes.subarray(20, 20 + length)),
    );
    const walk = (value: unknown): void => {
      if (!value || typeof value !== 'object') return;
      for (const [key, item] of Object.entries(value)) {
        if (
          key === 'uri' &&
          typeof item === 'string' &&
          !item.startsWith('data:')
        )
          throw new Error(
            'โมเดลต้องรวม textures/buffers ไว้ใน GLB ไม่อ้าง URL ภายนอก',
          );
        if (typeof item === 'object') walk(item);
      }
    };
    walk(json);
    if (
      (json.nodes?.length ?? 0) > 2000 ||
      (json.accessors ?? []).reduce(
        (n: number, a: { count?: number }) => n + (a.count ?? 0),
        0,
      ) > 4_000_000
    )
      throw new Error('โมเดลละเอียดเกินไปสำหรับโต๊ะจำลอง');
  }
}
const desktop = () =>
  typeof window !== 'undefined' &&
  ('__TAURI__' in window || !!window.droneStudioDesktop);
async function durable(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error('บันทึกไฟล์ในแอปไม่สำเร็จ');
  return response;
}
export async function putAsset(asset: DroneAsset) {
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', asset.bytes.slice().buffer),
    ),
  )
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
  if (hash !== asset.hash) throw new Error('ไฟล์โมเดลไม่ตรงกับ SHA-256');
  if (desktop())
    await durable(`/api/studio/local-workspace?asset=${asset.hash}`, {
      method: 'PUT',
      headers: {
        'X-Asset-Type': asset.type,
        'X-Asset-Name': encodeURIComponent(asset.name),
      },
      body: asset.bytes.slice().buffer,
    });
  validateModelBytes(asset.bytes, asset.type);
  const db = await database();
  const tx = db.transaction('assets', 'readwrite');
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore('assets').put(asset);
  });
}
export async function getAsset(hash: string): Promise<DroneAsset | undefined> {
  const cached = await request<DroneAsset | undefined>(
    (await database()).transaction('assets').objectStore('assets').get(hash),
  );
  if (cached) return cached;
  if (!desktop()) return undefined;
  const response = await fetch(`/api/studio/local-workspace?asset=${hash}`);
  if (!response.ok) return undefined;
  const asset: DroneAsset = {
    hash,
    name: decodeURIComponent(response.headers.get('x-asset-name') ?? hash),
    type: response.headers.get('x-asset-type') as 'glb' | 'stl',
    bytes: new Uint8Array(await response.arrayBuffer()),
  };
  await putAsset(asset);
  return asset;
}
export async function importAsset(file: File): Promise<DroneAsset> {
  const type = file.name.split('.').at(-1)?.toLowerCase();
  if (type !== 'glb' && type !== 'stl')
    throw new Error('เลือกโมเดล GLB หรือ STL');
  if (file.size > maxAssetBytes) throw new Error('โมเดลต้องไม่เกิน 20 MB');
  const bytes = new Uint8Array(await file.arrayBuffer());
  validateModelBytes(bytes, type);
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
  )
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
  const asset: DroneAsset = { hash, name: file.name, type, bytes };
  await putAsset(asset);
  return asset;
}
export async function putLocalProject<T extends { id: string }>(project: T) {
  if (desktop())
    await durable('/api/studio/local-workspace', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(project),
    });
  const tx = (await database()).transaction('projects', 'readwrite');
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore('projects').put(project);
  });
}
export async function getLocalProjects<T>(): Promise<T[]> {
  if (desktop()) return (await durable('/api/studio/local-workspace')).json();
  return request(
    (await database()).transaction('projects').objectStore('projects').getAll(),
  );
}
