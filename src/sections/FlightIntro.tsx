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
      <div className="launch-dial">
        <svg viewBox="-180 -180 360 360" focusable="false" fill="none">
          <circle stroke="currentColor" opacity=".25" r="134" />
          <circle
            stroke="currentColor"
            opacity=".65"
            r="125"
            strokeDasharray="1 8.82"
            strokeWidth="5"
          />
          <circle
            stroke="currentColor"
            r="93"
            strokeDasharray="1 6"
            opacity=".6"
          />
          <path
            stroke="currentColor"
            opacity=".45"
            d="M-165 0H165M0 -165V165M-85 85 85 -85M-85 -85 85 85"
          />
          <g className="launch-orbit">
            <ellipse
              rx="176"
              ry="65"
              stroke="var(--launch-orange)"
              strokeWidth="2"
              pathLength="1"
            />
            <circle cx="176" r="5" fill="var(--launch-orange)" />
            <circle cx="-176" r="3" fill="var(--launch-sun)" />
          </g>
          <g fill="currentColor">
            <path d="M0 -145l-5 9h10zM0 145l-5 -9h10zM145 0l-9 5v-10zM-145 0l9 5v-10z" />
          </g>
        </svg>
        <svg className="launch-star" viewBox="0 0 40 40" fill="currentColor" focusable="false">
          <path d="M20 0C23 17 23 17 40 20C23 23 23 23 20 40C17 23 17 23 0 20C17 17 17 17 20 0Z" />
        </svg>
      </div>
    </div>
  );
}
