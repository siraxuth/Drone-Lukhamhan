import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const firmwareFiles = ['DroneEasy.cpp', 'DroneEasy.hpp', 'Servo.ino', 'config.hpp', 'ledStrip.cpp', 'ledStrip.hpp', 'protocol.cpp', 'protocol.hpp'] as const;
export type FirmwareFiles = Record<(typeof firmwareFiles)[number], string>;

const magic = Buffer.from('DSFW1');
const nonceSize = 12;
const tagSize = 16;
// The offline desktop runtime must compile from its installer without a user-provided .env.
// This key only obscures bundled source at rest; the source API still requires an allowed session.
const bundledKey = createHash('sha256').update('lukhamhan-drone-studio-offline-firmware-bundle-v1').digest();

function getKey() {
  return bundledKey;
}

export function sealFirmware(files: FirmwareFiles, key = getKey()) {
  const nonce = randomBytes(nonceSize);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(magic);
  return Buffer.concat([magic, nonce, cipher.update(JSON.stringify(files), 'utf8'), cipher.final(), cipher.getAuthTag()]);
}

export function openFirmware(data: Buffer, key = getKey()): FirmwareFiles {
  const start = magic.length + nonceSize;
  if (data.length <= start + tagSize || !data.subarray(0, magic.length).equals(magic)) throw new Error('Invalid Studio firmware bundle');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(magic.length, start));
  decipher.setAAD(magic);
  decipher.setAuthTag(data.subarray(-tagSize));
  const output = Buffer.concat([decipher.update(data.subarray(start, -tagSize)), decipher.final()]);
  const files = JSON.parse(output.toString('utf8')) as FirmwareFiles;
  if (!files || firmwareFiles.some(file => typeof files[file] !== 'string')) throw new Error('Incomplete firmware bundle');
  return files;
}
