import { claimSerial, type Port } from './serial';
import { verifyFirmware } from './firmware-integrity';
import type addon from './e01-addon.json';
import sealed from './e01-sealed.json';

export async function openRemoteAddon():Promise<typeof addon>{
  const bytes=Uint8Array.from(atob(sealed),c=>c.charCodeAt(0));
  await verifyFirmware('e01', bytes);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('Studio E01 USB v1'));
  const key=await crypto.subtle.importKey('raw',hash,'AES-GCM',false,['decrypt']);
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(data));
}

/**
 * Writes the Drone Studio add-on to an RCSA E01-RC-V2.0 remote (APM32F103) through its ROM bootloader.
 * Only pages 8, 9 and 16 are ever erased. The per-unit settings page 47 is never touched.
 */
const KIB = 1024;
const FLASH = 64 * KIB;
const BASE = 0x08000000;
const PAGES = [8, 9, 16];
const SETTINGS_PAGE = 47;
const CODE_END = 15 * KIB;

const hexBytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], pair => Number.parseInt(pair, 16));
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((value, index) => value === b[index]);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const xor = (bytes: ArrayLike<number>) => Array.from(bytes).reduce((sum, value) => sum ^ value, 0);

export type E01State = 'stock' | 'studio' | 'older';

/** Verify that a flash image is this remote model and build the image to write. Throws when anything is unknown. */
export async function planE01(current: Uint8Array, action: 'install' | 'restore', patch?: typeof addon) {
  patch ??= await openRemoteAddon();
  if (current.length !== FLASH) throw new Error('อ่านหน่วยความจำรีโมตได้ไม่ครบ');
  const stockCode = current.slice(0, CODE_END);
  let hooked = 0;
  for (const site of patch.sites) {
    const stock = hexBytes(site.stock);
    if (!same(current.subarray(site.offset, site.offset + stock.length), stock)) hooked++;
    stockCode.set(stock, site.offset);
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', stockCode));
  const codeSha = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
  if (codeSha !== patch.codeSha256) throw new Error('เฟิร์มแวร์รีโมตตัวนี้ไม่ตรงกับรุ่นที่รองรับ · ยังไม่ได้เขียนอะไร');

  const addonPage = current.subarray(patch.addonOffset, patch.addonOffset + KIB);
  if (!hooked && addonPage.some(value => value !== 0xff)) throw new Error('พื้นที่ว่างของรีโมตมีข้อมูลที่ไม่รู้จัก · ยังไม่ได้เขียนอะไร');
  const code = hexBytes(patch.addon);
  const installedPage = new Uint8Array(KIB).fill(0xff);
  installedPage.set(code);
  const installed = same(addonPage, installedPage)
    && patch.sites.every(site => same(current.subarray(site.offset, site.offset + site.patched.length / 2), hexBytes(site.patched)));
  const state: E01State = installed ? 'studio' : hooked ? 'older' : 'stock';

  const target = current.slice();
  target.set(stockCode);
  target.fill(0xff, patch.addonOffset, patch.addonOffset + KIB);
  if (action === 'install') {
    for (const site of patch.sites) target.set(hexBytes(site.patched), site.offset);
    target.set(code, patch.addonOffset);
  }
  return { state, target };
}

export async function flashE01(port: Port, action: 'install' | 'restore', progress: (percent: number, step: string) => void, saveBackup?: (data: Uint8Array)=>void) {
  const done = await claimSerial();
  try { return await writeE01(port, action, progress, saveBackup); }
  finally { done(); }
}

async function writeE01(port: Port, action: 'install' | 'restore', progress: (percent: number, step: string) => void, saveBackup?: (data: Uint8Array)=>void) {
  await port.open({ baudRate: 115200, parity: 'even' });
  const reader = port.readable?.getReader();
  const writer = port.writable?.getWriter();
  let pending: Promise<ReadableStreamReadResult<Uint8Array>> | undefined;
  let buffer: number[] = [];
  try {
    if (!reader || !writer) throw new Error('เปิดช่องสื่อสาร USB ไม่ได้');
    const receive = async (timeout: number) => {
      pending ??= reader.read();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([pending, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeout); })]);
      clearTimeout(timer);
      if (!result) return false;
      pending = undefined;
      if (result.done) throw new Error('สาย USB หลุดระหว่างสื่อสาร');
      buffer.push(...result.value);
      return true;
    };
    const read = async (length: number) => {
      while (buffer.length < length) {
        if (!await receive(3000)) throw new Error('รีโมตไม่ตอบ · ปิดสวิตช์รีโมต เสียบ USB ค้างไว้ และตรวจว่าเลือกพอร์ตรีโมต');
      }
      return Uint8Array.from(buffer.splice(0, length));
    };
    const discard = async () => { while (await receive(30)) { /* drop boot noise */ } buffer = []; };
    const ack = async () => {
      if ((await read(1))[0] !== 0x79) throw new Error('Bootloader ของรีโมตปฏิเสธคำสั่ง');
    };
    const sendChecked = async (bytes: number[]) => { await writer.write(Uint8Array.from([...bytes, xor(bytes)])); await ack(); };
    const command = async (code: number) => { await writer.write(Uint8Array.of(code, code ^ 0xff)); await ack(); };
    const address = (offset: number) => {
      const value = BASE + offset;
      return sendChecked([value >>> 24, value >>> 16 & 255, value >>> 8 & 255, value & 255]);
    };
    const dump = async (label: string) => {
      const image = new Uint8Array(FLASH);
      for (let offset = 0; offset < FLASH; offset += 256) {
        await command(0x11);
        await address(offset);
        await writer.write(Uint8Array.of(255, 0));
        await ack();
        image.set(await read(256), offset);
        progress(Math.round((offset + 256) / FLASH * 100), label);
      }
      return image;
    };
    const writePages = async (image: Uint8Array) => {
      await command(0x43);
      await sendChecked([PAGES.length - 1, ...PAGES]);
      await sleep(200);
      for (const page of PAGES) {
        for (let offset = page * KIB; offset < (page + 1) * KIB; offset += 256) {
          await command(0x31);
          await address(offset);
          await sendChecked([255, ...image.subarray(offset, offset + 256)]);
        }
      }
    };

    // The USB bridge drives BOOT0 and reset from these two lines.
    await port.setSignals({ dataTerminalReady: false, requestToSend: true });
    await sleep(150);
    await discard();
    await port.setSignals({ dataTerminalReady: true, requestToSend: true });
    await sleep(300);
    await discard();
    await writer.write(Uint8Array.of(0x7f));
    await ack();
    await command(0x02);
    const id = await read((await read(1))[0] + 1);
    await ack();
    if (id[0] !== 0x04 || id[1] !== 0x10) throw new Error('ชิปของอุปกรณ์นี้ไม่ใช่รีโมต E01');

    const before = await dump('อ่านและสำรองเฟิร์มแวร์เดิม');
    const { state, target } = await planE01(before, action);
    saveBackup?.(before.slice());
    const outside = (a: Uint8Array, b: Uint8Array) => Array.from({ length: FLASH / KIB }, (_, page) => page)
      .every(page => same(a.subarray(page * KIB, (page + 1) * KIB), b.subarray(page * KIB, (page + 1) * KIB)));
    if (!outside(before, target)) {
      try {
        progress(0, 'กำลังเขียน · ห้ามถอดสาย');
        await writePages(target);
        const after = await dump('อ่านกลับเพื่อตรวจ');
        if (!outside(after, target)) throw new Error('อ่านกลับแล้วไม่ตรง');
        const settings = SETTINGS_PAGE * KIB;
        if (!same(after.subarray(settings, settings + KIB), before.subarray(settings, settings + KIB))) throw new Error('หน้าค่าตั้งของรีโมตเปลี่ยน');
      } catch (error) {
        progress(0, 'กำลังคืนของเดิม');
        try {
          await writePages(before);
          if(!outside(await dump('ตรวจสำเนาที่คืน'),before))throw Error('Restore verification failed');
        }
        catch { throw new Error('เขียนไม่สำเร็จและคืนของเดิมไม่ได้ · อย่าเปิดรีโมต ให้ปิดสวิตช์ เสียบสายใหม่ แล้วกดอีกครั้ง'); }
        throw new Error(`เขียนไม่สำเร็จ คืนของเดิมแล้ว · ${(error as Error).message}`);
      }
    }

    // Leave the bootloader so the application starts again.
    for (const [dtr, rts] of [[false, true], [false, false], [true, true], [true, false], [true, true]]) {
      await port.setSignals({ dataTerminalReady: dtr, requestToSend: rts });
      await sleep(90);
    }
    return { state, backup: before };
  } finally {
    try { await reader?.cancel(); } catch { /* unplugged */ }
    reader?.releaseLock();
    writer?.releaseLock();
    await port.close().catch(() => {});
  }
}
