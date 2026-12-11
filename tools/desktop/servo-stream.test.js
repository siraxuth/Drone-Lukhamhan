import { expect, test } from 'bun:test';
import { streamServoPositions } from '../../src/studio/servo-stream';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('live servo targets are sent during a continuous drag and end at the latest position', async () => {
  const sent = [];
  const stream = streamServoPositions({ sendPosition: async (port, pulse) => { sent.push([port, pulse]); }, close: async () => {} }, () => {}, error => { throw error; }, 25);
  try {
    for (let i = 0; i < 12; i++) { stream.setTarget(4, 1300 + i * 20); await sleep(10); }
    expect(sent.length).toBeGreaterThan(1);
    await sleep(60);
    expect(sent.at(-1)).toEqual([4, 1520]);
  } finally { stream.stop(); }
});

test('slow serial replies coalesce intermediate targets with only one command in flight', async () => {
  const sent = [];
  let release;
  const first = new Promise(resolve => { release = resolve; });
  const stream = streamServoPositions({ sendPosition: async (port, pulse) => { sent.push([port, pulse]); if (sent.length === 1) await first; }, close: async () => {} }, () => {}, error => { throw error; }, 20);
  try {
    stream.setTarget(4, 1300);
    stream.setTarget(4, 1400); stream.setTarget(4, 1500); stream.setTarget(4, 1700);
    await sleep(50);
    expect(sent).toEqual([[4, 1300]]);
    release();
    await sleep(50);
    expect(sent).toEqual([[4, 1300], [4, 1700]]);
  } finally { release(); stream.stop(); }
});

test('closing a slider stream suppresses late replies and sends no further commands', async () => {
  let finish;
  const sent = [], accepted = [];
  const stream = streamServoPositions({ sendPosition: async (...position) => { sent.push(position); await new Promise(resolve => { finish = resolve; }); }, close: async () => {} }, position => accepted.push(position), error => { throw error; }, 20);
  stream.setTarget(4, 1500);
  stream.stop();
  stream.setTarget(4, 1700);
  finish();
  await sleep(50);
  expect(sent).toEqual([[4, 1500]]);
  expect(accepted).toEqual([]);
});

test('a broken connection stops the stream after the first failed command', async () => {
  let calls = 0;
  const errors = [];
  const stream = streamServoPositions({ sendPosition: async () => { calls++; throw new Error('USB disconnected'); }, close: async () => {} }, () => {}, error => errors.push(error.message), 20);
  try {
    stream.setTarget(4, 1500);
    await sleep(30);
    stream.setTarget(4, 1700);
    await sleep(40);
    expect(calls).toBe(1);
    expect(errors).toEqual(['USB disconnected']);
  } finally { stream.stop(); }
});
