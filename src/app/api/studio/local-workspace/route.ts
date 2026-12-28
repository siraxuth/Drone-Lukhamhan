import { desktopWorkspaceId } from '@/lib/local-studio-session';
import { getSession } from '@/lib/session';
import { mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { blueprintSchema } from '@/drone/blueprint';
import { validateModelBytes, maxAssetBytes } from '@/drone/assets';
import { parseStudioProject } from '@/studio/project-file';
export const runtime = 'nodejs';

// Desktop ports change between launches. Keep the durable copy outside the webview origin.
async function location(request: Request) {
  if (
    process.env.DRONE_STUDIO_LOCAL !== '1' ||
    !process.env.DRONE_STUDIO_USER_DATA
  )
    return null;
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return null;
  // Next's internal Request URL may normalize the hostname to localhost.
  // Compare with the browser-controlled Host header and require a loopback host.
  if (origin) {
    try {
      const url = new URL(origin);
      if (url.protocol !== 'http:' || url.host !== host) return null;
    } catch {
      return null;
    }
  }
  const session = await getSession();
  if (!session) return null;
  const id = await desktopWorkspaceId();
  const root = join(process.env.DRONE_STUDIO_USER_DATA, 'workspaces');
  if (id.startsWith('local-')) {
    const names = await readdir(/* turbopackIgnore: true */ root).catch(() => [] as string[]);
    const previous = names.filter(name => /^[a-f0-9]{64}$/.test(name) && name.startsWith(id.slice(6)));
    if (previous.length === 1) return join(root, previous[0]);
  }
  return join(root, createHash('sha256').update(id).digest('hex'));
}
async function atomic(path: string, bytes: Uint8Array | string) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, bytes, { mode: 0o600 });
  await rename(temporary, path);
}
export async function GET(request: Request) {
  const root = await location(request);
  if (!root) return new Response(null, { status: 404 });
  const hash = new URL(request.url).searchParams.get('asset');
  try {
    if (hash) {
      if (!/^[a-f0-9]{64}$/.test(hash))
        return new Response(null, { status: 400 });
      const metadata = JSON.parse(
        await readFile(
          /* turbopackIgnore: true */ join(
            /* turbopackIgnore: true */ root,
            hash + '.json',
          ),
          'utf8',
        ),
      );
      const bytes = await readFile(
        /* turbopackIgnore: true */ join(
          /* turbopackIgnore: true */ root,
          hash + '.bin',
        ),
      );
      return new Response(bytes, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Asset-Type': metadata.type,
          'X-Asset-Name': encodeURIComponent(metadata.name),
          'Cache-Control': 'private, no-store',
        },
      });
    }
    const names = await readdir(/* turbopackIgnore: true */ root).catch(
      () => [] as string[],
    );
    const projects = await Promise.all(
      names
        .filter((n) => n.startsWith('project-') && n.endsWith('.json'))
        .map(async (n) =>
          JSON.parse(
            await readFile(
              /* turbopackIgnore: true */ join(
                /* turbopackIgnore: true */ root,
                n,
              ),
              'utf8',
            ),
          ),
        ),
    );
    return Response.json(projects, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
export async function PUT(request: Request) {
  const root = await location(request);
  if (!root) return new Response(null, { status: 404 });
  try {
    await mkdir(root, { recursive: true, mode: 0o700 });
    const hash = new URL(request.url).searchParams.get('asset');
    // Limit bytes while streaming; Content-Length alone is not a trusted bound.
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    const limit = hash ? maxAssetBytes : 6 * 1024 * 1024;
    if (reader)
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > limit) {
          await reader.cancel();
          throw new Error('ไฟล์ใหญ่เกินกำหนด');
        }
        chunks.push(value);
      }
    const bytes = Buffer.concat(chunks);
    if (hash) {
      const type = request.headers.get('x-asset-type');
      if (
        !/^[a-f0-9]{64}$/.test(hash) ||
        !['glb', 'stl'].includes(type ?? '') ||
        createHash('sha256').update(bytes).digest('hex') !== hash
      )
        throw new Error('ไฟล์โมเดลไม่ตรงกับ hash');
      validateModelBytes(bytes, type as 'glb' | 'stl');
      await atomic(join(root, hash + '.bin'), bytes);
      await atomic(
        join(root, hash + '.json'),
        JSON.stringify({
          type,
          name: decodeURIComponent(
            request.headers.get('x-asset-name') ?? hash,
          ).slice(0, 200),
        }),
      );
    } else {
      const project = JSON.parse(bytes.toString());
      if (typeof project.id !== 'string' || project.id.length > 100)
        throw new Error('ID โปรเจกต์ไม่ถูกต้อง');
      project.blueprint = blueprintSchema.parse(project.blueprint);
      if (project.studio)
        project.studio = parseStudioProject(JSON.stringify(project.studio));
      const key = createHash('sha256').update(project.id).digest('hex');
      await atomic(
        join(root, 'project-' + key + '.json'),
        JSON.stringify(project),
      );
    }
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ' },
      { status: 400 },
    );
  }
}
