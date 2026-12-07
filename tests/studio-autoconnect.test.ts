import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findE01Telemetry } from '../src/flight/remote-input';
import { claimSerial } from '../src/studio/serial';

test('auto connect finds the E01, probes a Nano only once and stays away during flashing', async () => {
  const opened: string[] = [];
  const listeners = new Map<string, (data: number[]) => void>();
  let plugged = ['/dev/nano'];
  const bridge = {
    isDesktop: true,
    listPorts: async () => plugged.map(path => ({ path, vendorId: '1a86', productId: '7523' })),
    openPort: async (path: string) => { opened.push(path); return path; },
    writePort: async (id: string, data: number[]) => {
      if (id === '/dev/remote' && data[3] === 0x0d) setTimeout(() => listeners.get(id)?.([0xdc, 0xba, 4, 0x0d, 1, 2, 3]), 5);
    },
    setSignals: async () => {}, closePort: async () => {},
    onData: (id: string, listener: (data: number[]) => void) => { listeners.set(id, listener); return () => {}; },
    onError: () => () => {},
  };
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    window: Object.assign(globalThis, { droneStudioDesktop: bridge }),
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } },
  });

  assert.equal(await findE01Telemetry(), null);
  assert.equal(await findE01Telemetry(), null);
  assert.deepEqual(opened, ['/dev/nano'], 'a port that is not the remote must not be reopened');

  const release = await claimSerial();
  plugged = ['/dev/nano', '/dev/remote'];
  assert.equal(await findE01Telemetry(), null);
  assert.equal(opened.length, 1);
  release();

  const link = await findE01Telemetry();
  assert.ok(link);
  await link.close();
  assert.deepEqual(opened, ['/dev/nano', '/dev/remote']);
  assert.equal(store.get('drone-studio:e01-port'), '/dev/remote');
});
