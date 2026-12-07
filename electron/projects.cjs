const { dialog, ipcMain } = require('electron');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const projectExtension = '.droneproj';
const maxProjectBytes = 2_000_000;
const recentLimit = 10;

function createProjects({ dataDirectory, showWindow, currentWindow, assertStudioSender, onRecentChange }) {
  const recentPath = path.join(dataDirectory, 'recent-projects.json');
  let recent = [];
  let pending = null;
  let opening = false;
  let choosing = false;

  try {
    const saved = JSON.parse(fs.readFileSync(recentPath, 'utf8'));
    if (Array.isArray(saved)) recent = saved.filter(file => typeof file === 'string' && path.isAbsolute(file)).slice(0, recentLimit);
  } catch { /* Start with an empty list if this is a new installation. */ }

  function setRecent(files) {
    recent = files;
    try {
      fs.mkdirSync(dataDirectory, { recursive: true });
      const temporary = `${recentPath}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify(recent), { mode: 0o600 });
      fs.renameSync(temporary, recentPath);
    } catch (error) {
      console.warn('Could not save recent projects:', error.message);
    }
    onRecentChange();
  }

  function remember(file) {
    const key = process.platform === 'win32' ? file.toLowerCase() : file;
    setRecent([file, ...recent.filter(item => (process.platform === 'win32' ? item.toLowerCase() : item) !== key)].slice(0, recentLimit));
  }

  async function openFile(file) {
    if (opening || pending) return;
    opening = true;
    try {
      const handle = await fsp.open(file, 'r');
      let text;
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > maxProjectBytes) throw new Error('ไฟล์โปรเจกต์ต้องมีขนาดไม่เกิน 2 MB');
        const bytes = await handle.readFile();
        if (bytes.length > maxProjectBytes) throw new Error('ไฟล์โปรเจกต์ต้องมีขนาดไม่เกิน 2 MB');
        text = bytes.toString('utf8');
      } finally {
        await handle.close();
      }
      pending = { id: randomUUID(), file, text };
      const window = await showWindow('/studio');
      if (pending && window && !window.isDestroyed()) window.webContents.send('desktop:project:pending');
    } catch (error) {
      pending = null;
      if (error.code === 'ENOENT' && recent.includes(file)) setRecent(recent.filter(item => item !== file));
      dialog.showErrorBox('เปิดโปรเจกต์ไม่ได้', error.code === 'ENOENT' ? 'หาไฟล์นี้ไม่เจอ อาจถูกย้ายหรือเปลี่ยนชื่อ' : error.message);
    } finally {
      opening = false;
    }
  }

  async function chooseFile() {
    if (choosing || opening || pending) return;
    choosing = true;
    try {
      const window = await showWindow();
      if (!window || window.isDestroyed()) return;
      const { canceled, filePaths } = await dialog.showOpenDialog(window, {
        title: 'เปิดโปรเจกต์ Drone Studio',
        properties: ['openFile'],
        filters: [{ name: 'Drone Studio Project', extensions: ['droneproj', 'json'] }],
      });
      if (!canceled && filePaths[0]) await openFile(filePaths[0]);
    } catch (error) {
      dialog.showErrorBox('เปิดโปรเจกต์ไม่ได้', error.message);
    } finally {
      choosing = false;
    }
  }

  ipcMain.handle('desktop:project:choose', async event => {
    assertStudioSender(event);
    await chooseFile();
  });
  ipcMain.handle('desktop:project:get', event => {
    assertStudioSender(event);
    return pending ? { id: pending.id, text: pending.text } : null;
  });
  ipcMain.handle('desktop:project:complete', (event, id, accepted) => {
    assertStudioSender(event);
    if (!pending || pending.id !== id) return;
    const { file } = pending;
    pending = null;
    if (accepted === true) remember(file);
  });
  ipcMain.handle('desktop:project:save', async (event, name, text) => {
    assertStudioSender(event);
    if (typeof name !== 'string' || typeof text !== 'string' || Buffer.byteLength(text) > maxProjectBytes) {
      throw new Error('ไฟล์โปรเจกต์ไม่ถูกต้องหรือมีขนาดเกิน 2 MB');
    }
    const window = currentWindow();
    if (!window || window.isDestroyed()) return null;
    const safeName = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 60) || 'drone-studio-project';
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: 'บันทึกโปรเจกต์ Drone Studio',
      defaultPath: `${safeName}${projectExtension}`,
      filters: [{ name: 'Drone Studio Project', extensions: ['droneproj'] }],
    });
    if (canceled || !filePath) return null;
    const file = path.extname(filePath).toLowerCase() === projectExtension ? filePath : filePath + projectExtension;
    await fsp.writeFile(file, text, { mode: 0o600 });
    remember(file);
    return path.basename(file);
  });

  function recentItems() {
    if (!recent.length) return [{ label: 'ยังไม่มีโปรเจกต์ล่าสุด', enabled: false }];
    return [
      ...recent.map(file => ({
        label: path.basename(file),
        toolTip: file,
        click: () => { void openFile(file); },
      })),
      { type: 'separator' },
      { label: 'ล้างรายการล่าสุด', click: () => setRecent([]) },
    ];
  }

  return { chooseFile, openFile, recentItems };
}

module.exports = { createProjects };
