'use client';

import { useEffect, useState } from 'react';

// Browser chrome changes the visible height during a swipe. Multiplying that
// delta by every story beat moves all following sections under the reader.
export function useStoryHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    const touch = matchMedia('(pointer: coarse)');
    let width = innerWidth;
    let stableHeight = innerHeight;
    const sync = () => {
      if (!touch.matches || width !== innerWidth) {
        width = innerWidth;
        stableHeight = innerHeight;
      }
      setHeight(motion.matches && stableHeight >= 680 ? stableHeight : 0);
    };
    sync();
    motion.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    return () => {
      motion.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);
  return height;
}
