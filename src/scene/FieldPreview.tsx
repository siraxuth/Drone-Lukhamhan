'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useCallback, useContext, useState } from 'react';
import type { SceneSpec } from '@/field/SceneObjects';
import { LandingQuality, SceneFallback } from './SceneLayer';

const Course = dynamic(() => import('./LandingCourse'), { ssr: false });

export function FieldPreview({ spec }: { spec: SceneSpec }) {
  const quality = useContext(LandingQuality);
  const [failed, setFailed] = useState(false);
  const [painted, setPainted] = useState(false);
  const enabled = quality !== 'off' && !failed;
  const ready = enabled && painted;
  const onReady = useCallback(() => setPainted(true), []);
  const onFail = useCallback(() => setFailed(true), []);
  const onReset = useCallback(() => setPainted(false), []);

  return (
    <div className="field-preview squircle-2xl" data-enabled={enabled || undefined} data-ready={ready || undefined}>
      {!ready && (
        <Image src="/landing/simulator-3d.webp" fill sizes="(min-width: 1024px) 52vw, 95vw"
          alt="สนามจำลอง 3 มิติ มีโดรน แท่นสีเขียว และห่วงฝึกบินสี่ช่อง" />
      )}
      {enabled && (
        <SceneFallback onFail={onFail}>
          <Course spec={spec} quality={quality} onReady={onReady} onReset={onReset} onFail={onFail} />
        </SceneFallback>
      )}
    </div>
  );
}
