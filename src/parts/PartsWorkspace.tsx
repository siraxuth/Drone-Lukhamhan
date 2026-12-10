'use client';
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { Wrench } from 'lucide-react';
import { PartsLab } from './PartsLab';
import { Header } from '@/sections/Header';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
const Designer = dynamic(
  () => import('@/drone/DroneDesigner').then((m) => m.DroneDesigner),
  { ssr: false },
);
export function PartsWorkspace({ desktop = false }: { desktop?: boolean }) {
  const [design, setDesign] = useState(false);
  useEffect(() => {
    setDesign(
      new URLSearchParams(window.location.search).get('mode') === 'custom',
    );
  }, []);
  return design ? (
    <Designer onBack={() => setDesign(false)} />
  ) : (
    <>
      {!desktop && <Header autoHide />}
      {desktop && (
        <nav
          aria-label="หน้าในแอป"
          className="fixed right-3 top-3 z-40 flex gap-1 squircle-xl border border-line bg-surface p-1 text-sm"
        >
          <Link className="px-3 py-2" href="/studio">
            Studio
          </Link>
          <Link className="px-3 py-2" href="/simulator">
            Simulator
          </Link>
          <Link className="px-3 py-2" href="/docs">
            คู่มือ
          </Link>
        </nav>
      )}
      <PartsLab />
      <Button
        className="fixed bottom-5 left-5 z-40 shadow-lg"
        onClick={() => setDesign(true)}
      >
        <Wrench />
        แต่งโดรนของฉัน
      </Button>
    </>
  );
}
