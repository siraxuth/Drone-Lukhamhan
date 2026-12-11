import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const installerName = 'drone-studio-tauri-linux-x86_64.deb';
const releaseBase = 'https://github.com/siraxuth/Drone-Lukhamhan/releases/latest/download';
const installers = {
  'linux-appimage': { filename: 'drone-studio-tauri-linux-x86_64.AppImage', env: 'DRONE_STUDIO_LINUX_APPIMAGE_INSTALLER_URL' },
  'linux-rpm': { filename: 'drone-studio-tauri-linux-x86_64.rpm', env: 'DRONE_STUDIO_LINUX_RPM_INSTALLER_URL' },
  'linux-tar-gz': { filename: 'drone-studio-tauri-linux-x86_64.tar.gz', env: 'DRONE_STUDIO_LINUX_TAR_GZ_INSTALLER_URL' },
  windows: { filename: 'Lukhamhan-Drone-Studio-Windows-x64.exe', env: 'DRONE_STUDIO_WINDOWS_INSTALLER_URL' },
  'macos-arm64': { filename: 'Lukhamhan-Drone-Studio-macOS-arm64.tar.gz', env: 'DRONE_STUDIO_MACOS_ARM64_INSTALLER_URL' },
  'macos-x64': { filename: 'Lukhamhan-Drone-Studio-macOS-x64.tar.gz', env: 'DRONE_STUDIO_MACOS_X64_INSTALLER_URL' },
} as const;
type InstallerPlatform = keyof typeof installers | 'linux';

function platformFromRequest(request: Request): InstallerPlatform | null {
  const platform = new URL(request.url).searchParams.get('platform') ?? 'linux';
  return platform === 'linux' || Object.hasOwn(installers, platform) ? platform as InstallerPlatform : null;
}

function redirectToInstaller(platform: Exclude<InstallerPlatform, 'linux'>) {
  const installer = installers[platform];
  const url = process.env[installer.env] || `${releaseBase}/${installer.filename}`;
  return Response.redirect(url, 302);
}

async function installerResponse(request: Request, includeBody: boolean) {
  const hostedInstaller = process.env.DRONE_STUDIO_INSTALLER_URL;
  if (hostedInstaller) return Response.redirect(hostedInstaller, 302);

  const path = join(process.cwd(), 'release', installerName);
  let size: number;
  try {
    size = (await stat(path)).size;
  } catch {
    return Response.redirect(`${releaseBase}/${installerName}`, 302);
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
