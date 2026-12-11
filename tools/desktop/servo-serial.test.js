import { expect, test } from 'bun:test';
import { openServoTuning } from '../../src/studio/serial';

function board(handshake) {
  let incoming;
  const commands = [];
  let closed = false;
  return {
    commands,
    get closed() { return closed; },
    port: {
      open: async () => {}, setSignals: async () => {}, close: async () => { closed = true; },
      readable: new ReadableStream({ start(controller) { incoming = controller; } }),
      writable: new WritableStream({ write(bytes) {
        const command = new TextDecoder().decode(bytes);
        commands.push(command);
        const reply = command === '!PING2\n' ? handshake : '!OK';
        incoming.enqueue(new TextEncoder().encode(`RC waiting\r\n${reply.slice(0, 3)}`));
        incoming.enqueue(new TextEncoder().encode(`${reply.slice(3)}\r\n`));
      } }),
    },
  };
}

test('live tuning checks the PWM-capable protocol before sending a PORT4 target', async () => {
  const nano = board('!READY2');
  const session = await openServoTuning(nano.port);
  try {
    await session.sendPosition(4, 1700);
    expect(nano.commands).toEqual(['!PING2\n', '!S,4,1700\n']);
  } finally { await session.close(); }
  expect(nano.closed).toBe(true);
});

test.each(['!READY', '!ERR'])('legacy reply %s triggers the existing automatic code-upgrade path', async reply => {
  const nano = board(reply);
  await expect(openServoTuning(nano.port)).rejects.toThrow('ไม่พบส่วนจูนสดในโค้ดบนบอร์ด');
  expect(nano.commands).toEqual(['!PING2\n']);
  expect(nano.closed).toBe(true);
});
