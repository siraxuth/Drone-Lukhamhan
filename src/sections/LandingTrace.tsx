import { StarField } from './StarField';
import { useId, type ReactNode } from 'react';

const traces = {
  orbit: {
    primary: 'M806 25C565 20 604 224 327 250S72 337-12 412',
    secondary: 'M814 77C621 55 588 254 362 277S150 342 77 419',
    stars: [[691, 49, 10], [539, 174, 7], [440, 235, 11], [243, 275, 6], [105, 351, 9]],
  },
  course: {
    primary: 'M808 60H669l-68 63H493l-77 90H294l-68 66H106L-10 390',
    secondary: 'M814 96H687l-70 67H512l-77 89H311l-63 65H124L4 421',
    stars: [[668, 60, 10], [493, 123, 7], [416, 213, 10], [229, 274, 6], [110, 318, 9]],
  },
  sweep: {
    primary: 'M808 37C682 107 625 42 531 88s-77 136-184 156S107 220-12 372',
    secondary: 'M818 78C681 149 631 81 538 121s-75 137-183 154S121 256-12 411',
    stars: [[691, 84, 9], [524, 92, 8], [449, 175, 11], [277, 241, 6], [124, 282, 9]],
  },
} as const;

type Trace = keyof typeof traces;

export function LandingTrace({ children, trace, side = 'right', tone = 'blue' }: {
  children: ReactNode;
  trace: Trace;
  side?: 'left' | 'right';
  tone?: 'blue' | 'rose' | 'violet' | 'aqua';
}) {
  const stroke = useId();
  const wash = useId();
  const { primary, secondary, stars } = traces[trace];

  return (
    <div className="landing-trace-section" data-trace-side={side} data-trace-tone={tone}>
      <div className="flight-seam" aria-hidden="true">
        <div className="flight-cloud-far" />
        <div className="flight-cloud-near" />
      </div>
      <StarField orbit={tone === 'blue' || (tone === 'violet' && side === 'right')} />
      <div className="landing-trace" aria-hidden="true">
        <svg viewBox="0 0 800 430" fill="none" focusable="false">
          <defs>
            <linearGradient id={stroke}>
              <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
              <stop offset="42%" stopColor="currentColor" stopOpacity=".29" />
              <stop offset="100%" stopColor="currentColor" stopOpacity=".55" />
            </linearGradient>
            <linearGradient id={wash} x1="95%" y1="0%" x2="23%" y2="88%">
              <stop offset="0%" stopColor="currentColor" stopOpacity=".085" />
              <stop offset="76%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${primary} L810 435H800V-4L808 37Z`} fill={`url(#${wash})`} />
          <path data-flight-line pathLength="1" d={primary} stroke={`url(#${stroke})`} strokeWidth="1.3" />
          <path d={secondary} stroke={`url(#${stroke})`} strokeWidth="1" strokeDasharray="2 7" strokeLinecap="round" />
          {stars.map(([x, y, size]) => (
            <g key={x} transform={`translate(${x} ${y})`} opacity=".44">
              <path d="M0-7C1-2 2-1 7 0C2 1 1 2 0 7C-1 2-2 1-7 0C-2-1-1-2 0-7Z"
                transform={`scale(${size / 7})`} fill="currentColor" />
              <circle cx={size + 5} cy={size * .45} r="1.25" fill="currentColor" opacity=".6" />
            </g>
          ))}
        </svg>
      </div>
      {children}
    </div>
  );
}
