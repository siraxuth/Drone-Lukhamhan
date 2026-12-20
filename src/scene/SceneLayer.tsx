'use client';

import dynamic from 'next/dynamic';
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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

export function SceneLayer() {
  const [quality, setQuality] = useState<Quality>('off');
  const [ready, setReady] = useState(false);
  const failed = useRef(false);

  const height = useStoryHeight();
  const enabled = height > 0;
  useEffect(() => {
    if (!enabled) {
      setQuality('off');
      setReady(false);
    } else if (!failed.current) {
      setQuality(detectQuality());
    }
  }, [enabled]);

  useEffect(() => {
    if (ready) document.documentElement.dataset.scene3d = 'on';
    return () => { delete document.documentElement.dataset.scene3d; };
  }, [ready]);

  const markReady = useCallback(() => setReady(true), []);
  const fallBack = useCallback(() => {
    failed.current = true;
    setReady(false);
    setQuality('off');
  }, []);

  return quality === 'off' ? null : (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[1]" style={{ height }} data-landing-scene aria-hidden="true">
      <SceneFallback onFail={fallBack}>
        <Drone3D quality={quality} onFail={fallBack} onReady={markReady} />
      </SceneFallback>
    </div>
  );
}
