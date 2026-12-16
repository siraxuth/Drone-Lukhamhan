import { useId } from 'react';

const signals = [
  [32, 105, 'blue', 3], [92, 140, 'blue', 4], [144, 74, 'aqua', 3],
  [191, 171, 'violet', 5], [246, 94, 'aqua', 4], [303, 128, 'blue', 3],
  [359, 77, 'amber', 4], [411, 146, 'red', 5], [471, 96, 'violet', 3],
  [532, 115, 'blue', 4], [585, 165, 'aqua', 5], [641, 81, 'violet', 3],
  [705, 123, 'blue', 4], [768, 72, 'amber', 3], [831, 151, 'red', 5],
  [888, 108, 'violet', 4], [949, 80, 'aqua', 3], [1012, 135, 'blue', 4],
  [1071, 176, 'violet', 5], [1138, 95, 'red', 4],
  [1193, 126, 'amber', 4], [1251, 69, 'aqua', 3],
] as const;

export function SignalCanopy() {
  const id = useId();
  const edge = `${id}-edge`;
  const beam = `${id}-beam`;
  return (
    <svg data-docs-canopy aria-hidden="true" focusable="false" className="docs-canopy"
      viewBox="0 0 1280 256" preserveAspectRatio="xMidYMin slice" fill="none">
      <defs>
        <linearGradient id={edge} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--club-aqua)" />
          <stop offset="29%" stopColor="var(--brand-blue)" />
          <stop offset="60%" stopColor="var(--club-violet)" />
          <stop offset="83%" stopColor="var(--brand-red)" />
          <stop offset="100%" stopColor="var(--club-amber)" />
        </linearGradient>
        <linearGradient id={beam} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="var(--club-aqua)" stopOpacity=".42" />
          <stop offset="60%" stopColor="var(--club-violet)" stopOpacity=".14" />
          <stop offset="100%" stopColor="var(--brand-red)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M0 0h1280v54c-151-10-224-37-366-5S697 82 549 46 329 42 203 68 58 71 0 48Z"
        fill={`url(#${beam})`} />
      <path d="M-20 27c132 52 228 8 323-4 79-10 143 11 239 28 189 34 288-45 461-31 103 8 173 40 297 25"
        stroke={`url(#${edge})`} strokeWidth="2.5" opacity=".56" />
      <path d="M-20 51c138 32 209 25 343-4 108-24 164 36 277 32 144-4 267-63 409-31 100 22 198 32 291 21"
        stroke={`url(#${edge})`} strokeWidth="1" opacity=".42" />
      {signals.map(([x, y, color, size], index) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <g className="docs-canopy-signal" data-signal-color={color} style={{ animationDelay: `${(index % 6) * 78}ms` }}>
            <path d={`M0 ${-y}V-10`} stroke="currentColor" strokeWidth="1" opacity=".28" />
            <circle r={size * 2.7} fill="currentColor" opacity=".1" />
            <path d="M0-7Q2-2 6 0Q2 2 0 7Q-2 2-6 0Q-2-2 0-7Z"
              transform={`scale(${size / 4})`} fill="currentColor" opacity=".8" />
            <circle cx={size * 3.4} cy={size * 4.1} r="1.5" fill="currentColor" opacity=".46" />
          </g>
        </g>
      ))}
    </svg>
  );
}
