'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SceneSpec } from '@/field/SceneObjects';
import { SceneFallback } from './SceneLayer';
import { detectQuality } from './quality';

const Course = dynamic(() => import('./LandingCourse'), { ssr: false });

export function FieldPreview({ spec }: { spec: SceneSpec }) {
  const host = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onFail = useCallback(() => { setReady(false); setEnabled(false); }, []);

  useEffect(() => {
    const el = host.current!;
    const media = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 680px)');
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || !media.matches) return;
      near.disconnect();
      setEnabled(detectQuality() !== 'off');
    }, { rootMargin: '100% 0px' });
    const sync = () => {
      if (media.matches) near.observe(el);
      else { near.disconnect(); onFail(); }
    };
    sync();
    media.addEventListener('change', sync);
    return () => { near.disconnect(); media.removeEventListener('change', sync); };
  }, [onFail]);

  return (
    <div ref={host} className="field-preview squircle-2xl" data-ready={ready || undefined}>
      <Image src="/landing/simulator-3d.webp" fill sizes="(min-width: 1024px) 52vw, 95vw"
        alt="สนามจำลอง 3 มิติ มีโดรน แท่นสีเขียว และห่วงฝึกบินสี่ช่อง" />
      {enabled && (
        <SceneFallback onFail={onFail}>
          <Course spec={spec} onReady={onReady} onFail={onFail} />
        </SceneFallback>
      )}
    </div>
  );
}
