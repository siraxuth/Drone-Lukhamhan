'use client';

import { useEffect, useRef } from 'react';
import './star-field.css';

// Four-point stars and the orbital sketch adapted from the Flight Path artwork.
const north = 'M20 0C23 17 23 17 40 20C23 23 23 23 20 40C17 23 17 23 0 20C17 17 17 17 20 0Z';
const lights = [
  [3, 34, 16], [13, 13, 10], [29, 20, 18], [44, 9, 12],
  [55, 32, 9], [69, 15, 21], [83, 35, 12], [96, 23, 15],
  [7, 77, 11], [23, 89, 15], [42, 72, 9], [64, 84, 14],
  [78, 72, 10], [94, 81, 23],
];

export function StarField({ orbit = false }: { orbit?: boolean }) {
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = field.current;
    if (!element || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      element.classList.toggle('is-in-view', entry.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={field} className="star-field" aria-hidden="true">
      <div className="star-dust" />
      <div className="star-lights">
        {lights.map(([x, y, size]) => (
          <svg key={x} viewBox="0 0 40 40" width={size} height={size}
            style={{ left: x + '%', top: y + '%' }} focusable="false">
            <path d={north} fill="currentColor" />
          </svg>
        ))}
      </div>
      {orbit && (
        <svg className="star-map" viewBox="0 0 480 230" fill="none" focusable="false">
          <ellipse cx="238" cy="116" rx="219" ry="64" stroke="currentColor" opacity=".55" transform="rotate(-15 238 116)" />
          <path d="M12 190L105 85L196 122L236 38L361 112L448 49" stroke="currentColor" strokeDasharray="4 6" strokeWidth="1.5" />
          {[[12,190],[105,85],[196,122],[236,38],[361,112],[448,49]].map(([x,y], i) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${i === 3 ? 1 : .5})`}>
              <path d={north} transform="translate(-20 -20)" fill="currentColor" />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
