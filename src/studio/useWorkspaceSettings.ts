'use client';

import { useEffect, useState } from 'react';
import { applyDesktopTheme, defaultSettings, readDesktopSettings, SETTINGS_KEY, type DesktopSettings } from './desktop-settings';

/** Studio and Simulator share the same settings in this browser or desktop profile. */
export function useWorkspaceSettings(desktop: boolean) {
  const [settings, setSettings] = useState<DesktopSettings>(defaultSettings);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      if (desktop) await window.droneStudioDesktop?.restoreStorage().catch(() => {});
      if (!active) return;
      try { setSettings(readDesktopSettings(localStorage.getItem(SETTINGS_KEY),
        localStorage.getItem('drone-studio:block-language') ?? localStorage.getItem('drone-studio-block-language'))); }
      catch { /* Private browsing can disable storage. Keep usable defaults. */ }
      setReady(true);
    })();
    const sync = (event: StorageEvent) => {
      if (event.key === SETTINGS_KEY) setSettings(readDesktopSettings(event.newValue));
    };
    window.addEventListener('storage', sync);
    return () => { active = false; window.removeEventListener('storage', sync); };
  }, [desktop]);
  useEffect(() => {
    if (!ready) return;
    applyDesktopTheme(settings);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
    catch { /* Settings still apply for the current session. */ }
  }, [ready, settings]);
  return [settings, setSettings] as const;
}
