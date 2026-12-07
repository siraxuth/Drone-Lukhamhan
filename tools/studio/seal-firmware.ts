import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { firmwareFiles, sealFirmware, type FirmwareFiles } from '../../src/studio/firmware-bundle';

const directory = process.argv[2];
if (!directory) throw new Error('Usage: bun tools/studio/seal-firmware.ts <private source directory>');
const entries = await Promise.all(firmwareFiles.map(async name => [name, await readFile(join(directory, name), 'utf8')]));
await writeFile('firmware/studio.avr.aes', sealFirmware(Object.fromEntries(entries) as FirmwareFiles));
