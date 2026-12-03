import styles from './HeartKeyMovePreview.module.css';

export function HeartKeyMovePreview() {
  return (
    <details className="mt-2 squircle-xl border border-line bg-surface-2 p-2 text-xs">
      <summary className="cursor-pointer font-semibold">ดูตัวอย่างการย้ายสองหมุด</summary>
      <svg viewBox="0 0 252 102" className="mt-2 block w-full text-foreground" role="img"
        aria-label="เลือกหมุด LED เฟรม 1 และ 21 แล้วย้ายไปทางขวาสองเฟรมพร้อมกัน เป็นเฟรม 3 และ 23">
        <g fill="currentColor" fontSize="11">
          <text x="6" y="30">ก่อนย้าย</text>
          <text x="6" y="79">หลังย้าย</text>
        </g>
        <path d="M70 28H240 M70 77H240" className="stroke-line" strokeWidth="2" />
        <path d="M97 31l14 38 M206 31l14 38" className="stroke-brand-blue" strokeDasharray="3 4" fill="none" />
        <g className="fill-brand-blue">
          <path d="M94 21l7 7-7 7-7-7z M203 21l7 7-7 7-7-7z" />
          <path d="M112 70l7 7-7 7-7-7z M221 70l7 7-7 7-7-7z" />
        </g>
        <g className={'fill-brand-blue ' + styles.travel} aria-hidden="true">
          <circle cx="94" cy="28" r="4" />
          <circle cx="203" cy="28" r="4" />
        </g>
        <g fill="currentColor" fontSize="11" textAnchor="middle">
          <text x="94" y="16">1</text>
          <text x="203" y="16">21</text>
          <text x="112" y="97">3</text>
          <text x="221" y="97">23</text>
        </g>
      </svg>
      <p className="text-muted-foreground">ขยับทั้งสองหมุดไป 2 เฟรม ระยะระหว่างหมุดยังเท่าเดิม</p>
    </details>
  );
}
