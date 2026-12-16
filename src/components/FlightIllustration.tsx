/** Decorative illustrations shared by the home page and the two documentation tracks. */
export function FlightIllustration({ kind }: { kind: 'mission' | 'lightshow' | 'beginner' | 'simulator' | 'showcase' }) {
  return (
    <svg viewBox="0 0 280 144" className="flight-illustration" aria-hidden="true" focusable="false" fill="none">
      {kind === 'mission' ? (
        <>
          <path d="M22 111 106 44l88-5 63 62-79 28Z M52 87l173-7 M77 66l128-5 M83 118l86-77 M130 123l79-68" stroke="currentColor" opacity=".28" />
          <path d="M31 84v-13m-6 6h12m201-38V25m-7 7h14M102 30h53" stroke="currentColor" opacity=".48" />
          <path className="flight-signal-path" d="m49 106 47-31 38 15 52-35 42 36" stroke="currentColor" strokeWidth="3" strokeDasharray="5 7" strokeLinecap="round" />
          <circle cx="49" cy="106" r="5" fill="currentColor" />
          <circle cx="134" cy="90" r="5" fill="currentColor" />
          <circle cx="228" cy="91" r="7" fill="var(--brand-red)" />
        </>
      ) : kind === 'lightshow' ? (
        <>
          <path className="flight-signal-path" d="M140 122C112 105 66 79 73 50c7-31 44-33 67-4 23-29 60-27 67 4 7 29-39 55-67 72Z" stroke="currentColor" strokeWidth="6" strokeDasharray="0 11" strokeLinecap="round" />
          <path d="M140 101c-24-15-50-30-49-47m49 47c24-15 50-30 49-47" stroke="var(--brand-blue)" strokeWidth="4" strokeDasharray="0 9" strokeLinecap="round" />
          <path d="M43 55v14m-7-7h14m184-31v14m-7-7h14m-10 70v10m-5-5h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".6" />
        </>
      ) : kind === 'simulator' ? (
        <>
          <path d="M60 29h160a10 10 0 0 1 10 10v61H50V39a10 10 0 0 1 10-10Zm-10 71-17 14h214l-17-14m-105 14h30" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M62 84h156M62 67h156M62 50h156M87 39v54m35-54v54m35-54v54m35-54v54"
            stroke="currentColor" opacity=".21" />
          <path className="flight-signal-path" d="m74 82 27-21 27 10 45-24 32 18" stroke="currentColor" strokeWidth="3" strokeDasharray="5 7" strokeLinecap="round" />
          <circle cx="173" cy="47" r="6" fill="var(--club-amber)" />
          <path d="M18 45h16m-8-8v16m218 42h16m-8-8v16" stroke="currentColor" opacity=".6" />
        </>
      ) : kind === 'showcase' ? (
        <>
          <path d="M108 35h64v27a32 32 0 0 1-64 0V35Zm32 59v19m-30 0h60m-62-67H92v13a16 16 0 0 0 17 16m63-29h16v13a16 16 0 0 1-17 16"
            stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m140 48 3.8 8.2 9.2 1.3-6.7 6.4 1.6 9.1-7.9-4.4-8 4.4 1.6-9.1-6.6-6.4 9.2-1.3Z" fill="var(--club-amber)" />
          <path className="flight-signal-path" d="M60 96c-35-37 13-67 59-74m46 102c53-2 90-33 63-61"
            stroke="currentColor" strokeWidth="2" strokeDasharray="3 7" strokeLinecap="round" opacity=".7" />
          <path d="M65 43v12m-6-6h12m133-18v16m-8-8h16m-31 67v13m-6.5-6.5h13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="58" cy="97" r="4" fill="var(--brand-red)" />
        </>
      ) : (
        <>
          <path d="M29 99h222M49 113h182M75 127h130" stroke="currentColor" opacity=".25" />
          <path d="M100 84V38m-8 8 8-8 8 8m72 38V38m-8 8 8-8 8 8" stroke="var(--brand-red)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M68 61h64m16 0h64M100 61v13l28 5h24l28-5V61m-52 18-9 13m33-13 9 13" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}
