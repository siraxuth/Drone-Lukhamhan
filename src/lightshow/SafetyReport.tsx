import { Crosshair } from 'lucide-react';
import { findingKinds, flightVolume, type Finding, type ShowProject, type inspectShow } from './project';
import { control } from './Timeline';

const labels = {
  'ระยะห่าง': 'คู่ที่เข้าใกล้ที่สุด',
  'ความเร็ว': 'ลำที่บินเร็วที่สุด',
  'ความสูง': 'ลำที่เกินกรอบความสูงที่สุด',
  'ขอบเขต': 'ลำที่ออกนอกกรอบด้านข้างที่สุด',
} satisfies Record<Finding['kind'], string>;

const colors = {
  'ระยะห่าง': 'bg-red-600 dark:bg-red-400',
  'ความเร็ว': 'bg-yellow-600 dark:bg-yellow-300',
  'ความสูง': 'bg-violet-600 dark:bg-violet-400',
  'ขอบเขต': 'bg-violet-600 dark:bg-violet-400',
} satisfies Record<Finding['kind'], string>;

export function SafetyReport({ project, report, onLocate }: {
  project: ShowProject;
  report: Awaited<ReturnType<typeof inspectShow>>;
  onLocate: (finding: Finding) => void;
}) {
  if (!report.total) return <p role="status" className="squircle-xl bg-surface-2 p-2 text-xs font-semibold">ไม่พบคำเตือนตามเกณฑ์ฝึก</p>;

  const findings = findingKinds.flatMap(kind => report.worst[kind] ?? []);
  const names = new Map(project.objects.map(object => [object.id, object.name]));
  const { min, max } = flightVolume(project.safety);
  return <div className="grid gap-2" aria-label="ดูจุดที่ต้องแก้ในฉาก">
    <p className="text-xs text-muted-foreground">สีเปลี่ยนตามเฟรมในฉาก แตะปุ่มเพื่อไปยังจุดที่ต้องแก้มากที่สุดในแต่ละประเภท</p>
    {findings.map((finding, index) => {
      const { kind, frame, id, other, fraction, value, position } = finding;
      const time = fraction !== undefined || kind === 'ความเร็ว' ? `เฟรม ${frame - 1}–${frame}` : `เฟรม ${frame}`;
      const detail = kind === 'ระยะห่าง' ? `ห่าง ${value.toFixed(2)} ม. · ต้องห่างอย่างน้อย ${project.safety.distance} ม.`
        : kind === 'ความเร็ว' ? `${value.toFixed(2)} ม./วิ · เกณฑ์ ${project.safety.speed} ม./วิ`
        : kind === 'ความสูง' ? `Z = ${value.toFixed(2)} ม. · กรอบ ${min[2]} ถึง ${max[2]} ม.`
        : position ? ([0, 1] as const).filter(axis => position[axis] < min[axis] || position[axis] > max[axis])
          .map(axis => `${'XY'[axis]} = ${position[axis].toFixed(2)} ม. · กรอบ ${min[axis]} ถึง ${max[axis]} ม.`).join(' / ')
          : 'ออกนอกกรอบบิน';
      return <button key={kind} data-coach={index === 0 ? 'safetyLead' : undefined} type="button"
        className={control + ' w-full justify-start whitespace-normal py-2 text-left'} onClick={() => onLocate(finding)}>
        <span className={'size-2 shrink-0 rounded-full ' + colors[kind]} aria-hidden />
        <span className="min-w-0 flex-1 break-words">
          <span className="block">{labels[kind]}</span>
          <span className="block font-normal text-muted-foreground">{names.get(id)}{other && ' กับ ' + names.get(other)} · {time}</span>
          <span className="block font-normal text-muted-foreground">{detail}</span>
        </span>
        <Crosshair size={15} className="shrink-0 text-muted-foreground" aria-hidden />
      </button>;
    })}
  </div>;
}
