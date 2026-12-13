import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { installerAssets, resolveInstallerUrl, type InstallerPlatform } from './config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const installerName = installerAssets.linux.filename;

function platformFromRequest(request: Request): InstallerPlatform | null {
  const platform = new URL(request.url).searchParams.get('platform') ?? 'linux';
  return Object.hasOwn(installerAssets, platform) ? platform as InstallerPlatform : null;
}

function redirectToInstaller(platform: InstallerPlatform) {
  try { return Response.redirect(resolveInstallerUrl(platform), 302); }
  catch (error) { return Response.json({ error: (error as Error).message }, { status: 503 }); }
}

async function installerResponse(request: Request, includeBody: boolean) {
  if (process.env.DRONE_STUDIO_INSTALLER_URL) return redirectToInstaller('linux');

  const path = join(process.cwd(), 'release', installerName);
  let size: number;
  try {
    size = (await stat(path)).size;
  } catch {
    return redirectToInstaller('linux');
  }

  const baseHeaders = {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${installerName}"`,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  };
  if (!includeBody) return new Response(null, { headers: { ...baseHeaders, 'Content-Length': String(size) } });

  const range = request.headers.get('range');
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && !match) return new Response(null, { status: 416, headers: { ...baseHeaders, 'Content-Range': `bytes */${size}` } });

  let start = 0;
  let end = size - 1;
  if (match) {
    if (match[1]) start = Number(match[1]);
    if (match[2]) end = Number(match[2]);
    if (!match[1] && match[2]) start = Math.max(0, size - Number(match[2]));
    if (start >= size || end < start) return new Response(null, { status: 416, headers: { ...baseHeaders, 'Content-Range': `bytes */${size}` } });
    end = Math.min(end, size - 1);
  }

  const partial = Boolean(match);
  const stream = createReadStream(path, { start, end });
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    status: partial ? 206 : 200,
    headers: {
      ...baseHeaders,
      'Content-Length': String(end - start + 1),
      ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    },
  });
}

export async function GET(request: Request) {
  const platform = platformFromRequest(request);
  if (!platform) return Response.json({ error: 'Unsupported installer platform.' }, { status: 400 });
  if (platform !== 'linux') return redirectToInstaller(platform);
  return installerResponse(request, true);
}

export async function HEAD(request: Request) {
  const platform = platformFromRequest(request);
  if (!platform) return Response.json({ error: 'Unsupported installer platform.' }, { status: 400 });
  if (platform !== 'linux') return redirectToInstaller(platform);
  return installerResponse(request, false);
}
