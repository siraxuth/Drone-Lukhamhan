export const maxSourceBytes = 5 * 1024 * 1024;
export function validProjectFilename(name: string) {
  return (
    name.length <= 180 &&
    /^[\w./-]+\.(ino|cpp|hpp|h)$/.test(name) &&
    !name.split('/').some((p) => !p || p === '.' || p === '..') &&
    ![
      'Studio.ino',
      'StudioSketchDefaults.cpp',
      'StudioAutoDeclarations.hpp',
    ].includes(name)
  );
}
export function validateProjectFiles(files: Record<string, string>) {
  if (Object.keys(files).length > 100)
    throw new Error('โปรเจกต์รองรับสูงสุด 100 ไฟล์');
  let bytes = 0;
  for (const [name, text] of Object.entries(files)) {
    if (!validProjectFilename(name) || typeof text !== 'string')
      throw new Error(`ชื่อไฟล์ไม่ถูกต้อง: ${name}`);
    bytes += new TextEncoder().encode(text).length;
  }
  if (bytes > maxSourceBytes) throw new Error('ซอร์สรวมต้องไม่เกิน 5 MB');
}
