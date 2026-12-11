import { startLanguageService, languageTicket } from '../service.mjs';
import { LanguageClient } from '../../../src/language/client';
import { resolve } from 'node:path';
const server = await startLanguageService({
  secret: 'client-probe-only',
  desktop: true,
  toolchain: resolve('.desktop-resources/arduino'),
  clangd: resolve('.desktop-resources/language/bin/clangd'),
});
const originalFetch = globalThis.fetch;
globalThis.fetch = ((input, init) =>
  input === '/api/studio/language/session'
    ? Promise.resolve(
        Response.json({
          url: `ws://127.0.0.1:${server.port}/?ticket=${languageTicket('client-probe-only', 'client-probe')}`,
          runtimeFiles: {},
        }),
      )
    : originalFetch(input, init)) as typeof fetch;
const client = new LanguageClient();
let text =
  'struct Before { int stale; };\nBefore drone;\nvoid setup(){ drone.stale=1; }\nvoid loop(){}\n';
const model = {
  uri: { toString: () => 'file:///workspace/Main.ino' },
  getValue: () => text,
};
try {
  await client.connect({ 'Main.ino': text });
  await client.request(
    'textDocument/hover',
    client.documentParams(model as any, { lineNumber: 2, column: 9 }),
  );
  text =
    'struct After { int fresh; };\nAfter drone;\nvoid setup(){ drone.fresh=2; }\nvoid loop(){}\n';
  // No debounce or timer flush: a completion request must see the current editor buffer immediately.
  const result = await client.completion(model as any, { lineNumber: 3, column: 21 });
  const items = Array.isArray(result) ? result : (result?.items ?? []);
  if (
    !items.some((item: any) => item.label.includes('fresh')) ||
    items.some((item: any) => item.label.includes('stale'))
  )
    throw new Error('Completion used stale editor contents');
  const other = { uri: { toString: () => 'file:///workspace/Other.cpp' }, getValue: () => 'int unrelated;' };
  client.activate(other as any);
  client.activate(model as any);
  const reopened = await client.completion(model as any, { lineNumber: 3, column: 21 });
  const reopenedItems = Array.isArray(reopened) ? reopened : reopened?.items ?? [];
  if (!reopenedItems.some((item: any) => item.label.includes('fresh'))) throw new Error('Reopened tab completion used index guesses');
  console.log(
    'Live editor protocol passed: completion sees changed C++ before the debounce timer.',
  );
} finally {
  client.close();
  globalThis.fetch = originalFetch;
  server.shutdown();
}
