'use client';

import { useEffect, useRef, useState } from 'react';
import { Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { holdSerial, openSerialMonitor, type Port } from './serial';

const KEEP = 20_000;

/** Text printed by the sketch. It lets go of the port while uploading or tuning, then reconnects. */
export function SerialMonitor({ port, paused }: { port: Port | null; paused: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const log = useRef<HTMLPreElement>(null);
  // The previous session must finish closing before the same port is opened again.
  const closed = useRef<Promise<void>>(Promise.resolve());
  const path = port?.getPath?.() ?? port;

  useEffect(() => {
    if (!open || !port || paused) return;
    let stopped = false;
    setError('');
    const session = closed.current.then(async () => stopped ? null : openSerialMonitor(port,
      chunk => setText(previous => (previous + chunk).slice(-KEEP)), setError))
      .catch((failure: Error) => { if (!stopped) setError(`เปิดพอร์ตไม่ได้ · ปิดโปรแกรมอื่นที่ใช้พอร์ตนี้ แล้วลองใหม่ (${failure.message})`); return null; });
    const stop = () => {
      stopped = true;
      closed.current = session.then(opened => opened?.close());
      return closed.current;
    };
    const release = holdSerial(stop);
    return () => { release(); void stop(); };
  // The native port object is recreated on every port scan; its path is what identifies it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, path, paused, attempt]);

  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [text, open]);

  return <div className="grid gap-2 border-t border-line pt-2">
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant={open ? 'default' : 'outline'} disabled={!port && !open} aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <Terminal aria-hidden /> {open ? 'ปิด Serial Monitor' : 'เปิด Serial Monitor'}
      </Button>
      {open && <Button type="button" variant="ghost" onClick={() => setText('')}>ล้างข้อความ</Button>}
      {open && error && <Button type="button" variant="ghost" onClick={() => setAttempt(value => value + 1)}>ลองใหม่</Button>}
    </div>
    {open && <>
      <p className="text-xs text-muted-foreground" role="status">{error || (paused ? 'พักไว้ระหว่างใช้พอร์ต' : !port ? 'ยังไม่ได้เลือกพอร์ต' : 'ความเร็ว 9600 · RC waiting / RC key=0 คือสถานะรีโมต ไม่ใช่ error')}</p>
      <pre ref={log} role="log" aria-label="Serial Monitor" className="h-48 overflow-auto whitespace-pre-wrap break-all squircle-xl border border-line bg-neutral-950 p-3 font-mono text-xs leading-5 text-emerald-300">{text}</pre>
    </>}
  </div>;
}
