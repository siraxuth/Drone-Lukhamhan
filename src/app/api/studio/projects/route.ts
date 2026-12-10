import { studioCloudUser, cloudCors } from '@/lib/studio-cloud-auth';
import { studioBody } from '@/lib/studio-body';
import { db } from '@/lib/db';
import { parseStudioProject } from '@/studio/project-file';
import { blueprintSchema } from '@/drone/blueprint';
import { randomUUID, createHash } from 'node:crypto';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  const user = await studioCloudUser(request);
  if (!user)
    return cloudCors(
      request,
      Response.json({ error: 'เข้าสู่ระบบด้วยบัญชีโรงเรียนก่อนซิงก์' }, { status: 401 }),
    );
  try {
    const [projects, assets] = await Promise.all([
      db.studioProject.findMany({
        where: { ownerId: user.id },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      db.studioAsset.findMany({
        where: { ownerId: user.id },
        select: { hash: true, name: true, type: true },
      }),
    ]);
    return cloudCors(
      request,
      Response.json({
        projects: projects.map((p) => ({
          id:
            (p.data as { id?: string; blueprint: { id: string } }).id ??
            (p.data as { blueprint: { id: string } }).blueprint.id,
          name: p.name,
          blueprint: (p.data as { blueprint: unknown }).blueprint,
          studio: (p.data as { studio?: unknown }).studio,
          revision: p.revision,
          updatedAt: p.updatedAt,
        })),
        assets,
      }),
    );
  } catch {
    return cloudCors(
      request,
      Response.json(
        { error: 'ที่เก็บโปรเจกต์ยังไม่พร้อม · ตรวจ migration ของ Studio' },
        { status: 503 },
      ),
    );
  }
}
export async function PUT(request: Request) {
  const user = await studioCloudUser(request);
  if (!user)
    return cloudCors(
      request,
      Response.json({ error: 'เข้าสู่ระบบด้วยบัญชีโรงเรียนก่อนซิงก์' }, { status: 401 }),
    );
  try {
    const raw = JSON.parse(
      (await studioBody(request, 6 * 1024 * 1024)).toString(),
    );
    const blueprint = blueprintSchema.parse(raw.blueprint);
    const studio = raw.studio
      ? parseStudioProject(JSON.stringify(raw.studio))
      : undefined;
    if (
      typeof raw.id !== 'string' ||
      raw.id.length > 100 ||
      typeof raw.name !== 'string'
    )
      return cloudCors(
        request,
        Response.json({ error: 'ข้อมูลโปรเจกต์ไม่ถูกต้อง' }, { status: 400 }),
      );
    const assets = [
      ...new Set(blueprint.modules.flatMap((m) => (m.asset ? [m.asset] : []))),
    ];
    if (
      assets.length &&
      (await db.studioAsset.count({
        where: { ownerId: user.id, hash: { in: assets } },
      })) !== assets.length
    )
      throw new Error('อัปโหลดโมเดลทุกชิ้นให้ครบก่อนบันทึกโปรเจกต์');
    const result = await db.$transaction(async (tx) => {
      const storageId = (id: string) =>
        createHash('sha256')
          .update(user.id + ':' + id)
          .digest('hex');
      const previous = await tx.studioProject.findUnique({
        where: { id: storageId(raw.id) },
      });
      if (previous && previous.ownerId !== user.id)
        throw new Error('โปรเจกต์นี้เป็นของบัญชีอื่น');
      const conflict = !!previous && raw.baseRevision !== previous.revision;
      const clientId = conflict ? randomUUID() : raw.id;
      const id = storageId(clientId);
      const data = JSON.parse(
        JSON.stringify({ id: clientId, blueprint, studio }),
      );
      const name = raw.name.slice(0, 100) + (conflict ? ' · สำเนาขัดแย้ง' : '');
      let revision = 1;
      if (previous && !conflict) {
        const updated = await tx.studioProject.updateMany({
          where: { id, ownerId: user.id, revision: previous.revision },
          data: { name, data, revision: { increment: 1 } },
        });
        if (!updated.count)
          throw new Error('โปรเจกต์เปลี่ยนระหว่างซิงก์ · ลองใหม่เพื่อสร้างสำเนา');
        revision = previous.revision + 1;
      } else
        await tx.studioProject.create({
          data: { id, ownerId: user.id, name, data },
        });
      await tx.studioProjectRevision.create({
        data: { projectId: id, revision, data },
      });
      return { id: clientId, name, revision, conflict };
    });
    return cloudCors(request, Response.json(result));
  } catch (error) {
    return cloudCors(
      request,
      Response.json(
        {
          error: error instanceof Error ? error.message : 'บันทึกโปรเจกต์ไม่สำเร็จ',
        },
        { status: 400 },
      ),
    );
  }
}

export function OPTIONS(request: Request) {
  return cloudCors(request, new Response(null, { status: 204 }));
}
