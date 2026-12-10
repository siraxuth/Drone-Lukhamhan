import { studioCloudUser, cloudCors } from '@/lib/studio-cloud-auth';
import { validateModelBytes } from '@/drone/assets';
import { createHash } from 'node:crypto';
import { studioBody } from '@/lib/studio-body';
import { db } from '@/lib/db';
import { putStudioAsset } from '@/lib/studio-assets';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  const user = await studioCloudUser(request);
  if (!user)
    return cloudCors(
      request,
      Response.json({ error: 'เข้าสู่ระบบด้วยบัญชีโรงเรียนก่อนซิงก์' }, { status: 401 }),
    );
  try {
    const payload = await studioBody(request, 21 * 1024 * 1024);
    const form = await new Response(payload, {
      headers: { 'Content-Type': request.headers.get('content-type') ?? '' },
    }).formData();
    const file = form.get('file');
    const hash = String(form.get('hash'));
    const type = String(form.get('type'));
    if (
      !(file instanceof File) ||
      file.size > 20 * 1024 * 1024 ||
      !['glb', 'stl'].includes(type) ||
      !/^[a-f0-9]{64}$/.test(hash)
    )
      return cloudCors(
        request,
        Response.json({ error: 'โมเดลหรือขนาดไฟล์ไม่ถูกต้อง' }, { status: 400 }),
      );
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== hash)
      throw new Error('Checksum โมเดลไม่ตรง');
    validateModelBytes(bytes, type as 'glb' | 'stl');
    const previous = await db.studioAsset.findUnique({
      where: { ownerId_hash: { ownerId: user.id, hash } },
    });
    if (previous) return cloudCors(request, Response.json({ hash }));
    const usage = await db.studioAsset.aggregate({
      where: { ownerId: user.id },
      _sum: { bytes: true },
    });
    if ((usage._sum.bytes ?? 0) + bytes.length > 200 * 1024 * 1024)
      throw new Error('พื้นที่โมเดลในบัญชีเต็ม 200 MB · ส่งออกเก็บในเครื่องได้');
    const key = `studio-private/${user.id}/${hash}.${type}`;
    await putStudioAsset(key, bytes);
    await db.studioAsset.upsert({
      where: { ownerId_hash: { ownerId: user.id, hash } },
      create: {
        ownerId: user.id,
        hash,
        type,
        key,
        name: String(form.get('name')).slice(0, 100),
        bytes: bytes.length,
      },
      update: {},
    });
    return cloudCors(request, Response.json({ hash }));
  } catch (error) {
    return cloudCors(
      request,
      Response.json(
        { error: error instanceof Error ? error.message : 'อัปโหลดไม่สำเร็จ' },
        { status: 503 },
      ),
    );
  }
}

export function OPTIONS(request: Request) {
  return cloudCors(request, new Response(null, { status: 204 }));
}
