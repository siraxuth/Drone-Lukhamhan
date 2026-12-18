// Only play on direct home loads. A deep link lands immediately on its target.
const enableIntro = `
  if (!location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.currentScript.parentElement.dataset.play = 'true';
  }
`;

export function FlightIntro() {
  return (
    <div className="flight-intro" aria-hidden="true" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: enableIntro }} />
      <div className="launch-panel launch-left" />
      <div className="launch-panel launch-right" />
      <svg viewBox="-280 -280 560 560" fill="none" focusable="false">
        <defs>
          <g id="launch-ticks" stroke="currentColor">
            <path d="M0 -214V-197" strokeWidth="2" />
            {[3,6,9,12].map(angle => (
              <path key={angle} transform={`rotate(${angle})`} d="M0 -212V-206" opacity=".7" />
            ))}
          </g>
          <path id="launch-star" fill="currentColor" d="M0-12Q1-1 12 0Q1 1 0 12Q-1 1-12 0Q-1-1 0-12" />
          <g id="launch-rotor">
            <circle r="47" fill="var(--launch-blue)" stroke="currentColor" strokeWidth="4" />
            <circle r="40" stroke="var(--launch-ice)" strokeDasharray="3 4" />
            <path d="M0-11V-44M-10 6L-39 22M10 6L39 22" stroke="var(--launch-ice)" strokeWidth="3" />
            <circle r="11" fill="currentColor" />
          </g>
          <path id="launch-blade" fill="var(--launch-ice)" d="M-4-5L-8-29Q-7-40 4-35L6-7 4 5 8 29Q7 40-4 35L-6 7Z" />
        </defs>
        <g className="launch-orbit" color="var(--launch-ice)">
          <circle r="221" stroke="currentColor" opacity=".32" />
          <circle r="185" stroke="currentColor" strokeDasharray="2 9" />
          {Array.from({length:24}, (_,i) => <use key={i} href="#launch-ticks" transform={`rotate(${i*15})`} />)}
        </g>
        <g className="launch-bearing">
          <circle r="230" stroke="var(--launch-red)" strokeWidth="4" strokeDasharray="102 259.28" />
          {[0,90,180,270].map(angle => (
            <g key={angle} transform={`rotate(${angle})`}>
              <path d="M-7-250L0-232 7-250Z" fill="currentColor" />
              <circle cy="-178" r="3" fill="var(--launch-red)" />
            </g>
          ))}
        </g>
        <path className="launch-trail" pathLength="1" d="M-490 126C-194 142 288-113 239-139C187-179-314 89-217 130C-101 179 213-120 490-135"
          stroke="var(--launch-red)" strokeWidth="3" strokeLinecap="round" />
        <g color="var(--launch-ice)">
          <use href="#launch-star" x="-226" y="-149" />
          <use href="#launch-star" x="242" y="124" />
          <use href="#launch-star" x="156" y="-212" />
        </g>
        <g className="launch-drone">
          <path d="M-70-68L70 68M-70 68L70-68" stroke="currentColor" strokeWidth="20" />
          {[[-70,-68],[70,-68],[-70,68],[70,68]].map(([x,y]) => (
            <g key={x + ':' + y} transform={`translate(${x} ${y})`}>
              <use href="#launch-rotor" />
              <use href="#launch-blade" className="launch-prop" style={{ animationDirection: x*y > 0 ? 'normal' : 'reverse' }} />
              <circle r="5" fill="var(--launch-red)" />
            </g>
          ))}
          <path d="M-29-34L-15-49H15L29-34V34L17 46H-17L-29 34Z" fill="currentColor" />
          <rect x="-16" y="-33" width="32" height="20" rx="6" fill="var(--launch-blue)" />
          <circle cy="-23" r="5" fill="var(--launch-red)" />
          <path d="M-12 12H12M-12 20H12M-12 28H12" stroke="var(--launch-blue)" strokeWidth="3" strokeLinecap="round" />
        </g>
      </svg>
      <span>ชมรมโดรน ลือคำหาญฯ</span>
    </div>
  );
}
