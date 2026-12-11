import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const origin = 'https://cdn.dekgp.com/drone_lukhamhan/lessons/lettering/';
const manifestPath = new URL('./docs-media.json', import.meta.url);
const refresh = process.argv.includes('--refresh');
const expected = refresh ? {} : JSON.parse(await readFile(manifestPath, 'utf8'));
const assets = new Set();
for (const file of (await readdir('content/docs', { recursive: true })).filter(name => name.endsWith('.mdx'))) {
  const source = await readFile(join('content/docs', file), 'utf8');
  for (const match of source.matchAll(/<Lesson(Image|Video)\b([^>]+)>/g)) {
    const name = /name="([^"]+)"/.exec(match[2])?.[1];
    if (!name) continue;
    if (match[1] === 'Video') { assets.add(name + '.mp4'); assets.add(name + '-poster.webp'); }
    else assets.add(name + '.' + (/ext="([^"]+)"/.exec(match[2])?.[1] || 'webp'));
  }
}
const cache = '.desktop-cache/docs-media';
await mkdir(cache, { recursive: true });
const hashFile = async path => {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
};
const result = {};
for (const name of [...assets].sort()) {
  if (!/^[a-z0-9-]+\.(webp|gif|mp4)$/.test(name)) throw new Error('Invalid lesson asset: ' + name);
  if (!refresh && !expected[name]) throw new Error('Refresh the offline media manifest for: ' + name);
  const path = join(cache, name);
  let hash = await hashFile(path).catch(() => '');
  if (!hash || refresh || hash !== expected[name]) {
    const response = await fetch(origin + name, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok || !response.body) throw new Error(`Lesson asset ${name}: HTTP ${response.status}`);
    const temporary = path + '.part';
    let size = 0;
    const digest = createHash('sha256');
    try {
      await pipeline(Readable.fromWeb(response.body), new Transform({
        transform(chunk, _encoding, callback) {
          size += chunk.length;
          if (size > 64 * 1024 * 1024) return callback(new Error('Lesson asset exceeds 64 MiB: ' + name));
          digest.update(chunk); callback(null, chunk);
        },
      }), createWriteStream(temporary));
      hash = digest.digest('hex');
      if (!refresh && hash !== expected[name]) throw new Error('Lesson media checksum mismatch: ' + name);
      await rename(temporary, path);
    } finally { await rm(temporary, { force: true }); }
  }
  result[name] = hash;
}
if (refresh) await writeFile(manifestPath, JSON.stringify(result, null, 2) + '\n');
const output = 'public/desktop-docs/lettering';
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const name of assets) await cp(join(cache, name), join(output, name));
console.log(`Bundled ${assets.size} verified lesson images, posters and videos for offline Docs.`);
