'use client';

import dynamic from 'next/dynamic';
import type { RefObject } from 'react';
import { fittedModules, modules } from '@/rescue/airframe';
import { firstFirmwareStep, type Career, type CareerAction } from '@/rescue/career';
import { RescueBenchSkeleton } from './RescueBenchLayout';
import { RescueFirmware } from './RescueFirmware';
import type { ManualStick } from './environment';

const Assembly = dynamic(() => import('./RescueAssembly').then(module => module.Assembly), {
  ssr: false,
  loading: RescueBenchSkeleton,
});

export function RescueWorkshop({ career, record, connected, axes }: {
  career: Career;
  record: (action: CareerAction) => boolean;
  connected: boolean;
  axes: RefObject<ManualStick>;
}) {
  if (fittedModules(career.mounts).length < modules.length) {
    return (
      <section aria-label="โรงประกอบ" className="min-w-0">
        <h2 className="font-bold">ประกอบโดรนกู้ภัยก่อนบิน</h2>
        <Assembly mounted={career.mounts} onFit={socket => record({ kind: 'mount', socket })} />
      </section>
    );
  }

  const step = Math.max(firstFirmwareStep, career.step);
  return <RescueFirmware step={step} advance={() => record({ kind: 'training', step })} connected={connected} axes={axes} />;
}
