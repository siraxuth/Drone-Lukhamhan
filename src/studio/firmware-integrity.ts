import release from './firmware-signatures.json';

export async function verifyFirmware(name: 'nano' | 'e01', data: Uint8Array) {
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
  const key = await crypto.subtle.importKey('raw', Uint8Array.from(release.key), algorithm, false, [
    'verify',
  ]);
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    Uint8Array.from(release.signatures[name]),
    Uint8Array.from(data),
  );
  if (!valid) throw new Error('ลายเซ็นเฟิร์มแวร์ไม่ตรงกับรุ่นที่ติดตั้ง · ' + name);
}
