/** Motifs from the Flight Path portfolio. Each stroke has a normalized drawing length. */
export function NorthStar() {
  return (
    <svg viewBox="0 0 40 40" className="north-star" fill="currentColor" aria-hidden>
      <path d="M20 0C23 17 23 17 40 20C23 23 23 23 20 40C17 23 17 23 0 20C17 17 17 17 20 0Z" />
    </svg>
  );
}

const lines = {
  loop: 'M6 42Q370 -15 468 30C498 76 50 57 62 41Q68 22 305 32',
  tick: 'M6 46Q165 14 321 29T405 28L427 39L446 24L463 34L476 18',
  sign: 'M6 53Q280 -5 471 24Q240 15 148 48',
};

export function Pencil({ kind }: { kind: keyof typeof lines }) {
  return (
    <svg className="pencil-stroke" aria-hidden viewBox="0 0 480 65" fill="none">
      <path data-draw pathLength="1" d={lines[kind]} stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function WeatherBreak() {
  return (
    <div className="weather-break" aria-hidden>
      <div className="cloud-plate" />
      <div className="cloud-plate" />
      <svg viewBox="0 0 1200 196" preserveAspectRatio="none" fill="none">
        <path data-draw pathLength="1" d="M-10 119C203 -10 304 201 569 112S536 -13 582 80S986 207 1210 43" stroke="currentColor" strokeWidth="2.5" />
      </svg>
      <NorthStar />
    </div>
  );
}

export function FlightSketch() {
  return (
    <div className="flight-sketch" aria-hidden>
      <svg viewBox="0 0 320 210" fill="none" stroke="currentColor" strokeLinecap="round">
        <ellipse cx="156" cy="109" rx="147" ry="54" strokeDasharray="3 6" transform="rotate(-18 156 109)" />
        <path data-draw pathLength="1" d="M0 163C89 207 160 122 82 125S95 212 244 129Q308 94 269 61" stroke="var(--pencil)" strokeWidth="2.5" />
      </svg>
      <div className="sketch-drone" />
      <NorthStar />
    </div>
  );
}

// Two irregular silhouettes share a horizon, with the back sheet sliding more slowly.
const cuts = {
  ridge: 'M0 45L51 38L79 42L122 32L144 35L175 24L226 31L240 29L298 44L340 42L374 55L427 50L498 64L549 58L581 63L614 50L637 53L707 35L725 38L789 26L843 39L858 35L932 52L988 48L1038 62L1116 50L1148 54L1224 33L1267 40L1322 26L1357 36L1404 32L1440 37',
  cloud: 'M0 54Q45 15 108 33Q147 8 217 42Q244 32 270 49Q354 24 421 57Q490 52 521 68Q575 42 637 47Q690 11 764 36Q808 20 874 43Q903 34 925 48Q1000 31 1052 53Q1117 28 1170 39Q1250 6 1323 40Q1391 28 1440 50',
  deckle: 'M0 42L48 47L96 39L105 44L152 42L181 53L216 49L233 56L276 51L333 65L380 58L396 62L452 49L473 52L548 41L603 45L622 35L651 39L700 28L735 32L783 23L822 34L853 30L900 46L923 42L965 54L992 51L1063 65L1100 59L1114 64L1191 50L1208 53L1262 43L1294 48L1340 37L1394 41L1440 30',
};

export function PaperEdge({ cut = 'ridge', flip = false }: { cut?: keyof typeof cuts; flip?: boolean }) {
  return (
    <div className="paper-edge" data-flip={flip || undefined} aria-hidden>
      <svg viewBox="0 0 1440 100" preserveAspectRatio="none">
        <path className="paper-shadow" d={`${cuts[cut]}V110H0Z`} />
        <path fill="currentColor" d={`${cuts[cut]}V110H0Z`} />
      </svg>
    </div>
  );
}
