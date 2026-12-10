'use client';
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { Wrench } from 'lucide-react';
import { PartsLab } from './PartsLab';
import { Header } from '@/sections/Header';
import { Button } from '@/components/ui/button';
const Designer = dynamic(
  () => import('@/drone/DroneDesigner').then((m) => m.DroneDesigner),
  { ssr: false },
);
export function PartsWorkspace() {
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
      <Header autoHide />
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
