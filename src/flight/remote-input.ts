import { serialApi, serialBusy } from '@/studio/serial';
import type { ManualStick } from './environment';

const CP210X = { usbVendorId: 0x10c4, usbProductId: 0xea60 };
const E01_CH340 = { usbVendorId: 0x1a86, usbProductId: 0x7523 };
const REQUESTS = [
  Uint8Array.of(0xfd, 0xfd, 0x01, 0xe9), // identify
  Uint8Array.of(0xfd, 0xfd, 0x01, 0x0d), // version
  Uint8Array.of(0xfd, 0xfd, 0x01, 0x0e), // C05 ADC telemetry
];
const ADC_REQUEST = REQUESTS[2];
const ADC_CHANNELS = 6;
const ADC_MAX = 4095;
const ADC_REF_MIN = 3000;

type SerialPortLike = {
  connected?: boolean;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
  open(options: { baudRate: number; dataBits: 8; stopBits: 1; parity: 'none' }): Promise<void>;
  close(): Promise<void>;
};

type C05Serial = EventTarget & {
  requestPort(options: { filters: typeof CP210X[] }): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
};

type C05Navigator = Navigator & {
  serial?: C05Serial;
};

export type C05StickSample = {
  /** ADC order: right X, right Y, left X, left Y, references. */
  adc: [number, number, number, number, number, number];
  /** Firmware event byte observed in the 0E payload; 0 means no button event. */
  buttonCode: number;
};

export type StickReverse = Record<keyof ManualStick, boolean>;

export type C05RemoteTransport = {
  read(): Promise<Uint8Array | undefined>;
  close(): Promise<void>;
};

/** Parse E01-RC frames: DC BA LEN PAYLOAD. */
export function e01FrameReader() {
  let pending = new Uint8Array();
  return (chunk: Uint8Array): Uint8Array[] => {
    const bytes = new Uint8Array(pending.length + chunk.length);
    bytes.set(pending);
    bytes.set(chunk, pending.length);
    const frames: Uint8Array[] = [];
    let offset = 0;
    while (offset + 2 < bytes.length) {
      if (bytes[offset] !== 0xdc || bytes[offset + 1] !== 0xba) { offset++; continue; }
      const length = bytes[offset + 2];
      if (length > 80) { offset++; continue; }
      const end = offset + 3 + length;
      if (end > bytes.length) break;
      frames.push(bytes.slice(offset + 3, end));
      offset = end;
    }
    pending = bytes.slice(offset);
    if (pending.length > 128) pending = pending.slice(-2);
    return frames;
  };
}

export type E01Sample = {
  /** Drone estimate relayed by the remote: cm and degrees. */
  x: number; y: number; z: number; roll: number; pitch: number; yaw: number;
  buttonCode: number;
  /** Present only with the Drone Studio remote firmware. ADC order matches c05ToStick: right X, right Y, left X, left Y. */
  adc?: C05StickSample['adc'];
  /** 1 = manual, 2 = program. Present only with the Drone Studio remote firmware. */
  mode?: 1 | 2;
};

/** Decode one 0x0E payload (31 bytes). Bytes 20..29 are zero on stock firmware. */
export function decodeE01(payload: Uint8Array): E01Sample | null {
  if (payload.length !== 31 || payload[0] !== 0x0e) return null;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const value = (offset: number) => view.getInt16(offset, true);
  const sample: E01Sample = {
    x: value(1), y: value(3), z: value(5),
    roll: value(7) / 10, pitch: value(9) / 10, yaw: value(11) / 10,
    // 15 is the mode button, which is reported through `mode` instead.
    buttonCode: payload[14] >= 1 && payload[14] <= 14 ? payload[14] : 0,
  };
  if (payload[20] === 0xa5) {
    // Firmware channels: left Y, left X, right Y, right X (verified on the remote).
    const [leftY, leftX, rightY, rightX] = [21, 23, 25, 27].map(offset => view.getUint16(offset, true));
    if ([leftY, leftX, rightY, rightX].every(adc => adc <= ADC_MAX)) {
      sample.adc = [rightX, rightY, leftX, leftY, ADC_MAX, ADC_MAX];
      if (payload[29] === 1 || payload[29] === 2) sample.mode = payload[29];
    }
  }
  return sample;
}

/** The E01 has its own calibrate and takeoff buttons (codes read from the remote). */
export const E01_CALIBRATE = 10;
export const E01_TAKEOFF = 14;
/** Landing on the E01: hold the left stick fully down this long. The takeoff button does not land. */
export const E01_LAND_HOLD_MS = 5000;

/**
 * What the simulator should receive for an E01 button, in the K numbers it already understands.
 * Manual: calibrate acts as K2 and takeoff/land as K8; other buttons do nothing. Program: K1–K12 run code.
 */
export function e01SimKey(code: number, mode: 1 | 2 | undefined): number {
  if (mode === 1) return code === E01_CALIBRATE ? 2 : code === E01_TAKEOFF ? 8 : 0;
  return code <= 12 ? code : 0;
}

/** E01 sticks travel about 1,100 counts each way from centre; up and right read higher. */
const E01_SPAN = 1000;
export const E01_CENTERS = [1930, 2040, 1980, 1925];
export const E01_STICK_REVERSE: StickReverse = { yaw: false, up: false, right: false, forward: false };

export function e01ToStick(adc: C05StickSample['adc'], centers: number[], reverse: StickReverse): ManualStick {
  const convert = (index: number, inverted: boolean) => {
    const normalized = Math.max(-1, Math.min(1, (adc[index] - (centers[index] ?? 2048)) / E01_SPAN));
    const magnitude = Math.max(0, (Math.abs(normalized) - 0.07) / 0.93);
    const shaped = magnitude * (0.7 + 0.3 * magnitude ** 2);
    return Math.round(Math.sign(normalized) * shaped * (inverted ? -1 : 1) * 100) / 100 || 0;
  };
  return { yaw: convert(2, reverse.yaw), up: convert(3, reverse.up), right: convert(0, reverse.right), forward: convert(1, reverse.forward) };
}

/** The desktop app has no Web Serial port chooser, so it must go through the native bridge like the rest of Studio. */
const isDesktop = () => typeof window !== 'undefined' && !!window.droneStudioDesktop;
function remoteSerial(): C05Serial | undefined {
  return (isDesktop() ? serialApi() : (navigator as C05Navigator).serial) as C05Serial | undefined;
}

/** Connect to the E01-RC-V2.0 USB telemetry protocol. Sticks arrive only with the Drone Studio remote firmware. */
const portKey = (port: SerialPortLike) => (port as SerialPortLike & { path?: string }).path ?? port;
/** Ports that did not answer as E01. Opening a Nano resets it, so each is probed once until it is unplugged. */
const notE01 = new Set<unknown>();

/** Look for an E01 on ports that are already available, without asking the user. Returns null when there is none. */
export async function findE01Telemetry(): Promise<C05RemoteTransport | null> {
  const serial = remoteSerial();
  if (!serial || serialBusy()) return null;
  const candidates = (await serial.getPorts()).filter(port => port.getInfo?.().usbVendorId === E01_CH340.usbVendorId && port.connected !== false);
  const present = new Set(candidates.map(portKey));
  for (const key of notE01) if (!present.has(key as string)) notE01.delete(key);
  const last = localStorage.getItem('drone-studio:e01-port');
  candidates.sort((a, b) => Number(portKey(b) === last) - Number(portKey(a) === last));
  for (const port of candidates) {
    if (notE01.has(portKey(port)) || serialBusy()) continue;
    try {
      const link = await talkE01(port);
      const key = portKey(port);
      if (typeof key === 'string') localStorage.setItem('drone-studio:e01-port', key);
      return link;
    }
    catch { notE01.add(portKey(port)); }
  }
  return null;
}

export async function openE01Telemetry(): Promise<C05RemoteTransport> {
  // A click is an explicit request to look again.
  notE01.clear();
  const serial = remoteSerial();
  if (!serial) throw new Error('เบราว์เซอร์นี้อ่านพอร์ต Serial ไม่ได้ · เปิดด้วย Chrome หรือ Edge');
  if (!isDesktop()) return talkE01(await serial.requestPort({ filters: [E01_CH340] }));
  // Desktop: the remote and the Nano share one USB chip, so ask each CH340 port which one answers as E01.
  const candidates = (await serial.getPorts()).filter(port => port.getInfo?.().usbVendorId === E01_CH340.usbVendorId);
  // Try the port that answered last time first, so the Nano is not reset on every connect.
  const path = (port: SerialPortLike) => (port as SerialPortLike & { path?: string }).path ?? '';
  const last = localStorage.getItem('drone-studio:e01-port');
  candidates.sort((a, b) => Number(path(b) === last) - Number(path(a) === last));
  let failure: unknown = new Error('ไม่พบรีโมต E01 · เสียบสาย USB ที่ส่งข้อมูลได้ แล้วเปิดสวิตช์รีโมต');
  for (const port of candidates) {
    try {
      const link = await talkE01(port);
      localStorage.setItem('drone-studio:e01-port', path(port));
      return link;
    }
    catch (error) { failure = error; }
  }
  throw failure;
}

async function talkE01(port: SerialPortLike): Promise<C05RemoteTransport> {
  await port.open({ baudRate: 115200, dataBits: 8, stopBits: 1, parity: 'none' });
  if (!port.readable || !port.writable) {
    await port.close().catch(() => {});
    throw new Error('พอร์ตนี้อ่านหรือเขียนข้อมูล Serial ไม่ได้');
  }

  const reader = port.readable.getReader();
  const writer = port.writable.getWriter();
  let pollTimer: number | undefined;
  let writeQueue = Promise.resolve();
  try {
    await writer.write(Uint8Array.of(0xab, 0xcd, 0x01, 0x0d));
    const readVersion = e01FrameReader();
    let versionSeen = false;
    let timeout: number | undefined;
    try {
      await Promise.race([
        (async () => {
          while (!versionSeen) {
            const result = await reader.read();
            if (result.done) throw new Error('พอร์ต E01 ถูกตัดการเชื่อมต่อ');
            for (const payload of readVersion(result.value)) {
              const acknowledged = payload.length === 2 && payload[0] === 0xe9 && payload[1] === 0x03;
              const versionReply = payload.length === 4 && payload[0] === 0x0d;
              if (acknowledged || versionReply) { versionSeen = true; break; }
            }
          }
        })(),
        new Promise<never>((_, reject) => { timeout = window.setTimeout(() => reject(new Error('ไม่พบคำตอบ E01 · ตรวจว่าเลือกพอร์ตของรีโมต ไม่ใช่ Arduino Nano')), 1800); }),
      ]);
    } finally { if (timeout !== undefined) window.clearTimeout(timeout); }

    await writer.write(Uint8Array.of(0xab, 0xcd, 0x01, 0x0e));
    pollTimer = window.setInterval(() => {
      writeQueue = writeQueue.then(() => writer.write(Uint8Array.of(0x00))).then(() => undefined);
      void writeQueue.catch(() => {});
    }, 50);
    return {
      read: async () => {
        const result = await reader.read();
        return result.done ? undefined : result.value;
      },
      close: async () => {
        if (pollTimer !== undefined) window.clearInterval(pollTimer);
        await writeQueue.catch(() => {});
        try { await reader.cancel(); } catch { /* unplugged */ }
        try { reader.releaseLock(); } catch { /* already released */ }
        try { writer.releaseLock(); } catch { /* already released */ }
        try { await port.close(); } catch { /* already closed */ }
      },
    };
  } catch (error) {
    if (pollTimer !== undefined) window.clearInterval(pollTimer);
    try { await reader.cancel(); } catch { /* opening failed */ }
    try { reader.releaseLock(); } catch { /* not acquired */ }
    try { writer.releaseLock(); } catch { /* not acquired */ }
    try { await port.close(); } catch { /* opening failed */ }
    throw error;
  }
}

/** Legacy normalized-axis helper kept for existing flight-math consumers. */
export function axisValue(raw: number, center: number, inverted: boolean): number {
  const offset = raw - center;
  const span = Math.max(0.25, offset < 0 ? 1 + center : 1 - center);
  const amount = Math.max(0, (Math.min(1, Math.abs(offset) / span) - 0.07) / 0.93);
  const value = amount * (0.7 + 0.3 * amount ** 2);
  return Math.round(Math.sign(offset) * value * (inverted ? -1 : 1) * 100) / 100 || 0;
}

/** Legacy status-frame counter; the C05 page uses c05FrameReader instead. */
export function liteBeeStatusReader() {
  let pending = new Uint8Array();
  return (chunk: Uint8Array) => {
    const bytes = new Uint8Array(pending.length + chunk.length);
    bytes.set(pending);
    bytes.set(chunk, pending.length);
    let offset = 0;
    let replies = 0;
    let version: number | undefined;
    while (offset < bytes.length) {
      if (bytes[offset] !== 0xdc) { offset++; continue; }
      if (offset + 1 >= bytes.length) break;
      if (bytes[offset + 1] !== 0xba) { offset++; continue; }
      if (offset + 2 >= bytes.length) break;
      const length = bytes[offset + 2];
      if (length === 0) { offset += 3; continue; }
      const end = offset + 3 + length;
      if (end > bytes.length) break;
      const command = bytes[offset + 3];
      if (command === 0xe9 && length === 2 || command === 0x0d && length >= 3 || command === 0x0e && length >= 20) replies++;
      if (command === 0x0d && length >= 3) version = bytes[offset + 5];
      offset = end;
    }
    pending = bytes.slice(offset);
    return { replies, version };
  };
}

/** Parse FC FC LEN PAYLOAD replies and retain partial frames between USB reads. */
export function c05FrameReader() {
  let pending = new Uint8Array();

  return (chunk: Uint8Array): C05StickSample[] => {
    const bytes = new Uint8Array(pending.length + chunk.length);
    bytes.set(pending);
    bytes.set(chunk, pending.length);

    const samples: C05StickSample[] = [];
    let offset = 0;
    while (offset + 2 < bytes.length) {
      if (bytes[offset] !== 0xfc || bytes[offset + 1] !== 0xfc) {
        offset++;
        continue;
      }

      const length = bytes[offset + 2];
      if (length > 80) {
        offset++;
        continue;
      }
      const end = offset + 3 + length;
      if (end > bytes.length) break;

      const payload = bytes.slice(offset + 3, end);
      offset = end;
      if (payload.length !== 31 || payload[0] !== 0x0e) continue;

      const view = new DataView(payload.buffer, payload.byteOffset + 1, ADC_CHANNELS * 2);
      const adc = Array.from({ length: ADC_CHANNELS }, (_, index) => view.getUint16(index * 2, true)) as C05StickSample['adc'];
      // The experimental C05 patch puts the six ADC samples into 0E. The last
      // two reference channels distinguish it from stock zero-filled telemetry.
      if (adc.some(value => value > ADC_MAX) || adc[4] < ADC_REF_MIN || adc[5] < ADC_REF_MIN) continue;

      const event = payload[14];
      samples.push({ adc, buttonCode: event >= 1 && event <= 10 ? event : 0 });
    }

    pending = bytes.slice(offset);
    if (pending.length > 128) pending = pending.slice(-2);
    return samples;
  };
}

function isC05Port(port: SerialPortLike) {
  const info = port.getInfo?.();
  return info?.usbVendorId === CP210X.usbVendorId && info.usbProductId === CP210X.usbProductId;
}

let preferredPort: SerialPortLike | undefined;

/** Listen only for the supported CP210x bridge; the browser still needs one-time permission. */
export function watchC05Remote(onConnect: () => void) {
  const serial = remoteSerial();
  if (!serial) return () => {};
  const handleConnect = (event?: Event) => {
    // The desktop bridge reports plug events without saying which port; the retry then looks for the C05.
    if (!event) { onConnect(); return; }
    const port = (event as Event & { port?: SerialPortLike }).port ?? event.target as SerialPortLike | null;
    if (port && isC05Port(port)) { preferredPort = port; onConnect(); }
  };
  serial.addEventListener('connect', handleConnect);
  return () => serial.removeEventListener('connect', handleConnect);
}

/** Open a previously allowed C05 automatically, or ask once when the user clicks Connect. */
export async function openC05Remote(authorizedOnly = false): Promise<C05RemoteTransport | null> {
  const serial = remoteSerial();
  if (!serial) throw new Error('เบราว์เซอร์นี้อ่านรีโมทผ่าน USB ไม่ได้ · เปิดหน้านี้ด้วย Chrome หรือ Edge');

  const candidates = (await serial.getPorts()).filter(p => isC05Port(p) && p.connected !== false);
  if (!candidates.length) {
    if (authorizedOnly) return null;
    if (isDesktop()) throw new Error('ไม่พบ LiteBee C05 · ถ้าใช้ RCSA E01 ให้กดปุ่ม “RCSA E01 · CH340”');
    candidates.push(await serial.requestPort({ filters: [CP210X] }));
  }
  candidates.sort((a,b) => Number(b === preferredPort) - Number(a === preferredPort));
  let port: SerialPortLike | undefined;
  for (const candidate of candidates) {
    try {
      await candidate.open({ baudRate: 115200, dataBits: 8, stopBits: 1, parity: 'none' });
      port = candidate;
      preferredPort = candidate;
      break;
    } catch {
      // Another tab may own this port. Try any other granted CP210x ports.
    }
  }
  if (!port) throw new Error('พบรีโมทที่อนุญาตแล้ว แต่เปิดพอร์ตไม่ได้ · ปิดแท็บหรือโปรแกรมที่ใช้รีโมท แล้วรอสักครู่');
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let writer: WritableStreamDefaultWriter<Uint8Array> | undefined;
  let pollTimer: number | undefined;
  let writeQueue = Promise.resolve();

  try {
    if (!port.readable || !port.writable) throw new Error('พอร์ต USB ของรีโมทเปิดอ่านไม่ได้');
    reader = port.readable.getReader();
    writer = port.writable.getWriter();

    for (const request of REQUESTS) await writer.write(request);
    pollTimer = window.setInterval(() => {
      writeQueue = writeQueue.then(() => writer?.write(ADC_REQUEST)).then(() => undefined);
      void writeQueue.catch(() => {});
    }, 50);

    return {
      read: async () => {
        const result = await reader!.read();
        return result.done ? undefined : result.value;
      },
      close: async () => {
        if (pollTimer !== undefined) window.clearInterval(pollTimer);
        await writeQueue.catch(() => {});
        try { await reader?.cancel(); } catch { /* unplugged */ }
        try { reader?.releaseLock(); } catch { /* already released */ }
        try { writer?.releaseLock(); } catch { /* already released */ }
        try { await port.close(); } catch { /* already closed */ }
      },
    };
  } catch (error) {
    try { await reader?.cancel(); } catch { /* opening failed */ }
    try { reader?.releaseLock(); } catch { /* not acquired */ }
    try { writer?.releaseLock(); } catch { /* not acquired */ }
    try { await port.close(); } catch { /* opening failed */ }
    throw error;
  }
}

/** Convert the C05 ADC order to a Mode 2 flight-control stick with deadzone. */
export function c05ToStick(adc: C05StickSample['adc'], centers: number[], reverse: StickReverse): ManualStick {
  const convert = (index: number, inverted: boolean) => {
    const center = centers[index] ?? 2048;
    const delta = adc[index] - center;
    const span = Math.max(1, delta < 0 ? center : ADC_MAX - center);
    const normalized = Math.max(-1, Math.min(1, delta / span));
    const magnitude = Math.max(0, (Math.abs(normalized) - 0.04) / 0.96);
    const shaped = magnitude * (0.7 + 0.3 * magnitude ** 2);
    return Math.round(Math.sign(normalized) * shaped * (inverted ? -1 : 1) * 100) / 100 || 0;
  };

  return {
    yaw: convert(2, reverse.yaw),       // left stick X
    up: convert(3, reverse.up),         // left stick Y
    right: convert(0, reverse.right),   // right stick X
    forward: convert(1, reverse.forward), // right stick Y
  };
}

export const DEFAULT_STICK_REVERSE: StickReverse = {
  yaw: false,
  up: true,
  right: false,
  forward: false,
};
