'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  blueprintSchema,
  rcsaBlueprint,
  type DroneBlueprint,
} from './blueprint';
const key = 'drone-studio:blueprint';
export function readActiveBlueprint(): DroneBlueprint {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return blueprintSchema.parse(JSON.parse(saved));
  } catch {}
  const blueprint = rcsaBlueprint(crypto.randomUUID());
  try {
    localStorage.setItem(key, JSON.stringify(blueprint));
  } catch {}
  return blueprint;
}
export function saveActiveBlueprint(blueprint: DroneBlueprint) {
  const valid = blueprintSchema.parse(blueprint);
  localStorage.setItem(key, JSON.stringify(valid));
  window.dispatchEvent(new Event('drone:blueprint'));
  return valid;
}
export function useBlueprint() {
  const [blueprint, setBlueprint] = useState<DroneBlueprint>(rcsaBlueprint);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => {
      if (!active) return;
      setBlueprint(readActiveBlueprint());
      setReady(true);
    };
    void (async () => {
      if ('__TAURI__' in window) {
        await import('@/studio/tauri-bridge');
        await window.droneStudioDesktop?.restoreStorage();
      }
      load();
    })().catch(() => load());
    window.addEventListener('drone:blueprint', load);
    window.addEventListener('storage', load);
    return () => {
      active = false;
      window.removeEventListener('drone:blueprint', load);
      window.removeEventListener('storage', load);
    };
  }, []);
  const update = useCallback((next: DroneBlueprint) => {
    setBlueprint(saveActiveBlueprint({ ...next, revision: next.revision + 1 }));
  }, []);
  return { blueprint, update, ready };
}
