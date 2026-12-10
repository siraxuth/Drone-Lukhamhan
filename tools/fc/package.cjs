// Flight controller firmware over ADB: only the two known RCSA EDU rootfs images are ever written.
// Neither image ships with the app. The new one is sealed with a key made from the factory image, which
// only a drone of this model holds, and the factory image is backed up from that drone before writing.
const { execFile } = require('node:child_process');
const { createCipheriv, createDecipheriv, createHash, randomBytes } = require('node:crypto');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const LOW_ALT_PILOT_MD5S = new Set(['f346c7878b11d1c4717f1441d27b1f40', '42f574574826f2c124bf767ad163216f']);
const PILOT_MD5S = new Set(['0939df3168f03e440859714e3f9b3527', ...LOW_ALT_PILOT_MD5S]);
const IMAGES = {
  stock: '2db814386222c82a5ff9dcc07d560f26769098e2f2abc277de6ba6fdcb34ee5e',
  studio: ['91bd6ba4207339db', '1aca4e43a8959282', 'c5612617e4943951', '213d71e2088b18d4', '92220819146463db80e8b3e01162e50aafd5b3b72bd1184f79885bda25c745e5'],
};
const STAGE = '/tmp/studio-fc';
const sha256 = data => createHash('sha256').update(data).digest('hex');
const identify = (data, known = IMAGES) => Object.entries(known).find(([, prefixes]) =>
  (Array.isArray(prefixes) ? prefixes : [prefixes]).some(prefix => sha256(data).startsWith(prefix)))?.[0] ?? null;

const imageKey = stock => createHash('sha256').update('lukhamhan-fc-image-v1').update(stock).digest();
function sealImage(image, stock) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', imageKey(stock), nonce);
  return Buffer.concat([nonce, cipher.update(image), cipher.final(), cipher.getAuthTag()]);
}
function openImage(sealed, stock) {
  const decipher = createDecipheriv('aes-256-gcm', imageKey(stock), sealed.subarray(0, 12));
  decipher.setAuthTag(sealed.subarray(-16));
  return Buffer.concat([decipher.update(sealed.subarray(12, -16)), decipher.final()]);
}

function runAdb(args, timeout = 30_000) {
  return new Promise((resolve, reject) => {
    const child = execFile(process.env.ADB || 'adb', args, { timeout, maxBuffer: 1 << 20 }, (error, stdout, stderr) => {
      if (error?.code === 'ENOENT') reject(new Error('ไม่พบโปรแกรม adb ในเครื่องนี้ · ติดตั้ง Android platform-tools ก่อน'));
      else if (error) reject(new Error(`adb ${args[0]} ไม่สำเร็จ: ${(stderr || error.message).trim().slice(0, 200)}`));
      else resolve(stdout);
    });
    child.stdin?.end();
  });
}

function createFc({ adb = runAdb, images = path.join(__dirname, 'fc'), backups, known = IMAGES, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  let busy = false;

  /** The one connected drone, running the flight program this app was made for. */
  async function connect() {
    const devices = (await adb(['devices'])).split('\n').slice(1).filter(line => /\tdevice\b/.test(line)).map(line => line.split('\t')[0]);
    if (devices.length !== 1) throw new Error(devices.length ? 'พบอุปกรณ์ ADB หลายตัว · เหลือไว้เฉพาะโดรนลำเดียว' : 'ไม่พบ Flight Controller · เสียบสาย USB ของ FC และเปิดแบตโดรน');
    const serial = devices[0];
    const on = (args, timeout) => adb(['-s', serial, ...args], timeout);
    const pilotMd5 = (await on(['shell', 'md5sum /img_app/pilot/pilot'])).trim().split(/\s+/)[0];
    if (!PILOT_MD5S.has(pilotMd5)) throw new Error('โปรแกรมบินบนลำนี้เป็นคนละรุ่น · ไม่เขียนเฟิร์มแวร์');
    return { serial, on, pilotMd5 };
  }

  async function inspect() {
    const { serial, on } = await connect();
    if (!(await on(['shell', 'cat /proc/cmdline'])).includes('root=/dev/mtdblock2')) throw new Error('ลำนี้บูตจากพาร์ทิชันอื่น · ไม่เขียนเฟิร์มแวร์');
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'studio-fc-'));
    try {
      const file = path.join(dir, 'mtd2.bin');
      await on(['pull', '/dev/mtd2ro', file], 120_000);
      const data = await fsp.readFile(file);
      return { serial, on, data, state: identify(data, known) };
    } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }

  async function exclusive(task) {
    if (busy) throw new Error('กำลังทำงานกับ Flight Controller อยู่');
    busy = true;
    try { return await task(); } finally { busy = false; }
  }

  /** The factory image saved from a drone earlier, if there is one. */
  async function savedStock() {
    const data = await fsp.readFile(path.join(backups, 'stock.bin')).catch(() => null);
    return data && identify(data, known) === 'stock' ? data : null;
  }

  /** The image to write, as a file. Throws rather than returning anything unverified. */
  async function prepare(target, drone, dir) {
    if (drone.state === 'stock') await fsp.writeFile(path.join(backups, 'stock.bin'), drone.data);
    const stock = await savedStock();
    if (!stock) throw new Error('ไม่มีสำเนาเฟิร์มแวร์โรงงานในเครื่องนี้ · ลงเฟิร์มแวร์ใหม่จากโดรนที่ยังเป็นค่าโรงงานก่อน แอปจะสำรองให้เอง');
    let image = stock;
    if (target === 'studio') {
      try { image = openImage(await fsp.readFile(path.join(images, 'studio.enc')), stock); }
      catch { throw new Error('ไฟล์เฟิร์มแวร์ในแอปเสียหาย'); }
    }
    if (identify(image, known) !== target) throw new Error('ไฟล์เฟิร์มแวร์ในแอปเสียหาย');
    const file = path.join(dir, 'next.bin');
    await fsp.writeFile(file, image);
    return file;
  }

  const status = () => exclusive(async () => {
    const { serial, state } = await inspect();
    return { serial, state };
  });

  const flash = (action, progress = () => {}) => exclusive(async () => {
    if (action !== 'install' && action !== 'restore') throw new Error('คำสั่งไม่ถูกต้อง');
    const target = action === 'install' ? 'studio' : 'stock';
    progress(5, 'ตรวจรุ่นและอ่านเฟิร์มแวร์เดิม');
    const drone = await inspect();
    if (!drone.state) throw new Error('เฟิร์มแวร์บนลำนี้ไม่ตรงกับรุ่นที่รู้จัก · ไม่เขียนทับ');
    if (drone.state === target && target === 'stock') return { state: target, changed: false };

    await fsp.mkdir(backups, { recursive: true });
    const backup = path.join(backups, `fc-${drone.serial}-${Date.now()}.bin`);
    await fsp.writeFile(backup, drone.data);

    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'studio-fc-'));
    let next;
    try { next = await prepare(target, drone, dir); }
    catch (error) { await fsp.rm(dir, { recursive: true, force: true }); throw error; }
    if (drone.state === target && (await fsp.readFile(next)).equals(drone.data)) {
      await fsp.rm(dir, { recursive: true, force: true });
      return { state: target, changed: false, backup };
    }

    progress(25, 'ส่งไฟล์เข้าแรมของ FC');
    await drone.on(['shell', `rm -rf ${STAGE}; mkdir -p ${STAGE}`]);
    await drone.on(['push', path.join(images, 'fcflash'), `${STAGE}/fcflash`]);
    try { await drone.on(['push', next, `${STAGE}/next`], 120_000); }
    finally { await fsp.rm(dir, { recursive: true, force: true }); }
    const run = `cd ${STAGE} && chmod 700 fcflash && ./fcflash next`;
    const check = await drone.on(['shell', run], 120_000);
    if (!check.includes('CHECK-OK')) throw new Error(`ตรวจก่อนเขียนไม่ผ่าน: ${check.trim().slice(0, 100)}`);

    progress(45, 'กำลังเขียน · ห้ามถอดสายหรือปิดโดรน');
    let output = '';
    // The flasher reboots the FC itself, which can end the session before the last line arrives.
    // As the vendor's own updater does, stop the programs that run from the filesystem being replaced.
    const write = `cd ${STAGE} && killall -q rcsa-autobuzzer pilot flow; ./fcflash next write`;
    try { output = await drone.on(['shell', write], 300_000); } catch (error) { output = String(error); }
    if (/FAIL/.test(output)) throw new Error(`เขียนไม่สำเร็จ อย่าปิดโดรน · กดอีกครั้งหรือขอความช่วยเหลือ (${output.match(/FAIL \S+/)?.[0]})`);

    progress(70, 'รอโดรนบูตใหม่และตรวจซ้ำ');
    let failure;
    for (let attempt = 0; attempt < 20; attempt++) {
      await wait(3000);
      try {
        const after = await inspect();
        if (after.state !== target) throw new Error('อ่านกลับแล้วเฟิร์มแวร์ไม่ตรง · อย่าปิดโดรน');
        progress(100, 'เสร็จแล้ว');
        return { state: target, changed: true, backup };
      } catch (error) { failure = error; }
    }
    throw failure;
  });

  // Flying below 50 cm: patches the running flight program in memory. A reboot undoes it.
  const lowAlt = action => exclusive(async () => {
    if (!['check', 'patch', 'restore'].includes(action)) throw new Error('คำสั่งไม่ถูกต้อง');
    const { on, pilotMd5 } = await connect();
    await on(['push', path.join(images, 'lowalt'), '/tmp/studio-lowalt']);
    const run = async argument => on(['shell', `chmod 700 /tmp/studio-lowalt; /tmp/studio-lowalt $(pidof pilot) ${argument} </dev/null`]);
    if (action !== 'check') {
      const output = await run(action === 'restore' ? 'restore' : '');
      if (/FAILED|REFUSED/.test(output) || (output.match(/^OK /gm) ?? []).length !== 2) throw new Error(`แพตช์ไม่สำเร็จ: ${output.trim().slice(0, 120)}`);
    }
    const state = /STATE (low|stock|partial)/.exec(await run('check'))?.[1];
    if (!state) throw new Error('อ่านสถานะจาก FC ไม่ได้');
    return { state, persistent: LOW_ALT_PILOT_MD5S.has(pilotMd5) };
  });

  return { status, flash, lowAlt };
}

module.exports = { createFc, identify, sealImage, openImage };
