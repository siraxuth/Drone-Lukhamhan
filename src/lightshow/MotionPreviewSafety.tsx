import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { SafetyReport } from './SafetyReport';
import { control } from './Timeline';
import type { Finding, inspectShow, ShowProject } from './project';

export function MotionPreviewSafety({ project, start, end, onLocate, onResult }: {
  project: ShowProject;
  start: number;
  end: number;
  onLocate: (finding: Finding) => void;
  onResult: (value: { project: ShowProject; report: Awaited<ReturnType<typeof inspectShow>> }) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState<{
    project: ShowProject; start: number; end: number; attempt: number;
    report: Awaited<ReturnType<typeof inspectShow>> | null;
  }>();
  const current = checked?.project === project && checked.start === start && checked.end === end && checked.attempt === attempt
    ? checked : undefined;

  useEffect(() => {
    if (!attempt) return;
    let worker: Worker | undefined;
    let active = true;
    function finish(report: Awaited<ReturnType<typeof inspectShow>> | null) {
      if (!active) return;
      setChecked({ project, start, end, attempt, report });
      if (report) onResult({ project, report });
      worker?.terminate();
    }
    // Let the user finish changing adjacent settings before checking the new preview.
    const timer = setTimeout(() => {
      try {
        worker = new Worker(new URL('./safety.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = event => finish(event.data);
        worker.onerror = () => finish(null);
        worker.postMessage({ ...project, start, end });
      } catch {
        finish(null);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [attempt, project, start, end, onResult]);

  return <section className="grid gap-2 border-t border-line pt-2" aria-label="ตรวจความปลอดภัยของตัวอย่าง Motion">
    {current?.report ? <>
      <p className="text-xs text-muted-foreground">ตรวจตัวอย่างเฟรม {start}–{end} รวมช่วงเข้าและออกจากเอฟเฟกต์ที่อยู่ในฉาก</p>
      <SafetyReport project={project} report={current.report} onLocate={onLocate} />
    </> : attempt && !current ? <p role="status" className="text-xs text-muted-foreground">กำลังตรวจตัวอย่างเฟรม {start}–{end}…</p>
      : <button type="button" className={control + ' justify-self-start'} onClick={() => setAttempt(value => value + 1)}>
        <ShieldCheck size={14} aria-hidden />{current ? 'ลองตรวจตัวอย่างอีกครั้ง' : 'ตรวจความปลอดภัยของตัวอย่าง'}
      </button>}
    {current && !current.report && <p role="status" className="text-xs text-muted-foreground">ตรวจตัวอย่างไม่สำเร็จ</p>}
  </section>;
}
