import type { FcFlashPlan, FcStatus } from './firmware-profiles';
import type { ServoPortNumber } from './servo-ports';

const flashLimit = 30_720;
const pageSize = 128;
const usbSerialVendorIds = [0x03eb, 0x0403, 0x0483, 0x067b, 0x10c4, 0x1a86, 0x2341, 0x2a03, 0x2e8a, 0x303a];
const supportedUsbSerialVendors = new Set(usbSerialVendorIds);
const webSerialFilters = usbSerialVendorIds.map(usbVendorId => ({ usbVendorId }));

export function readHex(hex: string) {
  const rows = hex.trim().split(/\r?\n/);
  const bytes = new Uint8Array(flashLimit).fill(0xff);
  let base = 0, end = 0, eof = false;
  for (const row of rows) {
    if (eof || !/^:(?:[0-9a-f]{2}){5,}$/i.test(row)) throw new Error('รูปแบบไฟล์ HEX ไม่ถูกต้อง');
    const record = (row.slice(1).match(/../g) ?? []).map(value => Number.parseInt(value, 16));
    const [size, hi, lo, kind] = record;
    if (record.length !== size + 5 || (record.reduce((sum, value) => sum + value, 0) & 255) !== 0) {
      throw new Error('Checksum ของไฟล์ HEX ไม่ถูกต้อง');
    }
    const address = (hi << 8) | lo;
    const data = record.slice(4, -1);
    if (kind === 0) {
      if (base + address + size > flashLimit) throw new Error('โค้ดบนบอร์ดเกินพื้นที่โปรแกรมของ Nano');
      bytes.set(data, base + address);
      end = Math.max(end, base + address + size);
    } else if (kind === 1 && size === 0 && !address) {
      eof = true;
    } else if ((kind === 2 || kind === 4) && size === 2 && !address) {
      base = ((data[0] << 8) | data[1]) * (kind === 2 ? 16 : 65536);
    } else {
      throw new Error('พบเรคคอร์ด HEX ที่ใช้กับ Nano ไม่ได้');
    }
  }
  if (!eof || !end) throw new Error('ไฟล์ HEX ไม่สมบูรณ์');
  return bytes.slice(0, Math.ceil(end / pageSize) * pageSize);
}

export type Port = {
  path?: string;
  open(options: { baudRate: number; parity?: 'none' | 'even' }): Promise<void>;
  close(): Promise<void>;
  setSignals(signals: { dataTerminalReady: boolean; requestToSend: boolean }): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
  getPath?(): string | undefined;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};

type NativePortInfo = { path: string; vendorId?: string; productId?: string; manufacturer?: string; friendlyName?: string };
export type DesktopUpdateState = { status: string; version?: string; percentage?: number; message?: string };
type NativeSerialBridge = {
  isDesktop: true;
  restoreStorage(): Promise<void>;
  listPorts(): Promise<NativePortInfo[]>;
  openPort(path: string, baudRate: number, parity?: 'none' | 'even'): Promise<string>;
  writePort(id: string, data: number[]): Promise<void>;
  setSignals(id: string, signals: { dataTerminalReady: boolean; requestToSend: boolean }): Promise<void>;
  closePort(id: string): Promise<void>;
  onData(id: string, listener: (data: number[]) => void): () => void;
  onError(id: string, listener: (message: string) => void): () => void;
  getUpdateState(): Promise<DesktopUpdateState>;
  fcStatus?(): Promise<FcStatus>;
  fcTools?(repair:boolean):Promise<string>;
  fcLog?(serial:string):Promise<ArrayBuffer>;
  fcImportStock?(serial:string,bytes:Uint8Array):Promise<void>;
  fcLowAlt?(action: 'check' | 'patch' | 'restore',serial:string): Promise<{ state: 'low' | 'stock' | 'partial'; persistent: boolean }>;
  fcFlash?(plan: FcFlashPlan): Promise<{ state: 'stock' | 'studio' | 'custom'; changed: boolean; backup?: string }>;
  onFcProgress?(listener: (state: { percent: number; step: string }) => void): () => void;
  checkForUpdates(): Promise<DesktopUpdateState>;
  downloadUpdate(): Promise<DesktopUpdateState>;
  installUpdate(): Promise<DesktopUpdateState>;
  onUpdateState(listener: (state: DesktopUpdateState) => void): () => void;
  openAccountLink?(code:string):Promise<void>;
  chooseProject?(): Promise<void>;
  getRecentProjects?(): Promise<string[]>;
  openRecentProject?(path: string): Promise<void>;
  getPendingProject?(): Promise<{ id: string; text: string; bytes?:Uint8Array } | null>;
  saveProjectBinary?(name:string,bytes:Uint8Array):Promise<string|null>;
  saveProjectBinaryCurrent?(bytes: Uint8Array): Promise<string | null>;
  completeProjectOpen?(id: string, accepted: boolean): Promise<void>;
  saveProject?(name: string, text: string): Promise<string | null>;
  saveEditorTheme?(name: string, text: string): Promise<void>;
  onProjectPending?(listener: () => void): () => void;
};

function isDroneUsbSerialInfo(port: NativePortInfo) {
  const vendorId = port.vendorId && /^[\da-f]+$/i.test(port.vendorId) ? Number.parseInt(port.vendorId, 16) : undefined;
  if (vendorId && supportedUsbSerialVendors.has(vendorId)) return true;
  if (/^COM[1-9]\d*$/i.test(port.path)) return true;
  return /^\/dev\/(?:ttyUSB\d+|ttyACM\d+|cu\.usb(?:serial|modem)[\w.-]*|tty\.usb(?:serial|modem)[\w.-]*)$/i.test(port.path);
}

function isBrowserDroneUsbSerial(port: Port) {
  const vendorId = port.getInfo?.().usbVendorId;
  return typeof vendorId === 'number' && supportedUsbSerialVendors.has(vendorId);
}

declare global {
  interface Window { droneStudioDesktop?: NativeSerialBridge }
}

class NativePort implements Port {
  readable: ReadableStream<Uint8Array> | null = null;
  writable: WritableStream<Uint8Array> | null = null;
  private connectionId: string | null = null;
  private stopData?: () => void;
  private stopError?: () => void;
  private controller?: ReadableStreamDefaultController<Uint8Array>;

  constructor(private readonly bridge: NativeSerialBridge, readonly path: string, private readonly info: NativePortInfo) {}

  getPath() { return this.path; }
  getInfo() {
    const parse = (value?: string) => value && /^[\da-f]+$/i.test(value) ? Number.parseInt(value, 16) : undefined;
    return { usbVendorId: parse(this.info.vendorId), usbProductId: parse(this.info.productId) };
  }

  async open({ baudRate, parity }: { baudRate: number; parity?: 'none' | 'even' }) {
    this.connectionId = await this.bridge.openPort(this.path, baudRate, parity);
    const id = this.connectionId;
    this.readable = new ReadableStream<Uint8Array>({
      start: controller => {
        this.controller = controller;
        this.stopData = this.bridge.onData(id, data => controller.enqueue(Uint8Array.from(data)));
        this.stopError = this.bridge.onError(id, message => controller.error(new Error(message)));
      },
      cancel: () => { this.stopData?.(); this.stopError?.(); },
    });
    this.writable = new WritableStream<Uint8Array>({
      write: data => this.bridge.writePort(id, Array.from(data)),
    });
  }

  async setSignals(signals: { dataTerminalReady: boolean; requestToSend: boolean }) {
    if (!this.connectionId) throw new Error('ยังไม่ได้เปิดพอร์ต');
    await this.bridge.setSignals(this.connectionId, signals);
  }

  async close() {
    this.stopData?.(); this.stopError?.();
    try { this.controller?.close(); } catch { /* The stream may already be cancelled. */ }
    this.controller = undefined;
    this.readable = null; this.writable = null;
    const id = this.connectionId; this.connectionId = null;
    if (id) await this.bridge.closePort(id);
  }
}

function nativeSerialApi(bridge: NativeSerialBridge) {
  const listeners = { connect: new Set<() => void>(), disconnect: new Set<() => void>() };
  let interval: ReturnType<typeof setInterval> | undefined;
  let snapshot: Set<string> | undefined;
  const getPorts = async () => (await bridge.listPorts()).filter(isDroneUsbSerialInfo).map(port => new NativePort(bridge, port.path, port));
  const poll = async () => {
    try {
      const current = new Set((await bridge.listPorts()).filter(isDroneUsbSerialInfo).map(port => port.path));
      if (snapshot) {
        if ([...current].some(path => !snapshot!.has(path))) listeners.connect.forEach(listener => listener());
        if ([...snapshot].some(path => !current.has(path))) listeners.disconnect.forEach(listener => listener());
      }
      snapshot = current;
    } catch { /* A temporary serial driver error must not stop Studio. */ }
  };
  const updatePolling = () => {
    if (listeners.connect.size || listeners.disconnect.size) interval ??= setInterval(() => { void poll(); }, 1800);
    else if (interval) { clearInterval(interval); interval = undefined; }
  };
  return {
    getPorts,
    async requestPort() {
      const first = (await getPorts())[0];
      if (!first) throw new DOMException('ไม่พบพอร์ต Serial ที่ต่ออยู่', 'NotFoundError');
      return first;
    },
    addEventListener(type: 'connect' | 'disconnect', listener: () => void) { listeners[type].add(listener); updatePolling(); },
    removeEventListener(type: 'connect' | 'disconnect', listener: () => void) { listeners[type].delete(listener); updatePolling(); },
  };
}

export function serialApi() {
  if (typeof window !== 'undefined' && window.droneStudioDesktop) return nativeSerialApi(window.droneStudioDesktop);
  const webSerial = (navigator as Navigator & {
    serial?: {
      requestPort(options?: { filters: Array<{ usbVendorId: number }> }): Promise<Port>;
      getPorts(): Promise<Port[]>;
      addEventListener(type: 'connect' | 'disconnect', listener: () => void): void;
      removeEventListener(type: 'connect' | 'disconnect', listener: () => void): void;
    }
  }).serial;
  if (!webSerial) return undefined;
  return {
    async getPorts() { return (await webSerial.getPorts()).filter(isBrowserDroneUsbSerial); },
    requestPort() { return webSerial.requestPort({ filters: webSerialFilters }); },
    addEventListener: webSerial.addEventListener.bind(webSerial),
    removeEventListener: webSerial.removeEventListener.bind(webSerial),
  };
}

/** Read what the sketch prints. Opening pulses DTR so the Nano restarts and setup() output shows. */
export async function openSerialMonitor(port: Port, onText: (text: string) => void, onError: (message: string) => void) {
  await port.open({ baudRate: 9600 });
  const reader = port.readable?.getReader();
  if (!reader) {
    await port.close().catch(() => {});
    throw new Error('เปิดช่องสื่อสาร USB ไม่ได้');
  }
  let closing: Promise<void> | undefined;
  // Safe to call twice: the second caller waits for the same close before using the port.
  const close = () => closing ??= (async () => {
    try { await reader.cancel(); } catch { /* Device may have disconnected. */ }
    reader.releaseLock();
    await port.close().catch(() => {});
  })();
  const decoder = new TextDecoder();
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        onText(decoder.decode(value, { stream: true }));
      }
      if (!closing) onError('สาย USB หลุด');
    } catch (error) {
      if (!closing) onError((error as Error).message);
    }
  })();
  try {
    await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    await sleep(250);
    await port.setSignals({ dataTerminalReady: true, requestToSend: true });
  } catch (error) {
    await close();
    throw error;
  }
  return { close };
}

export type ServoTuningSession = {
  sendPosition(port: ServoPortNumber, pulseWidth: number): Promise<void>;
  close(): Promise<void>;
};

export async function openServoTuning(port: Port): Promise<ServoTuningSession> {
  const missingSupport = 'ไม่พบส่วนจูนสดในโค้ดบนบอร์ด · อัปโหลดโค้ด Studio รุ่นล่าสุดก่อน แล้วลองเชื่อมต่ออีกครั้ง';
  await port.open({ baudRate: 9600 });
  const reader = port.readable?.getReader();
  const writer = port.writable?.getWriter();
  if (!reader || !writer) {
    await port.close().catch(() => {});
    throw new Error('เปิดช่องสื่อสาร USB ไม่ได้');
  }

  let closed = false;
  let receiving = false;
  let line = '';
  let readError: Error | null = null;
  const replies: string[] = [];
  const waiters: Array<{ resolve: (value: string) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }> = [];
  const resolveReply = (value: string) => {
    const waiter = waiters.shift();
    if (waiter) { clearTimeout(waiter.timer); waiter.resolve(value); }
    else replies.push(value);
  };
  const readLoop = async () => {
    try {
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const byte of value) {
          if (byte === 0x21) { receiving = true; line = '!'; continue; }
          if (!receiving) continue;
          if (byte === 0x0a || byte === 0x0d) {
            if (line.length > 1) resolveReply(line);
            receiving = false; line = '';
          } else if (line.length < 12 && byte >= 0x20 && byte <= 0x7e) line += String.fromCharCode(byte);
          else { receiving = false; line = ''; }
        }
      }
      if (!closed) readError = new Error('สาย USB หลุดระหว่างจูน');
    } catch (error) {
      if (!closed) readError = error as Error;
    } finally {
      while (waiters.length) {
        const waiter = waiters.shift()!;
        clearTimeout(waiter.timer);
        waiter.reject(readError ?? new Error('ปิดการเชื่อมต่อแล้ว'));
      }
    }
  };
  void readLoop();

  const close = async () => {
    if (closed) return;
    closed = true;
    try { await reader.cancel(); } catch { /* Device may have disconnected. */ }
    reader.releaseLock(); writer.releaseLock();
    await port.close().catch(() => {});
  };
  try {
    // Pulse DTR explicitly: desktop serial bridges do not all reset Nano on open.
    // After flashing, this also makes the bootloader-to-sketch handoff deterministic.
    await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    await sleep(250);
    await port.setSignals({ dataTerminalReady: true, requestToSend: true });
    await sleep(2200);
    if (readError) throw readError;
    const pingWaiter = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = waiters.findIndex(waiter => waiter.resolve === resolve);
        if (index >= 0) waiters.splice(index, 1);
        reject(new Error(missingSupport));
      }, 1800);
      waiters.push({ resolve, reject, timer });
    });
    const [reply] = await Promise.all([pingWaiter, writer.write(new TextEncoder().encode('!PING2\n'))]);
    if (reply !== '!READY2') throw new Error(missingSupport);
  } catch (error) {
    await close();
    throw error;
  }

  let sendQueue = Promise.resolve();
  return {
    sendPosition(outputPort, pulseWidth) {
      const command = `!S,${outputPort},${Math.round(pulseWidth)}\n`;
      const send = sendQueue.catch(() => {}).then(async () => {
        if (closed) throw new Error('ปิดการเชื่อมต่อจูนแล้ว');
        if (readError) throw readError;
        const response = new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => {
            const index = waiters.findIndex(waiter => waiter.resolve === resolve);
            if (index >= 0) waiters.splice(index, 1);
            reject(new Error('บอร์ดไม่ตอบคำสั่งปรับตำแหน่ง'));
          }, 1200);
          waiters.push({ resolve, reject, timer });
        });
        const [reply] = await Promise.all([response, writer.write(new TextEncoder().encode(command))]);
        if (reply !== '!OK') throw new Error(reply === '!ERR' ? 'บอร์ดปฏิเสธคำสั่งจูน · หยุดภารกิจก่อนแล้วลองใหม่' : `บอร์ดตอบกลับ ${reply}`);
      });
      sendQueue = send;
      return sendQueue;
    },
    close,
  };
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function flashNano(port: Port, firmware: Uint8Array, baudRate: 57600 | 115200, progress: (percent: number) => void) {
  if (!firmware.length || firmware.length > flashLimit || firmware.length % pageSize) throw new Error('ข้อมูลโค้ดบนบอร์ดไม่ถูกต้อง');
  await withNano(port, baudRate, async ({ writer, frame, readReply, exchange }) => {
    for (let offset = 0; offset < firmware.length; offset += pageSize) {
      const page = firmware.subarray(offset, offset + pageSize);
      // Send the address and page command in one serial write to avoid one IPC
      // round trip per STK500 command. Keep validating both bootloader ACKs.
      const addressFrame = frame([0x55, (offset >> 1) & 255, offset >> 9]);
      const pageFrame = frame([0x64, 0, pageSize, 0x46, ...page]);
      const commands = new Uint8Array(addressFrame.length + pageFrame.length);
      commands.set(addressFrame);
      commands.set(pageFrame, addressFrame.length);
      await writer.write(commands);
      await readReply();
      await readReply();
      progress(Math.round((offset + pageSize) / firmware.length * 65));
    }
    for (let offset = 0; offset < firmware.length; offset += pageSize) {
      await exchange([0x55, (offset >> 1) & 255, offset >> 9]);
      const actual=await exchange([0x74, 0, pageSize, 0x46],pageSize);
      if(actual.some((v,i)=>v!==firmware[offset+i]))throw Error('อ่านกลับไม่ตรงที่ไบต์ '+offset+' · ไม่เขียนซ้ำอัตโนมัติ');
      progress(65+Math.floor((offset+pageSize)/firmware.length*34));
    }
  });
  progress(100);
}

/** Try the classic Nano bootloader first, then retry a fresh reset at the newer baud rate. */
export async function flashNanoAuto(
  port: Port,
  firmware: Uint8Array,
  progress: (percent: number) => void,
  onRetry?: () => void,
) {
  const canRetry = (error: unknown) => {
    if(error instanceof NanoTransferError)return false;
    const message = error instanceof Error ? error.message : String(error);
    return message.includes('บอร์ดไม่ตอบสนอง')
      || message.includes('Bootloader ส่งข้อมูลผิดรูปแบบ')
      || message.includes('ไม่ตอบด้วยลายเซ็น ATmega328P');
  };

  try {
    await flashNano(port, firmware, 57600, progress);
  } catch (firstError) {
    if (!canRetry(firstError)) throw firstError;
    onRetry?.();
    try {
      await flashNano(port, firmware, 115200, progress);
    } catch (secondError) {
      if (!canRetry(secondError)) throw secondError;
      throw new Error('Nano ไม่ตอบที่ 57600 หรือ 115200 · ตรวจว่าเลือกพอร์ตของ Nano, ปิด Serial Monitor และกด RESET ตอนเริ่มอัปโหลด');
    }
  }
}

export async function readNanoAuto(port:Port,progress:(n:number)=>void){
  try{return await readNano(port,57600,progress)}
  catch(e){
    if(e instanceof NanoTransferError || !/บอร์ดไม่ตอบสนอง|Bootloader ส่งข้อมูลผิดรูปแบบ|ไม่ตอบด้วยลายเซ็น/.test(String(e))) throw e;
    return readNano(port,115200,progress);
  }
}

/** Read the whole application area (30 KiB) so the previous sketch can be put back later. */
export async function readNano(port: Port, baudRate: 57600 | 115200, progress: (percent: number) => void) {
  const image = new Uint8Array(flashLimit);
  await withNano(port, baudRate, async ({ exchange }) => {
    for (let offset = 0; offset < flashLimit; offset += pageSize) {
      await exchange([0x55, (offset >> 1) & 255, offset >> 9]);
      image.set(await exchange([0x74, 0, pageSize, 0x46], pageSize), offset);
      progress(Math.round((offset + pageSize) / flashLimit * 100));
    }
  });
  let end = flashLimit;
  while (end && image[end - 1] === 0xff) end--;
  if (!end) throw new Error('บอร์ดยังไม่มีโปรแกรมให้สำรอง');
  return image.slice(0, Math.ceil(end / pageSize) * pageSize);
}

type NanoSession = {
  writer: WritableStreamDefaultWriter<Uint8Array>;
  frame(command: ArrayLike<number>): Uint8Array;
  readReply(length?: number): Promise<Uint8Array>;
  exchange(command: ArrayLike<number>, length?: number): Promise<Uint8Array>;
};

type SerialHolder = () => Promise<void> | void;
const serialHolders = new Set<SerialHolder>();
let serialClaims = 0;
/** True while firmware is being read or written; automatic port probing must stay away. */
export const serialBusy = () => serialClaims > 0;
/** Register code that keeps a port open (the remote panel) so it can let go before flashing. */
export function holdSerial(release: SerialHolder) {
  serialHolders.add(release);
  return () => { serialHolders.delete(release); };
}
export async function claimSerial() {
  serialClaims++;
  try { await Promise.all([...serialHolders].map(release => release())); } catch(error) { serialClaims--; throw error; }
  return () => { serialClaims--; };
}

async function withNano(port: Port, baudRate: 57600 | 115200, action: (session: NanoSession) => Promise<void>) {
  const done = await claimSerial();
  try { await talkNano(port, baudRate, action); }
  finally { done(); }
}

class NanoTransferError extends Error {}

async function talkNano(port: Port, baudRate: 57600 | 115200, action: (session: NanoSession) => Promise<void>) {
  await port.open({ baudRate });
  const reader = port.readable?.getReader();
  const writer = port.writable?.getWriter();
  let pending: Promise<ReadableStreamReadResult<Uint8Array>> | undefined;
  let buffer: Uint8Array = new Uint8Array();
  try {
    if (!reader || !writer) throw new Error('เปิดช่องสื่อสาร USB ไม่ได้');
    const read = async (length: number, timeout: number) => {
      const end = performance.now() + timeout;
      while (buffer.length < length) {
        pending ??= reader.read();
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const result = await Promise.race([
            pending,
            new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), Math.max(0, end - performance.now())); }),
          ]);
          if (!result) throw new Error('บอร์ดไม่ตอบสนอง ตรวจพอร์ตและ Bootloader ของ Nano');
          pending = undefined;
          if (result.done) throw new Error('สาย USB หลุดระหว่างสื่อสาร');
          const joined = new Uint8Array(buffer.length + result.value.length);
          joined.set(buffer); joined.set(result.value, buffer.length);
          buffer = joined;
        } finally {
          clearTimeout(timer);
        }
      }
      const data = buffer.slice(0, length);
      buffer = buffer.slice(length);
      return data;
    };
    const frame = (command: ArrayLike<number>) => Uint8Array.from([...Array.from(command), 0x20]);
    const send = (command: ArrayLike<number>) => writer.write(frame(command));
    const readReply = async (length = 0) => {
      const reply = await read(length + 2, 1300);
      if (reply[0] !== 0x14 || reply[length + 1] !== 0x10) throw new Error('Bootloader ส่งข้อมูลผิดรูปแบบ');
      return reply.slice(1, -1);
    };
    const exchange = async (command: ArrayLike<number>, length = 0) => {
      await send(command);
      return readReply(length);
    };

    await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    await sleep(250);
    await port.setSignals({ dataTerminalReady: true, requestToSend: true });
    await sleep(55);
    // A reset can leave serial output from the previous sketch in the queue.
    let synced = false;
    for (let attempt = 0; attempt < 5 && !synced; attempt++) {
      await send([0x30]);
      try {
        let previous = 0;
        for (let index = 0; index < 128 && !synced; index++) {
          const [byte] = await read(1, 150);
          synced = previous === 0x14 && byte === 0x10;
          previous = byte;
        }
      } catch {
        // The bootloader can ignore the first sync during reset.
      }
    }
    if (!synced) throw new Error('บอร์ดไม่ตอบสนอง ตรวจพอร์ตและ Bootloader ของ Nano');
    const signature = await exchange([0x75], 3);
    if (signature.join() !== '30,149,15') throw new Error('พอร์ตนี้ไม่ตอบด้วยลายเซ็น ATmega328P');
    await exchange([0x50]);

    try {
      await action({ writer, frame, readReply, exchange });
      await exchange([0x51]);
    } catch(error) { throw new NanoTransferError(String(error)); }
  } finally {
    try { await reader?.cancel(); } catch { /* Device may have disconnected. */ }
    reader?.releaseLock();
    writer?.releaseLock();
    await port.close().catch(() => {});
  }
}
