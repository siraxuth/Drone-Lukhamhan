import { ArrowDown, ArrowDownRight, ArrowLeftRight, ArrowUp, MoveHorizontal } from 'lucide-react';
import type { CameraPractice } from './Viewport';
import styles from './CameraGesturePreview.module.css';

const gestures = {
  introOrbit: { icon: ArrowDownRight, path: styles.diagonal, twoFingers: true },
  orbitSide: { icon: ArrowLeftRight, path: styles.horizontal, twoFingers: true },
  orbitUp: { icon: ArrowDown, path: styles.down, twoFingers: true },
  panCamera: { icon: ArrowLeftRight, path: styles.horizontal, twoFingers: false },
} as const;

const dot = 'absolute size-3 rounded-full border-2 border-brand-blue bg-surface';

export function CameraGesturePreview({ action }: { action: CameraPractice }) {
  if (action === 'zoomCamera') return <div aria-hidden="true" className="relative grid h-12 place-items-center squircle-xl bg-surface-2">
    <div className="relative grid size-full place-items-center [@media(pointer:coarse)]:hidden">
      <ArrowUp size={27} />
      <span className={dot + ' ' + styles.up} />
    </div>
    <div className="relative hidden size-full place-items-center [@media(pointer:coarse)]:grid">
      <MoveHorizontal size={38} />
      <span className={dot + ' ' + styles.pinchLeft} />
      <span className={dot + ' ' + styles.pinchRight} />
    </div>
  </div>;
  const { icon: Arrow, path, twoFingers } = gestures[action];
  return <div aria-hidden="true" className="relative grid h-12 place-items-center squircle-xl bg-surface-2">
    <Arrow size={26} />
    <span className={'absolute grid size-3 place-items-center ' + path}>
      <span className={dot} />
      {twoFingers && <span className={dot + ' left-3.5 hidden [@media(pointer:coarse)]:block'} />}
    </span>
  </div>;
}
