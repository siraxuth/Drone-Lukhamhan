'use client';

import dynamic from 'next/dynamic';
import { preload } from 'react-dom';
import { DRACO_DECODER_PATH, FIELD_MAT_LOW, FLIGHT_MODEL } from '@/lib/drone-assets';
import { Component, createContext, useCallback, useEffect, useState, type ReactNode } from 'react';
import { detectQuality, type Quality } from './quality';
import { useStoryHeight } from './useStoryHeight';

const Drone3D = dynamic(() => import('./Drone3D'), { ssr: false });

export class SceneFallback extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFail();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// The hero and the field share one capability check, model URL and loader cache.
export const LandingQuality = createContext<Quality>('off');

function preloadScene(url: string) {
  const fetchOptions = { as: 'fetch', crossOrigin: 'anonymous' } as const;
  preload(url, fetchOptions);
  const decoder = typeof WebAssembly === 'object'
    ? ['draco_wasm_wrapper.js', 'draco_decoder.wasm']
    : ['draco_decoder.js'];
  for (const file of decoder) preload(DRACO_DECODER_PATH + file, fetchOptions);
  preload(FIELD_MAT_LOW, { as: 'image', crossOrigin: 'anonymous', fetchPriority: 'low' });
}

export function SceneLayer({ children }: { children: ReactNode }) {
  const [quality, setQuality] = useState<Quality>('off');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const height = useStoryHeight();
  const enabled = height > 0;
  useEffect(() => {
    if (!enabled) {
      setQuality('off');
      setReady(false);
    } else {
      const tier = detectQuality();
      if (tier !== 'off') preloadScene(FLIGHT_MODEL[tier]);
      setQuality(tier);
    }
  }, [enabled]);

  useEffect(() => {
    if (ready) document.documentElement.dataset.scene3d = 'on';
    return () => { delete document.documentElement.dataset.scene3d; };
  }, [ready]);

  const markReady = useCallback(() => setReady(true), []);
  const fallBack = useCallback(() => {
    setFailed(true);
    setReady(false);
  }, []);

  return (
    <LandingQuality.Provider value={quality}>
      {quality !== 'off' && !failed && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[1] overflow-hidden" style={{ height }} data-landing-scene aria-hidden="true">
          <SceneFallback onFail={fallBack}>
            <Drone3D height={height} quality={quality} onFail={fallBack} onReady={markReady} />
          </SceneFallback>
        </div>
      )}
      {children}
    </LandingQuality.Provider>
  );
}
