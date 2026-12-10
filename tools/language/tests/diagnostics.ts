// เปิดทุกไฟล์ runtime ใน clangd แบบเดียวกับแอป แล้วรายงานปัญหาที่ผู้ใช้จะเห็น (ต้องว่างเปล่า)
import { resolve, join } from 'node:path';
import WebSocket from 'ws';
import { readStudioFirmwareFiles } from '@/studio/build';
import { startLanguageService, languageTicket } from '../service.mjs';

const resources = process.env.DRONE_STUDIO_RESOURCES || resolve('.desktop-resources');
// Main.ino แบบที่ Studio สร้าง; BROKEN=1 ใส่ข้อผิดพลาดหนึ่งจุดเพื่อยืนยันว่ายังรายงานอยู่
const main = '#include "DroneEasy.hpp"\nvoid fly() {\n  drone.takeOff();\n  drone.setHeight(80);\n  drone.autoLand();\n}\nvoid setup() {\n  drone.beginDefault();\n  drone.onKey1(fly);\n}\nvoid loop() {\n  drone.poll();\n}\n';
const files: Record<string, string> = { ...(await readStudioFirmwareFiles()), 'Main.ino': process.env.BROKEN ? main.replace('drone.takeOff', 'drone.takeOf') : main };
const server = await startLanguageService({ secret: 'k', toolchain: join(resources, 'arduino'), clangd: join(resources, 'language/bin/clangd') });
const socket = new WebSocket(`ws://127.0.0.1:${server.port}/?ticket=${languageTicket('k', 'u')}`);
const seen = new Map<string, { range: { start: { line: number } }; message: string; severity: number }[]>();
const send = (value: unknown) => socket.send(JSON.stringify(value));
socket.on('open', () => send({ kind: 'open', files }));
socket.on('message', (raw) => {
  const msg = JSON.parse(raw.toString());
  if (msg.kind === 'ready') {
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { processId: null, rootUri: 'file:///workspace', capabilities: {} } });
  } else if (msg.id === 1) {
    send({ jsonrpc: '2.0', method: 'initialized', params: {} });
    for (const [name, text] of Object.entries(files))
      send({ jsonrpc: '2.0', method: 'textDocument/didOpen', params: { textDocument: { uri: `file:///workspace/${name}`, languageId: 'cpp', version: 1, text } } });
  } else if (msg.method === 'textDocument/publishDiagnostics') seen.set(msg.params.uri.replace('file:///workspace/', ''), msg.params.diagnostics);
});
const started = Date.now();
while (seen.size < Object.keys(files).length && Date.now() - started < 60_000) await new Promise((r) => setTimeout(r, 200));
let problems = 0;
for (const name of Object.keys(files)) {
  const list = seen.get(name);
  if (!list) { console.log('no answer', name); problems++; continue; }
  for (const d of list) { problems++; console.log(`${name}:${d.range.start.line + 1} [${d.severity}] ${d.message.slice(0, 200)}`); }
}
console.log(`${Object.keys(files).length} files, ${problems} problems`);
socket.close(); server.shutdown();
process.exit(problems ? 1 : 0);
