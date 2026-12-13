'use client';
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
  blueprint,
  onLoad,
  studio,
  projectId,
  onLoadStudio,
  autoSyncByDefault = false,
  autoSyncStorageKey = 'drone-studio:auto-cloud',
}: {
  blueprint: DroneBlueprint;
  onLoad: (value: DroneBlueprint) => void;
  studio?: StudioProject;
  projectId?: string;
  onLoadStudio?: (project: StudioProject) => void;
  autoSyncByDefault?: boolean;
  autoSyncStorageKey?: string;
}) {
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
    void refresh().catch(() => setStatus('อ่านที่เก็บโปรเจกต์ในเครื่องไม่ได้'));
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
        if (!asset) throw new Error('ไม่พบไฟล์โมเดลในเครื่อง');
        const form = new FormData();
        form.set('hash', hash);
        form.set('type', asset.type);
        form.set('name', asset.name);
        form.set('file', new Blob([asset.bytes.slice().buffer]));
        const response = await cloudFetch('/api/studio/assets', {
          method: 'POST',
          body: form,
        });
        if (!response.ok)
          throw new Error(
            (await response.json()).error || 'อัปโหลดโมเดลไม่สำเร็จ',
          );
      }
      const response = await cloudFetch('/api/studio/projects', {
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
          ? 'เก็บเป็นสำเนาขัดแย้งแล้ว · เลือกสำเนาจากรายการเพื่อทำงานต่อ'
          : 'ซิงก์เข้าบัญชีแล้ว',
      );
    } catch (error) {
      setStatus(
        `เก็บในเครื่องแล้ว · ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [local, refresh]);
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
      const response = await cloudFetch('/api/studio/projects');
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
          const r = await cloudFetch(`/api/studio/assets/${hash}`);
          if (!r.ok) throw new Error('ดาวน์โหลดโมเดลไม่สำเร็จ');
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
      setStatus('โหลดจากบัญชีแล้ว · งานในเครื่องที่ยังไม่ได้ซิงก์เก็บเป็นสำเนา');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const loadHistory = async () => {
    try {
      const response = await cloudFetch(
        `/api/studio/projects/history?project=${encodeURIComponent(id)}`,
      );
      if (!response.ok) throw new Error('ยังไม่มีประวัติในบัญชี');
      setHistory((await response.json()).revisions);
    } catch (error) {
      setStatus(String(error));
    }
  };
  const restore = async (revision: number) => {
    try {
      await local();
      const response = await cloudFetch(
        `/api/studio/projects/history?project=${encodeURIComponent(id)}&revision=${revision}`,
      );
      if (!response.ok) throw new Error('อ่านประวัติไม่สำเร็จ');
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
        {studio ? 'โปรเจกต์ของฉัน' : 'โดรนของฉัน'}
      </h3>
      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="outline"
          onClick={() => void local().then(() => setStatus('บันทึกในเครื่องแล้ว'))}
        >
          <Save />
          เก็บในเครื่อง
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void upload()}
        >
          <Cloud />
          ซิงก์
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void pull()}
        >
          <Download />
          จากบัญชี
        </Button>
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
        />
        ซิงก์อัตโนมัติเมื่อออนไลน์
      </label>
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
          abortLink.current = new AbortController();
          setStatus('กำลังเชื่อมบัญชี…');
          void connectCloud((code, url) => {
            setAccountCode(code);
            setAccountUrl(url);
          }, abortLink.current.signal)
            .then(() => {
              setStatus('เชื่อมบัญชีแล้ว · กดซิงก์ได้เลย');
              setAccountCode('');
            })
            .catch((error) => setStatus(String(error)));
        }}
      >
        เชื่อมบัญชีโรงเรียน
      </Button>
      {accountCode && (
        <p className="break-all text-xs">
          รหัส <b className="font-mono">{accountCode}</b> · เปิด {accountUrl}{' '}
          ในเบราว์เซอร์เพื่ออนุญาต
        </p>
      )}
      {projects.length > 0 && (
        <select
          aria-label="โปรเจกต์ที่บันทึก"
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
          <option value="">เลือกงานที่บันทึกไว้…</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void loadHistory()}
        >
          ประวัติในบัญชี
        </Button>
        {history.length > 0 && (
          <select
            aria-label="เปิดรุ่นก่อนหน้า"
            className="min-h-9 min-w-0 flex-1 squircle-xl border border-line bg-canvas px-2 text-xs"
            value=""
            onChange={(e) => void restore(Number(e.target.value))}
          >
            <option value="">เลือกรุ่นที่จะเปิด…</option>
            {history.map((v) => (
              <option key={v.revision} value={v.revision}>
                รุ่น {v.revision} · {new Date(v.createdAt).toLocaleString()}
              </option>
            ))}
          </select>
        )}
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {status || 'เก็บในเครื่องก่อนเสมอ · ซิงก์ด้วยบัญชีโรงเรียนเมื่อออนไลน์'}
      </p>
    </section>
  );
}
