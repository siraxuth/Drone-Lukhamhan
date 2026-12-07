import { strToU8, zipSync } from 'fflate';

export type DownloadFile = { name: string; content: string };

function tar(files: DownloadFile[]) {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const writeOctal = (buffer: Uint8Array, offset: number, length: number, value: number) => {
    const text = value.toString(8).padStart(length - 1, '0') + '\0';
    buffer.set(encoder.encode(text), offset);
  };
  for (const file of files) {
    const name = file.name.replace(/^\/+|\.\.(?:\/|$)/g, '').slice(0, 100);
    const body = encoder.encode(file.content);
    const header = new Uint8Array(512);
    header.set(encoder.encode(name), 0);
    writeOctal(header, 100, 8, 0o644);
    writeOctal(header, 108, 8, 0);
    writeOctal(header, 116, 8, 0);
    writeOctal(header, 124, 12, body.length);
    writeOctal(header, 136, 12, Math.floor(Date.now() / 1000));
    header.fill(32, 148, 156);
    header[156] = 48;
    header.set(encoder.encode('ustar\0'), 257);
    header.set(encoder.encode('00'), 263);
    const checksum = header.reduce((sum, byte) => sum + byte, 0);
    header.set(encoder.encode(checksum.toString(8).padStart(6, '0') + '\0 '), 148);
    chunks.push(header, body);
    const padding = (512 - body.length % 512) % 512;
    if (padding) chunks.push(new Uint8Array(padding));
  }
  chunks.push(new Uint8Array(1024));
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
  return output;
}

function save(data: BlobPart, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadStudioBundle(files: DownloadFile[], format: 'ino' | 'zip' | 'tar.gz' | 'tar.xz') {
  if (format === 'ino') {
    const main = files.find(file => file.name === 'Main.ino');
    if (!main) throw new Error('ไม่พบไฟล์ภารกิจ Main.ino');
    save(main.content, 'Main.ino', 'text/plain;charset=utf-8');
    return;
  }
  const archiveFiles = files.map(file => ({ [file.name]: strToU8(file.content) }));
  if (format === 'zip') {
    save(zipSync(Object.assign({}, ...archiveFiles), { level: 6 }), 'drone-studio-project.zip', 'application/zip');
    return;
  }
  const raw = tar(files);
  if (format === 'tar.gz') {
    const compressed = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    save(compressed, 'drone-studio-project.tar.gz', 'application/gzip');
    return;
  }
  // Import the CJS build directly: it embeds the WASM payload, while the published ESM
  // entry references a .wasm asset that is missing from the package archive.
  // @ts-expect-error The package only declares its public ESM entry, not this embedded-WASM build.
  const { initWasm, compress } = await import('../../node_modules/lzma-wasm/dist/cjs/index.cjs') as typeof import('lzma-wasm');
  await initWasm();
  const xz = compress(raw, { format: 'xz', level: 6 });
  const xzBuffer = new ArrayBuffer(xz.byteLength);
  new Uint8Array(xzBuffer).set(xz);
  save(xzBuffer, 'drone-studio-project.tar.xz', 'application/x-xz');
}
