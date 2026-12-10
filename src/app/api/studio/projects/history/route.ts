import { studioCloudUser, cloudCors } from '@/lib/studio-cloud-auth';
import { db } from '@/lib/db';
import { createHash } from 'node:crypto';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  const user = await studioCloudUser(request);
  if (!user) return cloudCors(request, new Response(null, { status: 401 }));
  const query = new URL(request.url).searchParams;
  const id = query.get('project');
  if (!id || id.length > 100)
    return cloudCors(request, new Response(null, { status: 400 }));
  const key = createHash('sha256')
    .update(user.id + ':' + id)
    .digest('hex');
  const project = await db.studioProject.findFirst({
    where: { id: key, ownerId: user.id },
    select: { id: true },
  });
  if (!project) return cloudCors(request, new Response(null, { status: 404 }));
  const revision = query.get('revision');
  if (revision) {
    const row = await db.studioProjectRevision.findUnique({
      where: {
        projectId_revision: { projectId: key, revision: Number(revision) },
      },
    });
    return cloudCors(request, Response.json(row));
  }
  const revisions = await db.studioProjectRevision.findMany({
    where: { projectId: key },
    orderBy: { revision: 'desc' },
    take: 50,
    select: { revision: true, createdAt: true },
  });
  return cloudCors(request, Response.json({ revisions }));
}
export function OPTIONS(request: Request) {
  return cloudCors(request, new Response(null, { status: 204 }));
}
