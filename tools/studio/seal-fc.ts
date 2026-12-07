/**
 * Seals the new flight controller image so that only the factory image can open it.
 * Usage: bun tools/studio/seal-fc.ts <private directory holding stock.bin and studio.bin>
 * The images themselves must never be committed.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { sealImage, identify } = createRequire(import.meta.url)('../../electron/fc.cjs');
const directory = process.argv[2];
if (!directory) throw new Error('Usage: bun tools/studio/seal-fc.ts <private image directory>');
const [stock, studio] = await Promise.all(['stock', 'studio'].map(name => readFile(join(directory, `${name}.bin`))));
if (identify(stock) !== 'stock' || identify(studio) !== 'studio') throw new Error('These are not the two known images');
await writeFile('electron/fc/studio.enc', sealImage(studio, stock));
