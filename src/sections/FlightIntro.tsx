// Runs during HTML parsing so a returning visitor never sees a flash of the cover.
// Without storage or JavaScript the page simply opens on the hero.
const firstVisit = `
  try {
    const key = 'lkh:flight-intro';
    if (!location.hash && !scrollY && !sessionStorage.getItem(key) &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      sessionStorage.setItem(key, '1');
      document.currentScript.parentElement.dataset.play = 'true';
    }
  } catch {}
`;

export function FlightIntro() {
  return (
    <div className="flight-intro" aria-hidden="true" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: firstVisit }} />
      <svg viewBox="0 0 400 260" fill="none" focusable="false">
        <g className="launch-orbit" stroke="currentColor" strokeWidth="1">
          <circle cx="200" cy="130" r="102" strokeDasharray="1 7" />
          <circle cx="200" cy="130" r="89" opacity=".35" />
          <path d="M200 15v23m0 184v23M85 130h23m184 0h23" />
        </g>
        <path className="launch-trail" pathLength="1" d="M8 216C196 215 398 81 331 64C243 42 13 165 74 194C128 220 309 144 394 28" stroke="var(--brand-red)" strokeWidth="3" strokeLinecap="round" />
        <g className="launch-drone" stroke="currentColor" strokeLinecap="round">
          <path d="M168 100l64 60m-64 0 64-60" strokeWidth="10" />
          {[[-34,-32],[34,-32],[-34,32],[34,32]].map(([x,y]) => (
            <g key={x + ':' + y} transform={`translate(${200+x} ${130+y})`}>
              <circle r="23" strokeWidth="4" fill="var(--launch-blue)" />
              <path className="launch-prop" d="M-14 0H14" strokeWidth="6" />
            </g>
          ))}
          <rect x="183" y="108" width="34" height="44" rx="11" fill="currentColor" />
          <circle cx="200" cy="119" r="5" fill="var(--brand-red)" stroke="none" />
        </g>
        <path d="M63 42l3 10 10 3-10 3-3 10-3-10-10-3 10-3zm263 135 4 13 13 4-13 4-4 13-4-13-13-4 13-4z" fill="var(--journal-sun)" />
      </svg>
      <span>ชมรมโดรน ลือคำหาญฯ</span>
    </div>
  );
}
