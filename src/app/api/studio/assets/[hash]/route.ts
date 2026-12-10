import { studioCloudUser, cloudCors } from '@/lib/studio-cloud-auth';
import { db } from '@/lib/db';
import { readStudioAsset } from '@/lib/studio-assets';
export const runtime = 'nodejs';
export async function GET(
  request: Request,
  { params }: { params: Promise<{ hash: string }> },
) {
  const user = await studioCloudUser(request);
  if (!user) return cloudCors(request, new Response(null, { status: 401 }));
  const { hash } = await params;
  const asset = await db.studioAsset.findUnique({
    where: { ownerId_hash: { ownerId: user.id, hash } },
  });
  if (!asset) return cloudCors(request, new Response(null, { status: 404 }));
  try {
    const bytes = await readStudioAsset(asset.key);
    return cloudCors(
      request,
      new Response(bytes?.slice().buffer, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Cache-Control': 'private, max-age=86400',
        },
      }),
    );
  } catch {
    return cloudCors(request, new Response(null, { status: 503 }));
  }
}

export function OPTIONS(request: Request) {
  return cloudCors(request, new Response(null, { status: 204 }));
}
