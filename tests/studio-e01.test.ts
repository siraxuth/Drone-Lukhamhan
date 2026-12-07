import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { decodeE01, E01_CENTERS, E01_STICK_REVERSE, e01SimKey, e01ToStick } from '../src/flight/remote-input';
import { planE01 } from '../src/studio/e01-flash';
import addon from '../src/studio/e01-addon.json';

const bytes = (hex: string) => Uint8Array.from(Buffer.from(hex, 'hex'));
// Captured from the remote with the add-on, sticks at rest.
const rest = '0e000013000600ffff760067000000040a000000a5a8079007d8079f070105';

describe('E01 remote', () => {
  test('decodes sticks and mode from a captured frame, and none from a stock frame', () => {
    const sample = decodeE01(bytes(rest))!;
    assert.equal(sample.mode, 1);
    assert.deepEqual(e01ToStick(sample.adc!, E01_CENTERS, E01_STICK_REVERSE), { yaw: 0, up: 0, right: 0, forward: 0 });
    const stock = bytes(rest).fill(0, 20, 30);
    assert.equal(decodeE01(stock)!.adc, undefined);
  });

  test('full travel reaches the limits with up and right positive', () => {
    assert.deepEqual(e01ToStick([3100, 3190, 2970, 3138, 4095, 4095], E01_CENTERS, E01_STICK_REVERSE), { right: 1, forward: 1, yaw: 0.98, up: 1 });
    assert.equal(e01ToStick([1925, 2040, 1980, 888, 4095, 4095], E01_CENTERS, E01_STICK_REVERSE).up, -1);
  });

  test('maps the calibrate (10) and takeoff (14) buttons in manual mode only', () => {
    assert.deepEqual([10, 14, 2, 8, 1].map(code => e01SimKey(code, 1)), [2, 8, 0, 0, 0]);
    assert.deepEqual([10, 2, 8, 14].map(code => e01SimKey(code, 2)), [10, 2, 8, 0]);
  });

  test('writes only a recognised remote and restores its code exactly', async () => {
    const image = new Uint8Array(65536).fill(0xff);
    image.forEach((_, i) => { if (i < 15 * 1024) image[i] = i * 7; });
    addon.sites.forEach(site => image.set(bytes(site.stock), site.offset));
    const patch = { ...addon, codeSha256: createHash('sha256').update(image.subarray(0, 15 * 1024)).digest('hex') };
    const installed = await planE01(image, 'install', patch);
    assert.equal(installed.state, 'stock');
    const changed = new Set([...installed.target.keys()].filter(i => installed.target[i] !== image[i]).map(i => i >> 10));
    assert.deepEqual([...changed], [8, 9, 16]);
    assert.equal((await planE01(installed.target, 'install', patch)).state, 'studio');
    assert.deepEqual((await planE01(installed.target, 'restore', patch)).target, image);
    const other = image.slice(); other[100] ^= 1;
    await assert.rejects(planE01(other, 'install', patch));
    const unknownData = image.slice(); unknownData[16 * 1024] = 0;
    await assert.rejects(planE01(unknownData, 'install', patch));
  });
});
