import { verifyFirmware } from '../src/studio/firmware-integrity';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readStudioFirmwareFiles } from '../src/studio/build';
import { defaultConfig } from '../src/studio/catalog';
import {
  fcFlashPlan,
  flightSamples,
  initialExtra,
  readEditedConfig,
  readExtra,
  readProfile,
  stable,
  tuneFiles,
} from '../src/studio/firmware-profiles';
import { arduinoProjectSources } from '../src/studio/arduino-project';
import { openRemoteAddon } from '../src/studio/e01-flash';
import original from '../src/studio/e01-addon.json';
import { flashNanoAuto, type Port } from '../src/studio/serial';

test('live Nano timing survives source read, export, repeat application and manual edits', async () => {
  const files = await readStudioFirmwareFiles();
  const config = { ...defaultConfig, LOW_BRAKE_MS: 350 };
  const onlyBrake = tuneFiles(files, config, initialExtra);
  assert.deepEqual(
    Object.keys(files).filter((name) => files[name as keyof typeof files] !== onlyBrake[name]),
    ['config.hpp'],
  );
  const manualLed = {
    ...files,
    'DroneEasy.cpp': files['DroneEasy.cpp'].replace('studioLedCount = 20;', 'studioLedCount = 12;'),
  };
  assert.equal(readExtra(manualLed).count, 12);
  const extra = {
    ...initialExtra,
    port4Enabled: 1,
    port4Reverse: 1,
    speed: 1,
    settle: 500,
    brightness: 33,
    debug: 1,
    debugKey: 1,
    debugMission: 1,
    smartYaw: 0,
    scaleFWD: 110,
    brake: 1,
    port4AngleMax: 150,
    calibrate: 1,
    liftWait: 3500,
    liftHeight: 80,
    key1: 2,
    key2: 1,
  };
  const updated = tuneFiles(files, config, extra);
  assert.equal(readEditedConfig(updated, defaultConfig).LOW_BRAKE_MS, 350);
  assert.deepEqual(readExtra(updated), extra);
  assert.match(updated['Servo.ino'], /case PORT4:.*2550,1520/);
  assert.match(updated['Servo.ino'], /constrain\(angle,0,150\)/);
  assert.match(updated['protocol.cpp'], /MS_PER_CM_FWD_FAST \* 110/);
  assert.match(updated['protocol.cpp'], /Serial.println\(m_remoteKey\)/);
  assert.match(updated['protocol.hpp'], /move_forward_cm.*speed = 1/);
  assert.match(updated['DroneEasy.cpp'], /settle\(500\)/);
  assert.deepEqual(tuneFiles(updated, config, extra), updated);
  assert.match(arduinoProjectSources('void setup(){}', updated, config)['config.hpp'], /LOW_BRAKE_MS = 350;/);
  const manual = {
    ...updated,
    'config.hpp': updated['config.hpp'].replace('LOW_BRAKE_MS = 350', 'LOW_BRAKE_MS = 375'),
  };
  assert.equal(readEditedConfig(manual, config).LOW_BRAKE_MS, 375);
  assert.equal(tuneFiles(updated, defaultConfig, initialExtra)['DroneEasy.cpp'], files['DroneEasy.cpp']);
  assert.throws(
    () =>
      tuneFiles(
        {
          ...files,
          'config.hpp': files['config.hpp'].replace('LOW_BRAKE_MS = 500', 'LOW_BRAKE_MS = myDelay()'),
        },
        config,
        extra,
      ),
    /LOW_BRAKE_MS/,
  );
  assert.throws(
    () =>
      tuneFiles(
        { ...files, 'DroneEasy.cpp': files['DroneEasy.cpp'].replace('settle(400)', 'settle(401)') },
        config,
        extra,
      ),
    /DroneEasy/,
  );
});

test('profile import validates all settings and preserves firmware defaults', () => {
  const raw = {
    version: 1,
    mode: 'custom',
    fc: stable,
    nano: defaultConfig,
    extra: initialExtra,
    remote: 'keep',
  };
  assert.deepEqual(readProfile(JSON.parse(JSON.stringify(raw))), raw);
  assert.throws(() => readProfile({ ...raw, extra: { ...initialExtra, key1: 2 } }));
  assert.throws(() => readProfile({ ...raw, extra: { ...initialExtra, speed: null } }));
  assert.throws(() => readProfile({ ...raw, nano: {} }));
  assert.throws(() => readProfile({ ...raw, fc: { ...stable, stableMs: 1 } }));
  assert.throws(() => readProfile({ ...raw, extra: { ...initialExtra, port1Center: 300 } }));
  assert.throws(() => readProfile({ ...raw, nano: { ...defaultConfig, MIN_HEIGHT_CM: 256 } }));
  assert.throws(() => readProfile({ ...raw, extra: { ...initialExtra, speed: '1;' } }));
});
test('offline encrypted E01 payload matches the release input', async () =>
  assert.deepEqual(await openRemoteAddon(), original));
test('RCI logs accept complete records and reject partial and nonfinite samples', () => {
  const bytes = new Uint8Array(59);
  bytes.set([171, 205, 3]);
  const view = new DataView(bytes.buffer);
  view.setFloat32(3, 10, true);
  view.setFloat32(43, 0.5, true);
  assert.equal(flightSamples(bytes)[0][10], 0.5);
  assert.deepEqual(flightSamples(bytes.slice(0, 58)), []);
  view.setFloat32(43, NaN, true);
  assert.deepEqual(flightSamples(bytes), []);
});
function nano(bad: 'verify' | 'disconnect' | 'old') {
  let opens = 0,
    writes = 0;
  const port: Port = {
    readable: null,
    writable: null,
    setSignals: async () => {},
    close: async () => {},
    open: async ({ baudRate }) => {
      opens++;
      let reader!: ReadableStreamDefaultController<Uint8Array>;
      port.readable = new ReadableStream({
        start(c) {
          reader = c;
        },
      });
      port.writable = new WritableStream({
        write(cmd) {
          const ack = (...data: number[]) => reader.enqueue(Uint8Array.of(20, ...data, 16));
          if (cmd[0] === 0x75) {
            ack(30, 149, bad === 'old' && baudRate === 57600 ? 0 : 15);
            return;
          }
          if (cmd[0] === 0x55 && cmd.length > 4) {
            writes++;
            if (bad === 'disconnect') {
              reader.close();
              return;
            }
            ack();
          }
          if (cmd[0] === 0x74) {
            ack(...Array(128).fill(bad === 'verify' ? 7 : 1));
            return;
          }
          ack();
        },
      });
    },
  };
  return { port, stats: () => [opens, writes] };
}
test('Nano retries only during discovery and verifies the written image', async () => {
  const payload = new Uint8Array(128).fill(1);
  for (const issue of ['verify', 'disconnect', 'old'] as const) {
    const board = nano(issue);
    const run = flashNanoAuto(board.port, payload, () => {});
    if (issue === 'old') await run;
    else await assert.rejects(run);
    assert.deepEqual(board.stats(), [issue === 'old' ? 2 : 1, 1]);
  }
});

test('rejects unsigned firmware before opening it', async () => {
  for (const name of ['nano', 'e01'] as const)
    await assert.rejects(verifyFirmware(name, new Uint8Array(128)), /ลายเซ็น/);
});

test('ready-made FC install and restore never inherit or replace the custom draft', () => {
  const current = { serial: 'EDU-01', hash: 'current' };
  const draft = { ...stable, takeoffXy: false, buzzer: false, stableMs: 3500 };
  const custom = fcFlashPlan(current, 'custom', draft);
  for (const action of ['install', 'restore'] as const)
    assert.deepEqual(fcFlashPlan(current, action, draft), {
      serial: 'EDU-01',
      currentHash: 'current',
      action,
    });
  assert.deepEqual(fcFlashPlan(current, 'custom', draft), custom);
  assert.notEqual(custom.profile, draft);
  assert.equal(custom.profile?.takeoffXy, false);
  assert.equal(stable.takeoffXy, true);
});
