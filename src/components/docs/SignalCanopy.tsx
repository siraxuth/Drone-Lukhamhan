const beacons = [
  [20, 86], [92, 34], [216, 28], [306, 55], [380, 22], [454, 43],
  [518, 28], [600, 76], [691, 32], [804, 86], [892, 46], [1036, 26], [1110, 108],
];

export function SignalCanopy() {
  return (
    <div data-docs-canopy aria-hidden="true" className="docs-canopy print:hidden">
      <svg viewBox="0 0 1128 160" preserveAspectRatio="xMidYMin slice" focusable="false">
        {beacons.map(([x, y], i) => (
          <g key={x} transform={`translate(${x} ${y})`} fill="currentColor">
            <path d={`M0 ${-y}V-9`} stroke="currentColor" opacity=".38" strokeDasharray="0 4" strokeLinecap="round" />
            {i % 3 === 0 ? (
              <circle r="3" stroke="currentColor" fill="none" opacity=".45" />
            ) : (
              <>
                {i % 4 === 1 && <circle r="13" opacity=".09" />}
                <path d="M0-6Q.6-.6 6 0Q.6.6 0 6Q-.6.6-6 0Q-.6-.6 0-6" opacity=".68" />
              </>
            )}
            <circle cx="23" cy="-13" r="1.5" opacity=".35" />
            <circle cx="-29" cy="24" r="1" opacity=".52" />
          </g>
        ))}
      </svg>
    </div>
  );
}
