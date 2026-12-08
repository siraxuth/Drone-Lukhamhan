type TauriApi = {
  core: { invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> };
  event: { listen<T>(event: string, handler: (event: { payload: T }) => void): Promise<() => void> };
};

type NativeBridge = NonNullable<Window['droneStudioDesktop']>;
type TauriWindow = Window & { __TAURI__?: TauriApi; droneStudioDesktop?: NativeBridge };

const appWindow = typeof window === 'undefined' ? undefined : window as TauriWindow;
if (appWindow?.__TAURI__ && !appWindow.droneStudioDesktop) {
  const { core, event } = appWindow.__TAURI__;
  const subscribe = <T,>(name: string, accept: (payload: T) => void) => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void event.listen<T>(name, message => { if (active) accept(message.payload); }).then(stop => {
      if (active) unlisten = stop;
      else stop();
    });
    return () => { active = false; unlisten?.(); };
  };

  appWindow.droneStudioDesktop = {
    isDesktop: true,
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
    getUpdateState: async () => ({ status: 'unsupported', message: 'กำลังย้ายระบบอัปเดตไป Rust' }),
    checkForUpdates: async () => ({ status: 'unsupported', message: 'ระบบอัปเดต Rust ยังไม่พร้อม' }),
    downloadUpdate: async () => ({ status: 'unsupported' }),
    installUpdate: async () => ({ status: 'unsupported' }),
    onUpdateState: () => () => {},
  };
}
