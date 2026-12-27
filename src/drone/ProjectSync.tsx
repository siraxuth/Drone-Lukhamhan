'use client';

import { StudioSelect, StudioOption } from '@/studio/StudioSelect';
import { useStudioLocale } from '@/studio/studio-locale';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Cloud, Download, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  getAsset,
  getLocalProjects,
  putLocalProject,
  putAsset,
} from './assets';
import { blueprintSchema, type DroneBlueprint } from './blueprint';
import { cloudFetch, connectCloud } from './cloud';
import type { StudioProject } from '@/studio/project-file';
type Saved = {
  id: string;
  name: string;
  blueprint: DroneBlueprint;
  studio?: StudioProject;
  revision: number;
  cloudRevision?: number;
  dirty?: boolean;
  updatedAt: string;
};
export function ProjectSync({
  localUser,
  blueprint,
  onLoad,
  studio,
  projectId,
  onLoadStudio,
  autoSyncByDefault = false,
  autoSyncStorageKey = 'drone-studio:auto-cloud',
}: {
  localUser?: string;
  blueprint: DroneBlueprint;
  onLoad: (value: DroneBlueprint) => void;
  studio?: StudioProject;
  projectId?: string;
  onLoadStudio?: (project: StudioProject) => void;
  autoSyncByDefault?: boolean;
  autoSyncStorageKey?: string;
}) {
  const t = useStudioLocale();
  const id = projectId ?? blueprint.id;
  const [projects, setProjects] = useState<Saved[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [accountCode, setAccountCode] = useState('');
  const [accountUrl, setAccountUrl] = useState('');
  const [history, setHistory] = useState<
    Array<{ revision: number; createdAt: string }>
  >([]);
  const cloudRevisions = useRef<Record<string, number>>({});
  const abortLink = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const latest = useRef({ blueprint, studio, id });
  latest.current = { blueprint, studio, id };
  const refresh = useCallback(async () => {
    const saved = await getLocalProjects<Saved>();
    setProjects(saved);
    for (const p of saved)
      if (p.cloudRevision !== undefined)
        cloudRevisions.current[p.id] = p.cloudRevision;
  }, []);
  useEffect(() => {
    void refresh().catch(() => setStatus(t("อ่านที่เก็บโปรเจกต์ในเครื่องไม่ได้", "Could not read local project storage")));
    const savedAutoSync = localStorage.getItem(autoSyncStorageKey);
    setAutomatic(savedAutoSync === null ? autoSyncByDefault : savedAutoSync === '1');
    return () => abortLink.current?.abort();
  }, [refresh, autoSyncByDefault, autoSyncStorageKey]);
  const local = useCallback(
    async (dirty = true) => {
      const current = latest.current;
      await putLocalProject({
        id: current.id,
        name: current.studio?.name ?? current.blueprint.name,
        blueprint: current.blueprint,
        studio: current.studio,
        revision: current.blueprint.revision,
        cloudRevision: cloudRevisions.current[current.id],
        dirty,
        updatedAt: new Date().toISOString(),
      });
      await refresh();
    },
    [refresh],
  );
  const upload = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const current = latest.current;
    try {
      await local();
      for (const hash of new Set(
        current.blueprint.modules.flatMap((m) => (m.asset ? [m.asset] : [])),
      )) {
        const asset = await getAsset(hash);
        if (!asset) throw new Error(t("ไม่พบไฟล์โมเดลในเครื่อง", "Local model file missing"));
        const form = new FormData();
        form.set('hash', hash);
        form.set('type', asset.type);
        form.set('name', asset.name);
        form.set('file', new Blob([asset.bytes.slice().buffer]));
        const response = await cloudFetch(localUser, '/api/studio/assets', {
          method: 'POST',
          body: form,
        });
        if (!response.ok)
          throw new Error(
            (await response.json()).error || 'อัปโหลดโมเดลไม่สำเร็จ',
          );
      }
      const response = await cloudFetch(localUser, '/api/studio/projects', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: current.id,
          name: current.studio?.name ?? current.blueprint.name,
          blueprint: current.blueprint,
          studio: current.studio,
          baseRevision: cloudRevisions.current[current.id] ?? null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'ซิงก์ไม่สำเร็จ');
      cloudRevisions.current[result.id] = result.revision;
      await putLocalProject({
        id: result.id,
        name: result.name,
        blueprint: current.blueprint,
        studio: current.studio,
        revision: current.blueprint.revision,
        cloudRevision: result.revision,
        dirty: false,
        updatedAt: new Date().toISOString(),
      });
      await refresh();
      setStatus(
        result.conflict
          ? t("เก็บเป็นสำเนาขัดแย้งแล้ว · เลือกสำเนาจากรายการเพื่อทำงานต่อ", "Saved a conflict copy. Select it from the list to continue.")
          : t("ซิงก์เข้าบัญชีแล้ว", "Synced to your account"),
      );
    } catch (error) {
      setStatus(
        `เก็บในเครื่องแล้ว · ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [local, refresh, localUser]);
  useEffect(() => {
    const timer = setTimeout(() => {
      void local().catch((error) => setStatus(String(error)));
    }, 600);
    return () => clearTimeout(timer);
  }, [blueprint, studio, id, local]);
  useEffect(() => {
    if (!automatic) return;
    const timer = setTimeout(() => {
      if (navigator.onLine) void upload();
    }, 2500);
    const online = () => void upload();
    window.addEventListener('online', online);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', online);
    };
  }, [automatic, blueprint, studio, id, upload]);
  const pull = async () => {
    setBusy(true);
    try {
      const response = await cloudFetch(localUser, '/api/studio/projects');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const localProjects = await getLocalProjects<Saved>();
      for (const p of data.projects as Saved[]) {
        const drone = blueprintSchema.parse(p.blueprint);
        const prior = localProjects.find((v) => v.id === p.id);
        if (
          prior?.dirty &&
          (JSON.stringify(prior.blueprint) !== JSON.stringify(drone) ||
            JSON.stringify(prior.studio) !== JSON.stringify(p.studio))
        )
          await putLocalProject({
            ...prior,
            id: crypto.randomUUID(),
            name: prior.name + ' · งานในเครื่อง',
          });
        for (const hash of new Set(
          drone.modules.flatMap((m) => (m.asset ? [m.asset] : [])),
        )) {
          if (await getAsset(hash)) continue;
          const r = await cloudFetch(localUser, `/api/studio/assets/${hash}`);
          if (!r.ok) throw new Error(t("ดาวน์โหลดโมเดลไม่สำเร็จ", "Could not download model"));
          const info = data.assets?.find(
            (a: { hash: string }) => a.hash === hash,
          );
          await putAsset({
            hash,
            name: info?.name ?? hash,
            type: info?.type ?? 'glb',
            bytes: new Uint8Array(await r.arrayBuffer()),
          });
        }
        await putLocalProject({
          ...p,
          blueprint: drone,
          cloudRevision: p.revision,
          dirty: false,
        });
        cloudRevisions.current[p.id] = p.revision;
      }
      await refresh();
      setStatus(t("โหลดจากบัญชีแล้ว · งานในเครื่องที่ยังไม่ได้ซิงก์เก็บเป็นสำเนา", "Loaded from your account. Unsynced changes were saved as a local copy."));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const loadHistory = async () => {
    try {
      const response = await cloudFetch(localUser,
        `/api/studio/projects/history?project=${encodeURIComponent(id)}`,
      );
      if (!response.ok) throw new Error(t("ยังไม่มีประวัติในบัญชี", "No account history yet"));
      setHistory((await response.json()).revisions);
    } catch (error) {
      setStatus(String(error));
    }
  };
  const restore = async (revision: number) => {
    try {
      await local();
      const response = await cloudFetch(localUser,
        `/api/studio/projects/history?project=${encodeURIComponent(id)}&revision=${revision}`,
      );
      if (!response.ok) throw new Error(t("อ่านประวัติไม่สำเร็จ", "Could not read project history"));
      const record = await response.json();
      const blueprint = blueprintSchema.parse(record.data.blueprint);
      onLoad(blueprint);
      if (record.data.studio) onLoadStudio?.(record.data.studio);
      setStatus(`เปิดสำเนารุ่น ${revision} แล้ว · ซิงก์เพื่อบันทึกเป็นรุ่นใหม่`);
    } catch (error) {
      setStatus(String(error));
    }
  };
  return (
    <section className="space-y-2 squircle-2xl border border-line bg-surface p-3">
      <h3 className="text-sm font-semibold">
        {studio ? t("โปรเจกต์ของฉัน", "My projects") : t("โดรนของฉัน", "My drones")}
      </h3>
      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="outline"
          onClick={() => void local().then(() => setStatus(t("บันทึกในเครื่องแล้ว", "Saved on this device")))}
        >
          <Save />{t("เก็บในเครื่อง", "Save locally")}</Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void upload()}
        >
          <Cloud />{t("ซิงก์", "Sync")}</Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void pull()}
        >
          <Download />{t("จากบัญชี", "From account")}</Button>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={automatic}
          onChange={(e) => {
            setAutomatic(e.target.checked);
            localStorage.setItem(
              autoSyncStorageKey,
              e.target.checked ? '1' : '0',
            );
          }}
        />{t("ซิงก์อัตโนมัติเมื่อออนไลน์", "Sync automatically when connected")}</label>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          if (!window.droneStudioDesktop) {
            window.location.href =
              '/login?next=' + encodeURIComponent(window.location.pathname);
            return;
          }
          abortLink.current?.abort();
          const controller = new AbortController();
          abortLink.current = controller;
          setStatus(t("กำลังเชื่อมบัญชี…", "Connecting account…"));
          void connectCloud(localUser, (code, url) => {
            setAccountCode(code);
            setAccountUrl(url);
          }, controller.signal)
            .then(() => {
              if (controller.signal.aborted) return;
              setStatus(t("เชื่อมบัญชีแล้ว · กดซิงก์ได้เลย", "Account connected. You can sync now."));
              setAccountCode('');
            })
            .catch((error) => { if (!controller.signal.aborted) setStatus(String(error)); });
        }}
      >{t("เชื่อมบัญชีโรงเรียน", "Connect school account")}</Button>
      {accountCode && (
        <p className="break-all text-xs">{t("รหัส", "Code")} <b className="font-mono">{accountCode}</b> {t("· เปิด", "· Open")} {accountUrl}{' '}{t("ในเบราว์เซอร์เพื่ออนุญาต", "in your browser to authorize")}</p>
      )}
      {projects.length > 0 && (
        <StudioSelect
          aria-label={t("โปรเจกต์ที่บันทึก", "Saved projects")}
          className="min-h-9 w-full squircle-xl border border-line bg-canvas px-2 text-xs"
          value=""
          onChange={(e) => {
            const p = projects.find((p) => p.id === e.target.value);
            if (p) {
              onLoad(p.blueprint);
              if (p.studio) onLoadStudio?.(p.studio);
            }
          }}
        >
          <StudioOption value="">{t("เลือกงานที่บันทึกไว้…", "Choose a saved project…")}</StudioOption>
          {projects.map((p) => (
            <StudioOption key={p.id} value={p.id}>
              {p.name}
            </StudioOption>
          ))}
        </StudioSelect>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void loadHistory()}
        >{t("ประวัติในบัญชี", "Account history")}</Button>
        {history.length > 0 && (
          <StudioSelect
            aria-label={t("เปิดรุ่นก่อนหน้า", "Open previous version")}
            className="min-h-9 min-w-0 flex-1 squircle-xl border border-line bg-canvas px-2 text-xs"
            value=""
            onChange={(e) => void restore(Number(e.target.value))}
          >
            <StudioOption value="">{t("เลือกรุ่นที่จะเปิด…", "Choose a version…")}</StudioOption>
            {history.map((v) => (
              <StudioOption key={v.revision} value={v.revision}>{t("รุ่น", "Version")} {v.revision} · {new Date(v.createdAt).toLocaleString()}
              </StudioOption>
            ))}
          </StudioSelect>
        )}
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {status || 'เก็บในเครื่องก่อนเสมอ · ซิงก์ด้วยบัญชีโรงเรียนเมื่อออนไลน์'}
      </p>
    </section>
  );
}
