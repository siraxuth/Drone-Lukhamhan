import { studioProjectExtension, studioProjectMime } from '@/studio/project-format';
import { zip, unzip, strToU8, strFromU8 } from 'fflate';
import {
  blueprintSchema,
  rcsaBlueprint,
  type DroneBlueprint,
} from './blueprint';
import {
  getAsset,
  putAsset,
  maxArchiveBytes,
  maxAssetBytes,
  type DroneAsset,
} from './assets';
export type WorkspaceArchive = {
  format: 'lukhamhan-drone-workspace';
  version: 2;
  blueprint: DroneBlueprint;
  studio?: unknown;
  assets: Array<{ hash: string; name: string; type: 'glb' | 'stl' }>;
};
export async function packWorkspace(
  blueprint: DroneBlueprint,
  studio?: unknown,
): Promise<Uint8Array> {
  const assets: DroneAsset[] = [];
  for (const hash of new Set(
    blueprint.modules.flatMap((m) => (m.asset ? [m.asset] : [])),
  )) {
    const asset = await getAsset(hash);
    if (!asset) throw new Error(`ไม่พบโมเดล ${hash.slice(0, 8)} ในเครื่องนี้`);
    assets.push(asset);
  }
  const manifest: WorkspaceArchive = {
    format: 'lukhamhan-drone-workspace',
    version: 2,
    blueprint: blueprintSchema.parse(blueprint),
    studio,
    assets: assets.map(({ bytes, ...asset }) => asset),
  };
  const files: Record<string, Uint8Array> = {
    'manifest.json': strToU8(JSON.stringify(manifest)),
  };
  assets.forEach((asset) => {
    files[`assets/${asset.hash}.${asset.type}`] = asset.bytes;
  });
  if (
    Object.values(files).reduce((sum, data) => sum + data.byteLength, 0) >
    maxArchiveBytes
  )
    throw new Error('โปรเจกต์รวมต้องไม่เกิน 100 MB');
  return new Promise((resolve, reject) =>
    zip(files, { level: 0 }, (error, data) =>
      error ? reject(error) : resolve(data),
    ),
  );
}
export async function unpackWorkspace(
  bytes: Uint8Array,
): Promise<WorkspaceArchive> {
  if (bytes.byteLength > maxArchiveBytes) throw new Error('ไฟล์ใหญ่เกิน 100 MB');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    const studio = JSON.parse(strFromU8(bytes));
    return {
      format: 'lukhamhan-drone-workspace',
      version: 2,
      studio,
      blueprint: blueprintSchema.parse(
        studio.workspace?.blueprint ?? rcsaBlueprint(),
      ),
      assets: [],
    };
  }
  let total = 0;
  let entries = 0;
  const files = await new Promise<Record<string, Uint8Array>>(
    (resolve, reject) =>
      unzip(
        bytes,
        {
          filter: (entry) => {
            if (
              ++entries > 102 ||
              entry.compression !== 0 ||
              entry.size !== entry.originalSize
            )
              throw new Error(
                'แพ็กเกจต้องใช้ ZIP แบบ stored ของ Drone Studio และมีไม่เกิน 102 ไฟล์',
              );
            total += entry.originalSize;
            if (
              total > maxArchiveBytes ||
              entry.originalSize > Math.max(maxAssetBytes, 5_500_000)
            )
              throw new Error('ขนาดข้อมูลหลังแตกไฟล์เกินกำหนด');
            if (
              entry.name.includes('..') ||
              entry.name.startsWith('/') ||
              entry.name.includes('\\')
            )
              throw new Error('พาธในโปรเจกต์ไม่ถูกต้อง');
            return true;
          },
        },
        (error, data) => (error ? reject(error) : resolve(data)),
      ),
  );
  if (!files['manifest.json']) throw new Error('ไม่พบ manifest โปรเจกต์');
  const manifest = JSON.parse(
    strFromU8(files['manifest.json']),
  ) as WorkspaceArchive;
  if (
    manifest.format !== 'lukhamhan-drone-workspace' ||
    manifest.version !== 2 ||
    !Array.isArray(manifest.assets) ||
    manifest.assets.length > 100
  )
    throw new Error('รูปแบบโปรเจกต์ไม่รองรับ');
  manifest.blueprint = blueprintSchema.parse(manifest.blueprint);
  const verified: DroneAsset[] = [];
  for (const item of manifest.assets) {
    if (
      !/^[a-f0-9]{64}$/.test(item.hash) ||
      !['glb', 'stl'].includes(item.type) ||
      typeof item.name !== 'string'
    )
      throw new Error('ข้อมูลโมเดลไม่ถูกต้อง');
    const data = files[`assets/${item.hash}.${item.type}`];
    if (!data || data.length > maxAssetBytes)
      throw new Error('โมเดลในโปรเจกต์ไม่ครบหรือใหญ่เกินกำหนด');
    const hash = Array.from(
      new Uint8Array(
        await crypto.subtle.digest('SHA-256', data.slice().buffer),
      ),
    )
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('');
    if (hash !== item.hash) throw new Error('Checksum โมเดลไม่ตรง');
    verified.push({ ...item, bytes: data });
  }
  for (const module of manifest.blueprint.modules)
    if (module.asset && !verified.some((a) => a.hash === module.asset))
      throw new Error('โปรเจกต์ขาดไฟล์โมเดล');
  for (const asset of verified) await putAsset(asset);
  return manifest;
}
export function downloadArchive(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(
    new Blob([bytes.slice().buffer], {
      type: studioProjectMime,
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|]/g, '-')}${studioProjectExtension}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
