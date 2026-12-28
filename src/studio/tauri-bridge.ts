import { projectDestination, studioProjectExtension, studioProjectExtensions } from './project-format';
import { open, save } from '@tauri-apps/plugin-dialog';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';

type TauriApi = {
  core: { invoke<T>(command: string, args?: Record<string, unknown> | Uint8Array): Promise<T> };
  event: { listen<T>(event: string, handler: (event: { payload: T }) => void): Promise<() => void> };
};

type TauriWindow = Window & { __TAURI__?: TauriApi; droneStudioDesktop?: NonNullable<Window['droneStudioDesktop']> };
type ProjectDraft = { id: string; path: string; text: string; binary?:boolean };
type UpdateState = NonNullable<Window['droneStudioDesktop']> extends { getUpdateState(): Promise<infer T> } ? T : never;

const appWindow = typeof window === 'undefined' ? undefined : window as TauriWindow;

if (appWindow?.__TAURI__ && !appWindow.droneStudioDesktop) {
  const extensions = studioProjectExtensions.map(ext => ext.slice(1));
  const { core, event } = appWindow.__TAURI__;
  const updateListeners = new Set<(state: UpdateState) => void>();
  const projectListeners = new Set<() => void>();
  let updateState: UpdateState = { status: 'idle' };
  let update: Awaited<ReturnType<typeof check>> = null;
  let pendingProject: ProjectDraft | null = null;
  let currentProjectPath: string | null = null;
  let storageReady: Promise<void> | null = null;
  let storagePatched = false;
  let writes = Promise.resolve();
  let writeError: unknown;
  function persist(command:string,args:Record<string,string>){
    writes=writes.then(()=>core.invoke<void>(command,args)).catch(error=>{writeError=error;console.error(error)});
  }
  const restoreStorage = () => {
    if (!storageReady) storageReady = core.invoke<Record<string, string>>('load_studio_storage').then(entries => {
      const storage = window.localStorage;
      const prototype = Storage.prototype;
      const originalSet = prototype.setItem;
      const originalRemove = prototype.removeItem;
      for (const [key, value] of Object.entries(entries)) originalSet.call(storage, key, value);
      if (!storagePatched) {
        prototype.setItem = function(key: string, value: string) {
          originalSet.call(this, key, value);
          if (this === storage && key.startsWith('drone-studio:')) {
            persist('save_studio_storage_entry', {key,value});
          }
        };
        prototype.removeItem = function(key: string) {
          originalRemove.call(this, key);
          if (this === storage && key.startsWith('drone-studio:')) {
            persist('remove_studio_storage_entry',{key});
          }
        };
        storagePatched = true;
      }
    });
    return storageReady;
  };

  const openProjectPath = async (path: string) => {
    pendingProject = await core.invoke<ProjectDraft>('read_project_file', { path });
    projectListeners.forEach(listener => listener());
  };

  const publishUpdate = (state: UpdateState) => {
    updateState = state;
    updateListeners.forEach(listener => listener(state));
    return state;
  };

  const subscribe = <T,>(name: string, accept: (payload: T) => void) => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void event.listen<T>(name, message => { if (active) accept(message.payload); }).then(stop => {
      if (active) unlisten = stop;
      else stop();
    });
    return () => { active = false; unlisten?.(); };
  };

  const checkForUpdates = async () => {
    if(['checking','downloading','downloaded','installing'].includes(updateState.status))return updateState;
    try {
      publishUpdate({ status: 'checking' });
      update = await check();
      return publishUpdate(update
        ? { status: 'available', version: update.version, message: update.body }
        : { status: 'current' });
    } catch (error) {
      update = null;
      return publishUpdate({ status: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  };

  subscribe<boolean>('studio:window-active', active => {
    window.dispatchEvent(new CustomEvent('drone-studio-window-active', { detail: active }));
  });

  appWindow.droneStudioDesktop = {
    isDesktop: true,
    openAccountLink:code=>core.invoke('open_account_link',{code}),
    restoreStorage,
    listPorts: () => core.invoke('list_ports'),
    openPort: (path, baudRate, parity) => core.invoke('open_port', { path, baudRate, parity }),
    writePort: (id, data) => core.invoke('write_port', { id, data }),
    setSignals: (id, signals) => core.invoke('set_port_signals', {
      id,
      dataTerminalReady: signals.dataTerminalReady,
      requestToSend: signals.requestToSend,
    }),
    closePort: id => core.invoke('close_port', { id }),
    onData: (id, listener) => subscribe<{ id: string; data: number[] }>('studio:ports:data', payload => {
      if (payload.id === id) listener(payload.data);
    }),
    onError: (id, listener) => subscribe<{ id: string; message: string }>('studio:ports:error', payload => {
      if (payload.id === id) listener(payload.message);
    }),
    getUpdateState: async () => updateState,
    checkForUpdates,
    downloadUpdate: async () => {
      if (!update) throw new Error('ยังไม่มีอัปเดตให้ดาวน์โหลด');
      const version = update.version;
      let downloaded = 0;
      let total = 0;
      publishUpdate({ status: 'downloading', version, percentage: 0 });
      try {
        await update.download(event => {
          if (event.event === 'Started') total = event.data.contentLength ?? 0;
          if (event.event === 'Progress') {
            downloaded += event.data.chunkLength;
            publishUpdate({ status: 'downloading', version, percentage: total ? Math.min(99, Math.floor(downloaded / total * 100)) : undefined });
          }
        });
        return publishUpdate({ status: 'downloaded', version });
      } catch (error) {
        return publishUpdate({ status: 'error', version, message: error instanceof Error ? error.message : String(error) });
      }
    },
    installUpdate: async () => {
      if (!update) throw new Error('ไม่มีอัปเดตที่ดาวน์โหลดไว้');
      const version = update.version;
      publishUpdate({ status: 'installing', version });
      try {
        await writes;
        if(writeError){const error=writeError;writeError=null;throw error}
        await core.invoke('prepare_update');
        await update.install();
        await update.close();
        await relaunch();
        return publishUpdate({ status: 'installing', version });
      } catch (error) {
        return publishUpdate({ status: 'error', version, message: error instanceof Error ? error.message : String(error) });
      }
    },
    onUpdateState: listener => {
      updateListeners.add(listener);
      return () => updateListeners.delete(listener);
    },
    chooseProject: async () => {
      const path = await open({
        multiple: false,
        filters: [{ name: 'Drone Studio Project', extensions: [...extensions, 'json'] }],
      });
      if (!path || Array.isArray(path)) return;
      await openProjectPath(path);
    },
    getPendingProject: async () => {if(!pendingProject)return null;return {...pendingProject,...(pendingProject.binary?{bytes:new Uint8Array(await core.invoke<ArrayBuffer>('read_project_bytes',{id:pendingProject.id}))}:{})};},
    completeProjectOpen: async (id, accepted) => {
      if (!pendingProject || pendingProject.id !== id) return;
      const project = pendingProject;
      pendingProject = null;
      await core.invoke('complete_project_open', { path: project.path, accepted });
      if (accepted) currentProjectPath = /\.json$/i.test(project.path) ? null : project.path;
    },
    saveProject: async (name, text) => {
      const safeName = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 60) || 'drone-studio-project';
      const selected = await save({
        defaultPath: `${safeName}${studioProjectExtension}`,
        filters: [{ name: 'Drone Studio Project', extensions: [extensions[0]] }],
      });
      if (!selected) return null;
      const path = projectDestination(selected);
      await core.invoke('save_project_file', { path, text });
      return path.split(/[\\/]/).pop() ?? null;
    },
    saveEditorTheme: async (name, text) => {
      const selected = await save({ defaultPath: name, filters: [{ name: 'Drone Studio Theme', extensions: ['json'] }] });
      if (!selected) return;
      const path = selected.toLowerCase().endsWith('.drone-theme.json')
        ? selected : selected.replace(/\.json$/i, '') + '.drone-theme.json';
      await core.invoke('save_editor_theme', { path, text });
    },
    saveProjectBinary: async(name,bytes)=>{
      const safeName=name.replace(/[\\/:*?"<>|]+/g,'-').slice(0,60)||'Drone Studio';
      const selected=await save({defaultPath:`${safeName}${studioProjectExtension}`,filters:[{name:'Drone Studio',extensions:[extensions[0]]}]});if(!selected)return null;
      const path=projectDestination(selected);const nameBytes=new TextEncoder().encode(path);const body=new Uint8Array(4+nameBytes.length+bytes.length);new DataView(body.buffer).setUint32(0,nameBytes.length,true);body.set(nameBytes,4);body.set(bytes,4+nameBytes.length);await core.invoke('save_project_bytes',body);currentProjectPath=path;return path.split(/[\\/]/).at(-1)??null;
    },
    saveProjectBinaryCurrent: async(bytes)=>{
      if(!currentProjectPath)return null;const path=currentProjectPath;const nameBytes=new TextEncoder().encode(path);const body=new Uint8Array(4+nameBytes.length+bytes.length);new DataView(body.buffer).setUint32(0,nameBytes.length,true);body.set(nameBytes,4);body.set(bytes,4+nameBytes.length);await core.invoke('save_project_bytes',body);return path.split(/[\\/]/).at(-1)??null;
    },
    onProjectPending: listener => {
      projectListeners.add(listener);
      return () => projectListeners.delete(listener);
    },
    getRecentProjects: () => core.invoke<string[]>('recent_projects'),
    openRecentProject: path => openProjectPath(path),
    fcStatus: () => core.invoke('fc_status'),
    fcLowAlt: (action,serial) => core.invoke('fc_low_alt', { action,serial }),
    fcFlash: plan => core.invoke('fc_flash', { plan }),
    fcTools: repair => core.invoke('fc_tools',{repair}),
    fcLog: serial => core.invoke('fc_log',{serial}),
    fcImportStock: (serial,bytes) => {
      const prefix=new TextEncoder().encode(serial);
      const body=new Uint8Array(prefix.length+bytes.length);
      body.set(prefix);body.set(bytes,prefix.length);
      return core.invoke('fc_import_stock',body);
    },
    onFcProgress: listener => subscribe<{ percent: number; step: string }>('studio:fc:progress', listener),
  };

  // Subscribe before draining the path so a cold launch cannot lose its file.
  async function receiveLaunchProject() {
    try {
      const path = await core.invoke<string | null>('take_launch_project');
      if (path) await openProjectPath(path);
    } catch (error) {
      const { message } = await import('@tauri-apps/plugin-dialog');
      await message(String(error), { title: 'Drone Studio', kind: 'error' });
    }
  }
  void event.listen('studio:project:launch', receiveLaunchProject).then(receiveLaunchProject);
  void subscribe<string>('studio:project:open-recent', path => {
    void openProjectPath(path).catch(error => console.error('Could not open recent Drone Studio project', error));
  });
  void subscribe<void>('studio:menu:check-updates', () => { void checkForUpdates(); });

  const updatesEnabled = () => {
    try { return navigator.onLine && JSON.parse(window.localStorage.getItem('drone-studio:desktop-settings') ?? '{}').updateChecks !== false; }
    catch { return navigator.onLine; }
  };
  window.setTimeout(() => { void restoreStorage().then(() => { if (updatesEnabled()) return checkForUpdates(); }); }, 5000);
  window.setInterval(() => { if (updatesEnabled()) void checkForUpdates(); }, 6 * 60 * 60 * 1000);
  window.addEventListener('online', () => { if (updatesEnabled()) void checkForUpdates(); });
}
