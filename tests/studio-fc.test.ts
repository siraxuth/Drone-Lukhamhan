import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const { createFc, sealImage, openImage } = createRequire(import.meta.url)('../tools/fc/package.cjs');
// Stand-ins: the real images are the vendor's and are not in the repository.
const images = { stock: Buffer.alloc(4096, 1), studio: Buffer.alloc(4096, 2) };
const image = (name: 'stock' | 'studio') => images[name];
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const known = { stock: sha(images.stock), studio: sha(images.studio) };

/** A pretend drone: mtd2 changes only when the flasher is told to write. */
function drone(mtd2: Buffer, { pilot = '0939df3168f03e440859714e3f9b3527', write = 'WRITING\nWRITE-OK\n' } = {}) {
  const state = { mtd2, calls: [] as string[], next: mtd2 };
  const adb = async (args: string[]) => {
    const line = args.join(' ');
    state.calls.push(line);
    if (args[0] === 'devices') return 'List of devices attached\n20080411\tdevice\n';
    if (line.includes('md5sum')) return `${pilot}  /img_app/pilot/pilot\n`;
    if (line.includes('cmdline')) return 'root=/dev/mtdblock2\n';
    if (args.includes('pull')) { await writeFile(args.at(-1)!, state.mtd2); return ''; }
    if (args.includes('push') && line.endsWith('/next')) state.next = await readFile(args.at(-2)!);
    if (line.endsWith('next write')) { if (write.includes('WRITE-OK')) state.mtd2 = state.next; return write; }
    return line.includes('fcflash next') ? 'CHECK-OK\n' : '';
  };
  return { state, adb };
}
async function fcFor(adb: unknown, { backups, sealedFor = images.stock, knownImages = known }: { backups?: string; sealedFor?: Buffer; knownImages?: { stock: string; studio: string | string[] } } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'fc-images-'));
  await writeFile(join(dir, 'studio.enc'), sealImage(images.studio, sealedFor));
  await writeFile(join(dir, 'fcflash'), '');
  return createFc({ adb, known: knownImages, images: dir, backups: backups ?? await mkdtemp(join(tmpdir(), 'fc-test-')), wait: async () => {} });
}

test('the sealed image opens only with the factory image', () => {
  const sealed = sealImage(images.studio, images.stock);
  assert.ok(openImage(sealed, images.stock).equals(images.studio));
  assert.ok(!sealed.includes(images.studio.subarray(0, 64)));
  assert.throws(() => openImage(sealed, Buffer.alloc(4096, 3)));
});

test('installs from a factory drone, keeps its image, and restores from that copy', async () => {
  const { state, adb } = drone(image('stock'));
  const fc = await fcFor(adb);
  const installed = await fc.flash('install');
  assert.equal(installed.changed, true);
  assert.ok((await readFile(installed.backup)).equals(images.stock));
  assert.ok(state.mtd2.equals(images.studio));
  assert.equal((await fc.flash('restore')).state, 'stock');
  assert.ok(state.mtd2.equals(images.stock));
  assert.equal((await fc.flash('install')).state, 'studio');
});

test('cannot restore without a saved factory image, and writes nothing', async () => {
  const { state, adb } = drone(image('studio'));
  await assert.rejects((await fcFor(adb)).flash('restore'), /สำเนา/);
  assert.ok(state.calls.every(call => !call.includes('write') && !call.includes('push')));
});

test('never writes an unknown image, another pilot build, or what is already there', async () => {
  const unknown = drone(Buffer.alloc(4096));
  await assert.rejects((await fcFor(unknown.adb)).flash('install'), /ไม่ตรง/);
  const other = drone(image('stock'), { pilot: 'ffff' });
  await assert.rejects((await fcFor(other.adb)).flash('install'), /คนละรุ่น/);
  const same = drone(image('studio'));
  const backups = await mkdtemp(join(tmpdir(), 'fc-same-'));
  await writeFile(join(backups, 'stock.bin'), images.stock);
  assert.equal((await (await fcFor(same.adb, { backups })).flash('install')).changed, false);
  assert.ok([unknown, other, same].every(d => !d.state.calls.some(call => call.includes('write'))));
});

test('reports a failed write', async () => {
  const bad = drone(image('stock'), { write: 'WRITING\nFAIL write\n' });
  await assert.rejects((await fcFor(bad.adb)).flash('install'), /FAIL write/);
});

test('the existing install action upgrades an older Studio image and keeps its backup', async () => {
  const previous = Buffer.alloc(4096, 3);
  const fake = drone(previous, { pilot: 'f346c7878b11d1c4717f1441d27b1f40' });
  const backups = await mkdtemp(join(tmpdir(), 'fc-upgrade-'));
  await writeFile(join(backups, 'stock.bin'), images.stock);
  const fc = await fcFor(fake.adb, {
    backups,
    knownImages: { stock: known.stock, studio: [sha(previous), known.studio] },
  });
  assert.equal((await fc.status()).state, 'studio');
  const result = await fc.flash('install');
  assert.equal(result.changed, true);
  assert.ok((await readFile(result.backup)).equals(previous));
  assert.ok(fake.state.mtd2.equals(images.studio));
  assert.equal((await fc.flash('install')).changed, false);
});

test('recognizes the native POSHOLD build and its persistent low altitude floor', async () => {
  const fake = drone(image('studio'), { pilot: '42f574574826f2c124bf767ad163216f' });
  const fc = await fcFor(async (args: string[]) => args.join(' ').includes('$(pidof pilot) check ')
    ? 'STATE low\n' : fake.adb(args));
  assert.equal((await fc.status()).state, 'studio');
  assert.deepEqual(await fc.lowAlt('check'), { state: 'low', persistent: true });
  assert.ok(fake.state.calls.every(call => !call.endsWith('next write')));
});

test('low altitude patch runs the tool and reports what the controller holds afterwards', async () => {
  let low = false;
  const calls: string[] = [];
  const adb = async (args: string[]) => {
    const line = args.join(' ');
    calls.push(line);
    if (args[0] === 'devices') return 'List of devices attached\n20080411\tdevice\n';
    if (line.includes('md5sum')) return '0939df3168f03e440859714e3f9b3527  /img_app/pilot/pilot\n';
    if (!line.includes('$(pidof pilot)')) return '';
    if (line.includes(' check ')) return `STATE ${low ? 'low' : 'stock'}\n`;
    low = !line.includes(' restore ');
    return 'OK height floor a -> b\nOK flow scale floor c -> d\n';
  };
  const fc = await fcFor(adb);
  assert.equal((await fc.lowAlt('check')).state, 'stock');
  assert.equal((await fc.lowAlt('patch')).state, 'low');
  assert.equal((await fc.lowAlt('restore')).state, 'stock');
  await assert.rejects(fc.lowAlt('flash' as never));
  assert.ok(calls.every(call => !call.includes('write') && !call.includes('mtd')));
});
