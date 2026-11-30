'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
export function RescuePhoto({
  image,
  title,
  result,
  close,
}: {
  image: string;
  title: string;
  result: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const name = title + '.jpg';
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function share() {
    try {
      const bytes = Uint8Array.from(atob(image.slice(image.indexOf(',') + 1)), (c) => c.charCodeAt(0));
      const file = new File([bytes], name, { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title });
      else setMessage('อุปกรณ์นี้แชร์ไฟล์โดยตรงไม่ได้ เลือกบันทึกภาพเพื่อนำไปแชร์');
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setMessage('แชร์ภาพไม่ได้ สามารถบันทึกไฟล์ได้ด้านล่าง');
    }
  }
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      aria-label="ภาพถ่ายภารกิจ"
      className="m-auto w-[min(92vw,48rem)] squircle-2xl bg-surface p-4 text-foreground backdrop:bg-emphasis/60"
    >
      <h2 className="font-bold">{title}</h2>
      <img src={image} alt={title} className="my-3 max-h-[58svh] w-full object-contain" />
      <p>{result}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={share}>แชร์ภาพ</Button>
        <a download={name} href={image} className="underline">
          บันทึกภาพ
        </a>
        <Button variant="outline" onClick={close}>
          ปิด · K8
        </Button>
      </div>
      <p role="status">{message}</p>
    </dialog>
  );
}
