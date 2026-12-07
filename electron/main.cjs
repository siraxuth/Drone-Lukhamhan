const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const { SerialPort } = require('serialport');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { randomUUID, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');
const { createFc } = require('./fc.cjs');

let serverProcess;
let serverOrigin;
let mainWindow;
let updateState = { status: 'idle' };
const ports = new Map();

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;

function publishUpdateState(status, details = {}) {
  updateState = { status, ...details };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('desktop:update:state', updateState);
}

autoUpdater.on('checking-for-update', () => publishUpdateState('checking'));
autoUpdater.on('update-available', info => publishUpdateState('available', { version: info.version }));
autoUpdater.on('update-not-available', info => publishUpdateState('current', { version: info.version }));
autoUpdater.on('download-progress', progress => publishUpdateState('downloading', { percentage: Math.floor(progress.percent) }));
autoUpdater.on('update-downloaded', info => publishUpdateState('downloaded', { version: info.version }));
autoUpdater.on('error', error => publishUpdateState('error', { message: error.message }));

function requireDesktopPort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, 'localhost', () => {
      const port = probe.address()?.port;
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function ensureLocalKey(dataDirectory) {
  const keyPath = path.join(dataDirectory, 'desktop-session.key');
  let key = fs.existsSync(keyPath) ? fs.readFileSync(keyPath, 'utf8').trim() : '';
  if (!/^[a-f0-9]{64}$/i.test(key)) {
    key = randomBytes(32).toString('hex');
    fs.writeFileSync(keyPath, key, { mode: 0o600 });
  }
  return key;
}

async function prepareArduinoToolchain(resourcesRoot, dataDirectory) {
  const packaged = path.join(resourcesRoot, 'arduino');
  const packagedManifest = path.join(packaged, 'toolchain.json');
  if (!fs.existsSync(packagedManifest)) return null;
  const executable = path.join(packaged, 'bin', process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli');
  try { await fsp.access(executable); } catch { throw new Error('ตัวติดตั้งไม่มี Arduino CLI ที่เตรียมไว้'); }
  const downloads = path.join(dataDirectory, 'arduino-downloads');
  await fsp.mkdir(downloads, { recursive: true });
  const configPath = path.join(dataDirectory, 'arduino-cli.yaml');
  const quote = value => JSON.stringify(value);
  await fsp.writeFile(configPath, [
    'directories:',
    `  data: ${quote(path.join(packaged, 'data'))}`,
    `  user: ${quote(path.join(packaged, 'user'))}`,
    `  downloads: ${quote(downloads)}`,
    '',
  ].join('\n'));
  return { executable, configPath };
}

async function startLocalServer() {
  const dataDirectory = app.getPath('userData');
  fs.mkdirSync(dataDirectory, { recursive: true });
  const localKey = ensureLocalKey(dataDirectory);

  const appPath = app.getAppPath();
  const serverRoot = path.join(appPath, '.next', 'standalone');
  const entry = path.join(serverRoot, 'server.js');
  if (!fs.existsSync(entry)) throw new Error('ไม่พบ local server ในแพ็กเกจ · สร้างแอปด้วย bun run desktop:build ก่อน');
  const packagedResources = path.join(process.resourcesPath, 'drone-studio-resources');
  const resourcesRoot = fs.existsSync(path.join(packagedResources, 'firmware', 'studio.avr.aes'))
    ? packagedResources
    : fs.existsSync(path.join(appPath, '.desktop-resources', 'firmware', 'studio.avr.aes'))
      ? path.join(appPath, '.desktop-resources')
      : appPath;
  const toolchain = await prepareArduinoToolchain(resourcesRoot, dataDirectory);
  const port = await requireDesktopPort();
  serverOrigin = `http://localhost:${port}`;
  const serverEnvironment = { ...process.env };
  for (const name of ['DATABASE_URL', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'STUDIO_FIRMWARE_KEY']) delete serverEnvironment[name];
  Object.assign(serverEnvironment, {
    ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production', HOSTNAME: 'localhost', PORT: String(port),
    BETTER_AUTH_URL: serverOrigin, NEXT_PUBLIC_SITE_URL: serverOrigin,
    BETTER_AUTH_SECRET: localKey, DRONE_STUDIO_LOCAL: '1', DRONE_STUDIO_LOCAL_KEY: localKey,
    DRONE_STUDIO_RESOURCES: resourcesRoot, DRONE_STUDIO_USER_DATA: dataDirectory,
    ...(toolchain ? { STUDIO_ARDUINO_CLI: toolchain.executable, STUDIO_ARDUINO_CONFIG: toolchain.configPath } : {}),
  });
  serverProcess = spawn(process.execPath, [entry], {
    cwd: serverRoot,
    env: serverEnvironment,
    stdio: 'ignore',
    windowsHide: true,
  });
  serverProcess.once('exit', code => {
    if (code && !app.isQuitting) dialog.showErrorBox('Local Studio ปิดตัว', `Next.js server exited with code ${code}`);
  });

  const startedAt = Date.now();
  while (Date.now() - startedAt < 30_000) {
    if (serverProcess.exitCode !== null) throw new Error('เปิด local server ไม่สำเร็จ');
    try {
      const response = await fetch(`${serverOrigin}/login`, { redirect: 'manual' });
      if (response.status < 500) return;
    } catch { /* Wait until the local Next server binds its port. */ }
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('รอเซิร์ฟเวอร์ Studio ในเครื่องนานเกินไป · ลองเปิดแอปอีกครั้ง');
}

function isLocalUrl(value) {
  try { return !!serverOrigin && new URL(value).origin === new URL(serverOrigin).origin; }
  catch { return false; }
}

function assertLocalSender(event) {
  if (!isLocalUrl(event.senderFrame?.url ?? '')) throw new Error('ปฏิเสธคำสั่งจากหน้าต่างที่ไม่ใช่ Local Studio');
}

const fc = createFc({ backups: path.join(app.getPath('userData'), 'fc-backups') });
ipcMain.handle('studio:fc:status', event => {
  assertLocalSender(event);
  return fc.status();
});
ipcMain.handle('studio:fc:lowalt', (event, action) => {
  assertLocalSender(event);
  return fc.lowAlt(action);
});
ipcMain.handle('studio:fc:flash', (event, action) => {
  assertLocalSender(event);
  return fc.flash(action, (percent, step) => { if (!event.sender.isDestroyed()) event.sender.send('studio:fc:progress', { percent, step }); });
});

ipcMain.handle('studio:ports:list', async event => {
  assertLocalSender(event);
  return SerialPort.list();
});
ipcMain.handle('studio:ports:open', async (event, pathName, baudRate, parity) => {
  assertLocalSender(event);
  const available = await SerialPort.list();
  if (typeof pathName !== 'string' || !available.some(port => port.path === pathName)) throw new Error('เลือกพอร์ตที่ตรวจพบในรายการก่อน');
  const port = new SerialPort({ path: pathName, baudRate, parity: parity === 'even' ? 'even' : 'none', autoOpen: false });
  await new Promise((resolve, reject) => port.open(error => error ? reject(error) : resolve()));
  const id = randomUUID();
  const sender = event.sender;
  port.on('data', data => { if (!sender.isDestroyed()) sender.send('studio:ports:data', { id, data: Array.from(data) }); });
  port.on('error', error => { if (!sender.isDestroyed()) sender.send('studio:ports:error', { id, message: error.message }); });
  ports.set(id, { port, sender });
  return id;
});
ipcMain.handle('studio:ports:write', async (event, id, data) => {
  assertLocalSender(event);
  const connection = ports.get(id);
  if (!connection || connection.sender !== event.sender || !Array.isArray(data) || data.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)) throw new Error('พอร์ต Serial นี้ไม่พร้อมใช้งาน');
  await new Promise((resolve, reject) => connection.port.write(Buffer.from(data), error => error ? reject(error) : connection.port.drain(error2 => error2 ? reject(error2) : resolve())));
});
ipcMain.handle('studio:ports:signals', async (event, id, signals) => {
  assertLocalSender(event);
  const connection = ports.get(id);
  if (!connection || connection.sender !== event.sender) throw new Error('พอร์ต Serial นี้ไม่พร้อมใช้งาน');
  await new Promise((resolve, reject) => connection.port.set({ dtr: !!signals.dataTerminalReady, rts: !!signals.requestToSend }, error => error ? reject(error) : resolve()));
});
ipcMain.handle('studio:ports:close', async (event, id) => {
  assertLocalSender(event);
  const connection = ports.get(id);
  if (!connection || connection.sender !== event.sender) return;
  ports.delete(id);
  if (connection.port.isOpen) await new Promise(resolve => connection.port.close(() => resolve()));
});

ipcMain.handle('desktop:update:state', event => {
  assertLocalSender(event);
  return updateState;
});
ipcMain.handle('desktop:update:check', async event => {
  assertLocalSender(event);
  if (!app.isPackaged) return { status: 'unsupported', message: 'การอัปเดตใช้ได้ในแอปที่ติดตั้งแล้ว' };
  try {
    await autoUpdater.checkForUpdates();
    return updateState;
  } catch (error) {
    publishUpdateState('error', { message: error instanceof Error ? error.message : String(error) });
    return updateState;
  }
});
ipcMain.handle('desktop:update:download', async event => {
  assertLocalSender(event);
  if (updateState.status !== 'available') throw new Error('ยังไม่มีอัปเดตให้ดาวน์โหลด');
  await autoUpdater.downloadUpdate();
  return updateState;
});
ipcMain.handle('desktop:update:install', event => {
  assertLocalSender(event);
  if (updateState.status !== 'downloaded') throw new Error('ดาวน์โหลดอัปเดตให้เสร็จก่อน');
  setImmediate(() => autoUpdater.quitAndInstall());
  return { status: 'installing' };
});

function createWindow() {
  const openLocalPage = page => {
    const window = BrowserWindow.getFocusedWindow();
    if (window && serverOrigin) void window.loadURL(`${serverOrigin}${page}`);
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Drone Studio', submenu: [
      { label: 'Studio', click: () => openLocalPage('/studio') },
      { label: 'Simulator', click: () => openLocalPage('/simulator') },
      { label: 'Docs', click: () => openLocalPage('/docs') },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
  ]));
  const packagedIcon = path.join(process.resourcesPath, 'drone-studio-resources', 'icon.png');
  const developmentIcon = path.join(app.getAppPath(), 'src', 'app', 'icon.png');
  const iconPath = fs.existsSync(packagedIcon) ? packagedIcon : developmentIcon;
  const iconData = fs.existsSync(iconPath) ? fs.readFileSync(iconPath).toString('base64') : '';
  const splashUrl = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lukhamhan Drone Studio</title><style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0}body{display:grid;place-items:center;background:#f5f6f7;color:#18181b;font:14px system-ui,sans-serif}.card{display:grid;justify-items:center;gap:14px}.logo{width:88px;height:88px;object-fit:contain}.spinner{width:22px;height:22px;border:2px solid #d4d4d8;border-top-color:#27272a;border-radius:50%;animation:spin .8s linear infinite}.hint{color:#71717a}@keyframes spin{to{transform:rotate(360deg)}}</style></head><body><main class="card">${iconData ? `<img class="logo" src="data:image/png;base64,${iconData}" alt="">` : ''}<strong>Lukhamhan Drone Studio</strong><span class="hint">กำลังเปิด Studio…</span><span class="spinner" aria-label="กำลังโหลด"></span></main></body></html>`)}`;
  const window = new BrowserWindow({
    width: 1500,
    height: 960,
    minWidth: 900,
    minHeight: 650,
    title: 'Lukhamhan Drone Studio',
    icon: iconPath,
    show: false,
    backgroundColor: '#f5f6f7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow = window;
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== splashUrl && !isLocalUrl(url)) event.preventDefault();
  });
  window.once('ready-to-show', () => window.show());
  void window.loadURL(splashUrl);
  return window;
}

app.whenReady().then(async () => {
  const window = createWindow();
  try {
    await new Promise(resolve => window.webContents.once('did-finish-load', resolve));
    await new Promise(resolve => setImmediate(resolve));
    await startLocalServer();
    if (!window.isDestroyed()) {
      await window.loadURL(`${serverOrigin}/studio`);
      if (app.isPackaged) void autoUpdater.checkForUpdates().catch(error => publishUpdateState('error', { message: error.message }));
    }
  } catch (error) {
    dialog.showErrorBox('เปิด Drone Studio ไม่ได้', error instanceof Error ? error.message : String(error));
    app.quit();
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
  for (const { port } of ports.values()) if (port.isOpen) port.close(() => {});
  serverProcess?.kill();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
