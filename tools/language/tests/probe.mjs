import { startLanguageService, languageTicket } from '../service.mjs';
import WebSocket from 'ws';
import { resolve } from 'node:path';
const server = await startLanguageService({
  secret: 'test-only-key',
  desktop: process.env.TEST_DESKTOP === '1',
  ...(process.env.TEST_DESKTOP === '1' ? { clangd: resolve('.desktop-resources/language/bin/clangd') } : {}),
  toolchain: resolve('.desktop-resources/arduino'),
  sandbox: process.env.TEST_SANDBOX === '1',
});
const socket = new WebSocket(
  `ws://127.0.0.1:${server.port}/?ticket=${languageTicket('test-only-key', 'test-user')}`,
);
const pending = new Map();
let id = 0;
let timer;
const request = (method, params) =>
  new Promise((resolve, reject) => {
    const key = ++id;
    const timeout = setTimeout(
      () => reject(new Error('request timed out: ' + method)),
      15000,
    );
    pending.set(key, {
      resolve: (v) => {
        clearTimeout(timeout);
        resolve(v);
      },
      reject,
    });
    socket.send(JSON.stringify({ jsonrpc: '2.0', id: key, method, params }));
  });
try {
  await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('workspace timed out')), 15000);
    socket.once('open', () =>
      socket.send(
        JSON.stringify({
          kind: 'open',
          files: {
            'Main.ino':
              '#include "Mission.hpp"\nMission mission;\nvoid setup() { mission.fly(); }\nvoid loop() {}\n',
            'Mission.hpp':
              '#pragma once\nclass Mission { public: void fly(); int height; };\n',
          },
        }),
      ),
    );
    socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString());
      if (message.kind === 'ready') {
        clearTimeout(timer);
        resolve();
      }
      if (message.kind === 'error') {
        console.error('language error:', message.message);
        clearTimeout(timer);
        reject(new Error(message.message));
        for (const p of pending.values()) p.reject(new Error(message.message));
      }
      const p = pending.get(message.id);
      if (p) {
        pending.delete(message.id);
        message.error
          ? p.reject(new Error(message.error.message))
          : p.resolve(message.result);
      }
    });
  });
  const init = await request('initialize', {
    processId: null,
    rootUri: 'file:///workspace',
    capabilities: {
      textDocument: {
        completion: { completionItem: { snippetSupport: true } },
      },
    },
  });
  socket.send(
    JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} }),
  );
  socket.send(
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: 'file:///workspace/Main.ino',
          languageId: 'cpp',
          version: 1,
          text: '#include "Mission.hpp"\nMission mission;\nvoid setup() { mission.fly(); }\nvoid loop() {}\n',
        },
      },
    }),
  );
  const definition = await request('textDocument/definition', {
    textDocument: { uri: 'file:///workspace/Main.ino' },
    position: { line: 2, character: 23 },
  });
  console.log(
    'clangd initialized:',
    !!init.capabilities,
    'definition:',
    JSON.stringify(definition),
  );
  if (!JSON.stringify(definition).includes('Mission.hpp'))
    throw new Error('Cross-file definition failed');
  const hover = await request('textDocument/hover', {
    textDocument: { uri: 'file:///workspace/Main.ino' },
    position: { line: 1, character: 9 },
  });
  if (!JSON.stringify(hover).includes('Mission'))
    throw new Error('Hover did not resolve project type');
  socket.send(JSON.stringify({ jsonrpc: '2.0', method: 'textDocument/didClose', params: { textDocument: { uri: 'file:///workspace/Main.ino' } } }));
  socket.send(
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: 'file:///workspace/Mission.hpp',
          languageId: 'cpp',
          version: 1,
          text: '#pragma once\nclass Mission { public: void fly(); int height; };\n',
        },
      },
    }),
  );
  await request('textDocument/hover', {
    textDocument: { uri: 'file:///workspace/Mission.hpp' },
    position: { line: 1, character: 29 },
  });
  await new Promise((r) => setTimeout(r, 1000));
  const rename = await request('textDocument/rename', {
    textDocument: { uri: 'file:///workspace/Mission.hpp' },
    position: { line: 1, character: 29 },
    newName: 'launch',
  });
  if (
    !JSON.stringify(rename).includes('Mission.hpp') ||
    !JSON.stringify(rename).includes('Main.ino')
  )
    throw new Error('Cross-file rename failed');
  socket.send(JSON.stringify({ jsonrpc: '2.0', method: 'textDocument/didOpen', params: { textDocument: {
    uri: 'file:///workspace/Main.ino', languageId: 'cpp', version: 2,
    text: '#include "Mission.hpp"\nMission mission;\nvoid setup() { mission.fly(); }\nvoid loop() {}\n',
  } } }));
  await request('textDocument/hover', {
    textDocument: { uri: 'file:///workspace/Main.ino' }, position: { line: 2, character: 23 },
  });
  const completion = await request('textDocument/completion', {
    textDocument: { uri: 'file:///workspace/Main.ino' },
    position: { line: 2, character: 23 },
  });
  const items = Array.isArray(completion)
    ? completion
    : (completion?.items ?? []);
  if (!items.some((item) => item.label.includes('fly')))
    throw new Error('Member completion did not contain fly');
  const header = await request('studio/readFile', {
    uri: 'file:///workspace/Mission.hpp',
  });
  if (!header.text.includes('class Mission'))
    throw new Error('Read-only project header failed');
  console.log(
    'LSP integration passed: definition, hover, member completion, cross-file rename and header reading',
  );
} finally {
  clearTimeout(timer);
  socket.close();
  server.shutdown();
}
