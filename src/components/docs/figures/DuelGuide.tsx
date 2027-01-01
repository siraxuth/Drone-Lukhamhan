import { duelCourses, duelMax, duelMat, stages } from '@/field/duel';
import { expandedMissions } from '@/lib/mission-expansion';
import { bindStarterToKey } from '@/flight/key-program';

export function DuelPlan() {
  return (
    <svg
      viewBox="-64 -44 1088 1060"
      role="img"
      aria-label="ผังสนาม 10 เมตร เส้นขาวกว้าง 8.33 เมตร ระยะระหว่างห่วง 1.25 เมตร"
    >
      <image width="960" height="960" href={duelMat.url} />
      <g fill="currentColor" fontSize="26" textAnchor="middle">
        <path d="M0 0v-18H960V0M80 960v20H880V960" stroke="currentColor" strokeWidth="3" fill="none" />
        <text x="480" y="-24">
          10.00 ม.
        </text>
        <text x="480" y="1009">
          8.33 ม.
        </text>
      </g>
      <g fill="white" fontSize="20" textAnchor="middle">
        {duelCourses[0].config.objects
          .filter((o) => o.lane)
          .map((o) => (
            <text key={o.id} x={480 + o.x * 96} y={480 - o.y * 96 - 51}>
              {o.lane}
            </text>
          ))}
        <path d="M160 531v9h120v-9" stroke="white" fill="none" strokeWidth="2" />
        <text x="220" y="563">
          1.25 ม.
        </text>
      </g>
    </svg>
  );
}

export function DuelElevation() {
  return (
    <svg viewBox="0 0 740 270" role="img" aria-label="รูปด้านหน้าห่วงและซุ้ม ด้านข้างฐานและขาตั้ง หน่วยเซนติเมตร">
      <g fill="none" stroke="currentColor" strokeWidth="3">
        <path d="M10 211H730M40 210V95H44M140 210V95H136M202 210A50 80 0 0 1 302 210M380 210V45M355 209H405M480 195H565V210H480ZM610 195H695V210H610Z" />
        <circle cx="90" cy="95" r="45" />
        <path strokeDasharray="4 4" strokeWidth="1" d="M45 95H135M90 95V210M202 210H302M252 130V210M355 45H405" />
      </g>
      <g fill="currentColor" fontSize="16" textAnchor="middle">
        <text x="90" y="30">
          Ø 90
        </text>
        <text x="115" y="177">
          115
        </text>
        <text x="90" y="238">
          ห่วงด้านหน้า
        </text>
        <text x="252" y="116">
          80
        </text>
        <text x="252" y="238">
          ซุ้มกว้าง 100
        </text>
        <text x="380" y="30">
          165
        </text>
        <text x="380" y="238">
          ขาลึก 50
        </text>
        <text x="523" y="180">
          85 × 15
        </text>
        <text x="523" y="238">
          ฐานสี่เหลี่ยม
        </text>
        <text x="653" y="180">
          Ø 85 × 15
        </text>
        <text x="653" y="238">
          แท่นกลม
        </text>
      </g>
    </svg>
  );
}
export function DuelPractice() {
  return (
    <>
      {stages.map(([title, goal], i) => (
        <section key={title} className="break-inside-avoid">
          <h3>
            {i + 1}. {title} · {duelMax[i]} คะแนน
          </h3>
          <p>{goal}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {expandedMissions
              .filter((m) => m.config.duel?.stage === i + 1)
              .map((m) => {
                const team = m.config.duel?.side === 'red' ? 'แดง' : 'น้ำเงิน';
                return (
                  <div className="min-w-0" key={m.slug}>
                    <a href={'/simulator?tab=' + m.slug}>ฝึกทีม{team}</a>
                    <details>
                      <summary className="cursor-pointer">ดูเฉลยทีม{team}</summary>
                      <pre className="max-h-96 overflow-auto text-xs print:max-h-none">
                        {bindStarterToKey(m.solution)}
                      </pre>
                    </details>
                  </div>
                );
              })}
          </div>
        </section>
      ))}
    </>
  );
}
