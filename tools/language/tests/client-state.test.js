import { expect, test } from 'bun:test';
import { WebSocketServer } from 'ws';
import { once } from 'node:events';
import { LanguageClient } from '../../../src/language/client';

test('only the active tab stays open in clangd and unchanged project snapshots send nothing', async () => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  const address = server.address();
  if (typeof address === 'string' || !address) throw new Error('Missing test port');
  const messages = [];
  server.on('connection', socket => socket.on('message', raw => {
    const message = JSON.parse(raw.toString());
    messages.push(message);
    if (message.kind === 'open') socket.send(JSON.stringify({ kind: 'ready' }));
    if (message.method === 'initialize') socket.send(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { capabilities: {} } }));
  }));
  const priorFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(Response.json({ url: `ws://127.0.0.1:${address.port}`, runtimeFiles: {} }));
  const client = new LanguageClient();
  const ready = [];
  client.onReady = value => ready.push(value);
  const files = { 'Main.ino': 'void setup(){}', 'Mission.cpp': 'void fly(){}' };
  const model = name => ({ uri: { toString: () => `file:///workspace/${name}` }, getValue: () => files[name] });
  const flush = () => new Promise(resolve => setTimeout(resolve, 10));
  try {
    await client.connect(files);
    client.activate(model('Main.ino'));
    client.activate(model('Mission.cpp'));
    client.activate(model('Mission.cpp'));
    client.updateFiles({ ...files });
    await flush();
    expect(ready).toEqual([true]);
    expect(messages.filter(m => m.method === 'textDocument/didOpen')).toHaveLength(2);
    expect(messages.filter(m => m.method === 'textDocument/didClose').map(m => m.params.textDocument.uri)).toEqual(['file:///workspace/Main.ino']);
    expect(messages.filter(m => m.kind === 'files')).toHaveLength(0);
    client.updateFiles({ ...files, 'Mission.cpp': 'void fly(){delay(100);}' });
    await flush();
    expect(messages.filter(m => m.kind === 'files')).toHaveLength(1);
    client.close();
    expect(ready.at(-1)).toBe(false);
  } finally {
    client.close();
    globalThis.fetch = priorFetch;
    for (const socket of server.clients) socket.terminate();
    server.close();
  }
});
