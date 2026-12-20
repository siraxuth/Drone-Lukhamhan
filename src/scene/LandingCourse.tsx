'use client';

import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF, useTexture } from '@react-three/drei';
import { MathUtils, type Group } from 'three';
import { DRACO_DECODER_PATH, FLIGHT_MODEL, FIELD_MAT_LOW } from '@/lib/drone-assets';
import type { Quality } from './quality';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { FlightAirframe, Mat, Platforms, Takeoff } from '@/field/Field3D';
import { PlainMat, SceneLayer3D, type SceneSpec } from '@/field/SceneObjects';
import { FIELD } from '@/field/layout';
import { useDarkTheme } from './paint';

type Props = {
  spec: SceneSpec;
  quality: Exclude<Quality, 'off'>;
  onReady: () => void;
  onReset: () => void;
  onFail: () => void;
};

function Course({ spec, quality, onReady, onReset, onFail }: Props) {
  const warm = useRef(false);
  const firstPaint = useRef(0);
  const practice = useRef<Group>(null);
  const competition = useRef<Group>(null);
  const drone = useRef<Group>(null);
  const progress = useRef(0);
  const { gl, invalidate } = useThree();
  useEffect(() => {
    const canvas = gl.domElement;
    const host = canvas.closest('.field-preview')!;
    const section = host.closest('section')!;
    const update = ({ progress: value }: ScrollTrigger) => {
      progress.current = value;
      host.toggleAttribute('data-competition-view', value >= .69);
      invalidate();
    };
    const trigger = ScrollTrigger.create({
      trigger: section, start: 'top 20%', end: 'bottom 90%', onUpdate: update, onRefresh: update,
    });
    canvas.addEventListener('webglcontextlost', onFail);
    invalidate();
    return () => {
      cancelAnimationFrame(firstPaint.current);
      firstPaint.current = 0;
      onReset();
      trigger.kill();
      host.removeAttribute('data-competition-view');
      canvas.removeEventListener('webglcontextlost', onFail);
    };
  }, [gl, invalidate, onReset, onFail]);

  useFrame(({ camera, size }) => {
    // Draw both layouts behind the poster once to upload buffers and compile
    // materials, then present the actual scroll position on the next frame.
    const warming = !warm.current;
    const t = warming ? 1 : progress.current;
    const expand = MathUtils.smoothstep(t, .54, .84);
    // Fit the projected corners of the square at every camera angle.
    const angle = .98 - .66 * t;
    const elevation = .49 + .16 * t;
    const span = FIELD.size * (Math.cos(angle) + Math.sin(angle));
    camera.zoom = (.83 + .14 * expand) * Math.min(size.width, size.height / Math.sin(elevation)) / span;
    camera.position.set(14 * Math.sin(angle), 14 * Math.tan(elevation), 14 * Math.cos(angle));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    // Both courses use metres and share the same launch pad at the origin.
    practice.current!.visible = warming || expand < 1;
    practice.current!.scale.y = warming ? 1 : Math.max(.001, 1 - expand);
    competition.current!.visible = expand > 0;
    competition.current!.scale.set(Math.sqrt(expand), expand, Math.sqrt(expand));
    const leg = Math.min(4, t / .54 * 4);
    drone.current!.position.set(
      2 * MathUtils.clamp(Math.min(leg - 1, 4 - leg), 0, 1),
      1.05 + expand,
      -2 * MathUtils.clamp(Math.min(leg, 3 - leg), 0, 1),
    );
    if (warming) {
      warm.current = true;
      invalidate();
    } else if (!firstPaint.current) {
      firstPaint.current = requestAnimationFrame(onReady);
    }
  });

  return (
    <>
      <group ref={practice}>
        <PlainMat pattern={spec.pattern} low />
        <Takeoff color="green" hoop={false} />
        <SceneLayer3D spec={spec} popped={[]} />
      </group>
      <group ref={competition} position-y={.008}>
        <Mat low />
        <Platforms />
        <Takeoff color="green" />
      </group>
      <group ref={drone}><FlightAirframe url={FLIGHT_MODEL[quality]} /></group>
    </>
  );
}

export default function LandingCourse(props: Props) {
  const dark = useDarkTheme();
  useEffect(() => {
    useGLTF.preload(FLIGHT_MODEL[props.quality], DRACO_DECODER_PATH);
    useTexture.preload(FIELD_MAT_LOW);
  }, [props.quality]);
  return (
    <div className="field-canvas" aria-hidden>
      <Canvas orthographic frameloop="demand" dpr={[1, props.quality === 'low' ? 2 : 1.5]} camera={{ near: .1, far: 60 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}>
        <ambientLight intensity={dark ? .85 : 1.15} />
        <hemisphereLight args={['#dbe7ff', '#202530', .95]} />
        <directionalLight position={[5, 9, 6]} intensity={dark ? 1.6 : 2.2} />
        <Course {...props} />
      </Canvas>
    </div>
  );
}
