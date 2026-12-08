'use client';

import { useEffect } from 'react';

export function TauriDesktopRuntime() {
  useEffect(() => {
    if ('__TAURI__' in window) void import('./tauri-bridge');
  }, []);
  return null;
}
