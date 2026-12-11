import { expect, test } from 'bun:test';
import { compileStudioJob, StudioCompileError } from '../../../src/studio/compile';

const hex = ':0400000001020304F2\n:00000001FF\n';

test('compile sends the full C++ workspace without requiring or touching a serial port', async () => {
  const job = JSON.stringify({ sourceKind: 'cpp', source: 'void setup(){}', config: { MIN_HEIGHT_CM: 25 }, firmwareSource: { 'Custom.hpp': '#pragma once' } });
  const calls = [];
  const request = (async (path, init) => {
    calls.push([path, init]);
    return Response.json({ hex, logs: ['Sketch uses 4 bytes', 'compiler warning'] });
  });
  const artifact = await compileStudioJob(job, request);
  expect(calls).toEqual([['/api/studio/firmware', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: job }]]);
  expect(artifact.job).toBe(job);
  expect(artifact.hex).toBe(hex);
  expect(artifact.logs).toContain('compiler warning');
});

test('compiler errors retain the original diagnostics and do not produce an upload artifact', async () => {
  const request = (async () => Response.json({ error: 'คอมไพล์ไม่สำเร็จ', logs: ["Main.ino:3: error: 'missing' was not declared"] }, { status: 503 }));
  try { await compileStudioJob('{}', request); throw new Error('Expected compiler failure'); }
  catch (error) {
    expect(error).toBeInstanceOf(StudioCompileError);
    expect(error.logs).toEqual(["Main.ino:3: error: 'missing' was not declared"]);
  }
});

test('an expired login returning HTML is reported as an actionable compiler error', async () => {
  const request = (async () => new Response('<html>Sign in</html>', { status: 200 }));
  await expect(compileStudioJob('{}', request)).rejects.toThrow('เข้าสู่ระบบอีกครั้ง');
});

test('a successful HTTP response with a damaged HEX is not accepted for upload', async () => {
  const request = (async () => Response.json({ hex: ':040000000102030400\n:00000001FF' }));
  await expect(compileStudioJob('{}', request)).rejects.toThrow('Checksum');
});
