// Offline packaging only. The client must be able to open the add-on without a server.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes, createCipheriv } from 'node:crypto';
const source = readFileSync('src/studio/e01-addon.json');
const nonce = randomBytes(12);
const cipher = createCipheriv(
  'aes-256-gcm',
  createHash('sha256').update('Studio E01 USB v1').digest(),
  nonce,
);
const data = Buffer.concat([nonce, cipher.update(source), cipher.final(), cipher.getAuthTag()]);
writeFileSync('src/studio/e01-sealed.json', JSON.stringify(data.toString('base64')) + '\n');
