import type { ManualStick } from './environment';

const motors = [
  [94, 48],
  [266, 48],
  [266, 151],
  [94, 151],
] as const;

function Aircraft({ motor, spinning }: { motor: number; spinning: boolean }) {
  return (
    <>
      {motors.map(([x, y], i) => (
        <g key={i}>
          <path d={`M180 100 L${x} ${y}`} stroke="var(--muted-foreground)" strokeWidth="10" />
          <circle
            cx={x}
            cy={y}
            r="15"
            fill="var(--surface)"
            stroke={i === motor ? 'var(--brand-blue)' : 'var(--muted-foreground)'}
            strokeWidth="3"
          />
          {
            <path
              transform={`translate(${x} ${y}) rotate(${i % 2 ? -25 : 25})`}
              d="M-36 3Q-32-5-6-4L0-1 6-4Q33-8 36-3Q30 5 7 4L0 2-6 4Q-34 8-36 3Z"
              fill="var(--foreground)"
            />
          }
          {i === motor && (
            <circle
              cx={x}
              cy={y}
              r="21"
              fill="none"
              stroke="var(--brand-blue)"
              strokeWidth="3"
              strokeDasharray="26 8 5 90"
            >
              {spinning && (
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from={`0 ${x} ${y}`}
                  to={`${i % 2 ? -360 : 360} ${x} ${y}`}
                  dur="1s"
                  repeatCount="indefinite"
                />
              )}
            </circle>
          )}
          {i === motor && spinning && (
            <text x={x} y={y + 7} textAnchor="middle" fontSize="24" fill="var(--brand-blue)">
              {i % 2 ? '↺' : '↻'}
            </text>
          )}
          <text x={x + (x < 180 ? -26 : 26)} y={y + 5} textAnchor={x < 180 ? 'end' : 'start'}>
            M{i + 1}
          </text>
        </g>
      ))}
      <rect
        x="145"
        y="51"
        width="70"
        height="96"
        rx="26"
        fill="var(--flight-caution)"
        stroke="var(--flight-ink)"
        strokeWidth="2"
      />
      <path d="m180 60-9 12h18z" fill="var(--flight-ink)" />
      <text x="180" y="102" textAnchor="middle" fill="var(--flight-ink)">
        SAR 15
      </text>
      <text x="180" y="184" textAnchor="middle">
        ภาพจำลองทิศหมุน
      </text>
    </>
  );
}

function Controller({ stick, connected }: { stick: ManualStick; connected: boolean }) {
  return (
    <>
      <rect
        x="50"
        y="40"
        width="260"
        height="116"
        rx="34"
        fill="var(--surface)"
        stroke="var(--muted-foreground)"
        strokeWidth="3"
      />
      {[
        [111, stick.yaw, stick.up],
        [249, stick.right, stick.forward],
      ].map(([x, h, v]) => (
        <g key={x}>
          <circle cx={x} cy="96" r="34" fill="var(--surface-2)" stroke="var(--line)" strokeWidth="2" />
          <path
            d={`M${x - 29} 96h58 M${x} 67v58`}
            stroke="var(--muted-foreground)"
            strokeDasharray="3 4"
          />
          <circle cx={x + h * 26} cy={96 - v * 26} r="9" fill="var(--brand-blue)" />
        </g>
      ))}
      <circle
        cx="180"
        cy="63"
        r="5"
        fill={connected ? 'var(--brand-blue)' : 'var(--muted-foreground)'}
      />
      <text x="180" y="181" textAnchor="middle">
        {connected ? 'ตำแหน่งก้านจากรีโมต' : 'รอสัญญาณรีโมต'}
      </text>
    </>
  );
}

function Board({ step, cable, blocks }: { step: number; cable: boolean; blocks: number }) {
  return (
    <>
      <rect
        x="108"
        y="29"
        width="213"
        height="127"
        rx="14"
        fill="var(--surface)"
        stroke="var(--muted-foreground)"
        strokeWidth="2"
      />
      {[
        [119, 40],
        [310, 40],
        [119, 145],
        [310, 145],
      ].map(([x, y]) => (
        <circle key={x + '-' + y} cx={x} cy={y} r="3" fill="var(--muted-foreground)" />
      ))}
      <path
        d="M129 99h23l17-16h22m-60 26h29l17-17h14m49-24h13l9-9h30m-52 55h12l12 12h28"
        fill="none"
        stroke="var(--line)"
        strokeWidth="3"
      />
      <rect x="178" y="60" width="56" height="56" rx="7" fill="var(--emphasis)" />
      <text x="206" y="93" textAnchor="middle" fill="var(--emphasis-foreground)">
        FC
      </text>
      <rect x="105" y="78" width="24" height="34" rx="5" fill="var(--muted-foreground)" />
      <g transform={cable ? 'translate(0 0)' : 'translate(-17 0)'}>
        <path
          d="M15 115h16q12 0 20-13l5-7h22"
          fill="none"
          stroke="var(--muted-foreground)"
          strokeWidth="6"
        />
        <rect x="74" y="86" width="27" height="18" rx="4" fill="var(--foreground)" />
        <rect x="100" y="90" width="10" height="10" rx="2" fill="var(--brand-blue)" />
      </g>
      <text x="77" y="141" textAnchor="middle">
        USB-C
      </text>
      <circle cx="261" cy="47" r="4" fill={cable ? 'var(--brand-blue)' : 'var(--line)'} />
      <text x="274" y="52" fontSize="10">
        LINK
      </text>
      {step === 3 || step === 4 ? (
        <g>
          {Array.from({ length: 16 }, (_, i) => (
            <rect
              key={i}
              x={242 + (i % 4) * 13}
              y={68 + Math.floor(i / 4) * 9}
              width="10"
              height="6"
              rx="1"
              fill={i < blocks ? 'var(--brand-blue)' : 'var(--line)'}
            />
          ))}
        </g>
      ) : (
        <>
          <rect
            x="249"
            y="76"
            width="43"
            height="24"
            rx="3"
            fill="var(--surface-2)"
            stroke="var(--line)"
          />
          <text x="271" y="92" fontSize="10" textAnchor="middle">
            FLASH
          </text>
        </>
      )}
      <text x="180" y="182" textAnchor="middle">
        {step === 3 || step === 4 ? `หน่วยความจำ · ${blocks} / 16 บล็อก` : 'บอร์ดควบคุมการบิน SAR 15'}
      </text>
    </>
  );
}

export function FirmwareFigure({
  step,
  cable,
  blocks,
  motor,
  spinning,
  stick,
  connected,
}: {
  step: number;
  cable: boolean;
  blocks: number;
  motor: number;
  spinning: boolean;
  stick: ManualStick;
  connected: boolean;
}) {
  return (
    <svg
      viewBox="0 0 360 198"
      className="mx-auto block w-full max-w-lg fill-foreground text-[13px] font-semibold"
      role="img"
      aria-label={
        step === 6
          ? 'ภาพตำแหน่งก้านรีโมต'
          : step === 7
            ? 'โดรนมองจากด้านบน หัวลำหันขึ้น มอเตอร์เรียงจากหน้าซ้ายตามเข็มนาฬิกา'
            : 'ตำแหน่งพอร์ต USB-C และหน่วยความจำของบอร์ดควบคุมการบิน'
      }
    >
      {step === 6 ? (
        <Controller stick={stick} connected={connected} />
      ) : step === 7 ? (
        <Aircraft motor={motor} spinning={spinning} />
      ) : (
        <Board step={step} blocks={blocks} cable={cable} />
      )}
    </svg>
  );
}
