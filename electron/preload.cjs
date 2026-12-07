const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('droneStudioDesktop', {
  isDesktop: true,
  listPorts: () => ipcRenderer.invoke('studio:ports:list'),
  openPort: (pathName, baudRate, parity) => ipcRenderer.invoke('studio:ports:open', pathName, baudRate, parity),
  writePort: (id, data) => ipcRenderer.invoke('studio:ports:write', id, data),
  setSignals: (id, signals) => ipcRenderer.invoke('studio:ports:signals', id, signals),
  closePort: id => ipcRenderer.invoke('studio:ports:close', id),
  fcStatus: () => ipcRenderer.invoke('studio:fc:status'),
  fcLowAlt: action => ipcRenderer.invoke('studio:fc:lowalt', action),
  fcFlash: action => ipcRenderer.invoke('studio:fc:flash', action),
  onFcProgress: listener => {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on('studio:fc:progress', handler);
    return () => ipcRenderer.removeListener('studio:fc:progress', handler);
  },
  getUpdateState: () => ipcRenderer.invoke('desktop:update:state'),
  checkForUpdates: () => ipcRenderer.invoke('desktop:update:check'),
  downloadUpdate: () => ipcRenderer.invoke('desktop:update:download'),
  installUpdate: () => ipcRenderer.invoke('desktop:update:install'),
  onUpdateState: listener => {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on('desktop:update:state', handler);
    return () => ipcRenderer.removeListener('desktop:update:state', handler);
  },
  chooseProject: () => ipcRenderer.invoke('desktop:project:choose'),
  getPendingProject: () => ipcRenderer.invoke('desktop:project:get'),
  completeProjectOpen: (id, accepted) => ipcRenderer.invoke('desktop:project:complete', id, accepted),
  saveProject: (name, text) => ipcRenderer.invoke('desktop:project:save', name, text),
  onProjectPending: listener => {
    const handler = () => listener();
    ipcRenderer.on('desktop:project:pending', handler);
    return () => ipcRenderer.removeListener('desktop:project:pending', handler);
  },
  onData: (id, listener) => {
    const handler = (_event, payload) => { if (payload.id === id) listener(payload.data); };
    ipcRenderer.on('studio:ports:data', handler);
    return () => ipcRenderer.removeListener('studio:ports:data', handler);
  },
  onError: (id, listener) => {
    const handler = (_event, payload) => { if (payload.id === id) listener(payload.message); };
    ipcRenderer.on('studio:ports:error', handler);
    return () => ipcRenderer.removeListener('studio:ports:error', handler);
  },
});
