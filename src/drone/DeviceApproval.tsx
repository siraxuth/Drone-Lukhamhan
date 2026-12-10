'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
export function DeviceApproval({
  code,
  email,
}: {
  code: string;
  email: string;
}) {
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  return (
    <main className="mx-auto mt-24 max-w-xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">เชื่อมบัญชีโรงเรียนกับ Drone Studio</h1>
      <p>{email}</p>
      <p>ตรวจว่ารหัสในแอปตรงกับรหัสนี้ก่อนอนุญาตให้แอปซิงก์โปรเจกต์และโมเดลส่วนตัว</p>
      <code className="block squircle-2xl border border-line p-5 text-center text-3xl tracking-widest">
        {code}
      </code>
      <Button
        disabled={done || !/^[A-F0-9]{10}$/.test(code)}
        onClick={async () => {
          const r = await fetch('/api/studio/connect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'approve', code }),
          });
          const result = await r.json();
          if (r.ok) {
            setDone(true);
            setMessage('เชื่อมแล้ว · กลับไปที่แอปได้เลย');
          } else setMessage(result.error);
        }}
      >
        อนุญาตแอปเครื่องนี้
      </Button>
      <p role="status">{message}</p>
    </main>
  );
}
