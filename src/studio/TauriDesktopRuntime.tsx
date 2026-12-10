'use client';

import { useEffect } from 'react';
import { applyDesktopTheme, readDesktopSettings, SETTINGS_KEY } from './desktop-settings';

export function TauriDesktopRuntime() {
  useEffect(() => {
    if (!('__TAURI__' in window)) return;
    void import('./tauri-bridge').then(async () => {
      await window.droneStudioDesktop?.restoreStorage().catch(() => {});
      applyDesktopTheme(readDesktopSettings(localStorage.getItem(SETTINGS_KEY)));
    });
  }, []);
  return null;
}
