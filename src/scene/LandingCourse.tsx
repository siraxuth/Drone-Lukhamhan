'use client';

import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MathUtils, type Group } from 'three';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DroneModel, Mat, Platforms, Takeoff } from '@/field/Field3D';
import { PlainMat, SceneLayer3D, type SceneSpec } from '@/field/SceneObjects';
import { FIELD } from '@/field/layout';
import { useDarkTheme } from './paint';

type Props = { spec: SceneSpec; onReady: () => void; onFail: () => void };

function Course({ spec, onReady, onFail }: Props) {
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
    onReady();
    return () => {
      trigger.kill();
      host.removeAttribute('data-competition-view');
      canvas.removeEventListener('webglcontextlost', onFail);
    };
  }, [gl, invalidate, onReady, onFail]);

  useFrame(({ camera, size }) => {
    const t = progress.current;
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
    practice.current!.visible = expand < 1;
    practice.current!.scale.y = Math.max(.001, 1 - expand);
    competition.current!.visible = expand > 0;
    competition.current!.scale.set(Math.sqrt(expand), expand, Math.sqrt(expand));
    const leg = Math.min(4, t / .54 * 4);
    drone.current!.position.set(
      2 * MathUtils.clamp(Math.min(leg - 1, 4 - leg), 0, 1),
      1.05 + expand,
      -2 * MathUtils.clamp(Math.min(leg, 3 - leg), 0, 1),
    );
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
      <group ref={drone}><DroneModel low /></group>
    </>
  );
}

export default function LandingCourse(props: Props) {
  const dark = useDarkTheme();
  return (
    <div className="field-canvas" aria-hidden>
      <Canvas orthographic frameloop="demand" dpr={[1, 1.5]} camera={{ near: .1, far: 60 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}>
        <ambientLight intensity={dark ? .85 : 1.15} />
        <hemisphereLight args={['#dbe7ff', '#202530', .95]} />
        <directionalLight position={[5, 9, 6]} intensity={dark ? 1.6 : 2.2} />
        <Course {...props} />
      </Canvas>
    </div>
  );
}
