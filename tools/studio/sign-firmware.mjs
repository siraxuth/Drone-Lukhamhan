// Run offline only when replacing reviewed payloads. The signed app pins the public
// key for this set of files. No private key is exported or installed with Studio.
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const { x, y } = publicKey.export({ format: 'jwk' });
const key = [4, ...Buffer.from(x, 'base64url'), ...Buffer.from(y, 'base64url')];
const payloads = {
  stable: readFileSync('desktop/fc/studio.enc'),
  custom: readFileSync('desktop/fc/custom.enc'),
  nano: readFileSync('firmware/studio.avr.aes'),
  e01: Buffer.from(JSON.parse(readFileSync('src/studio/e01-sealed.json', 'utf8')), 'base64'),
};
const signatures = Object.fromEntries(
  Object.entries(payloads).map(([name, bytes]) => [
    name,
    [...sign('sha256', bytes, { key: privateKey, dsaEncoding: 'ieee-p1363' })],
  ]),
);
writeFileSync('src/studio/firmware-signatures.json', JSON.stringify({ key, signatures }) + '\n');
