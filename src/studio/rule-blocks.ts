// The rules the board applies by itself, shown inside the block workspace.
// Number fields edit the project's config; rows without a field are fixed in the firmware.
import type * as BlocklyTypes from 'blockly';
import type { StudioConfig } from './catalog';

type BlocklyApi = typeof import('blockly');
export type RuleKey = 'MIN_HEIGHT_CM' | 'LOW_HEIGHT_CM' | 'LOW_BRAKE_MS' | 'AUTO_LAND_HOLD_MS'
  | 'LAND_APPROACH_CM' | 'LAND_DESCEND_MS' | 'YAW_MS_PER_DEG' | 'YAW_EXTRA_MS'
  | 'SERVO_PRE_MOVE_DELAY_MS' | 'SERVO_MOVE_STEPS' | 'SERVO_HOLD_FRAMES' | 'SERVO_DEGREE_MIN_PULSE' | 'SERVO_DEGREE_MAX_PULSE';

// A row is [thai, english] text, optionally followed by an editable value and its unit.
type Row = { text: [string, string]; key?: RuleKey; unit?: string; max?: number; after?: [string, string] };
const rules: { type: string; title: [string, string]; rows: Row[] }[] = [
  { type: 'studio_rule_land', title: ['กฎ · เมื่อสั่ง autoLand', 'Rule · autoLand'], rows: [
    { text: ['1. หยุดนิ่ง', '1. Hold still'], key: 'AUTO_LAND_HOLD_MS', unit: 'ms', max: 30000 },
    { text: ['2. ลดต่ำไปที่', '2. Come down to'], key: 'LAND_APPROACH_CM', unit: 'ซม./cm', max: 255, after: ['(0 = ข้าม)', '(0 = skip)'] },
    { text: ['    รอให้ลดถึง', '    wait for it'], key: 'LAND_DESCEND_MS', unit: 'ms', max: 30000 },
    { text: ['3. หยุดนิ่งอีกครั้ง (เท่าข้อ 1)', '3. Hold still again (as step 1)'] },
    { text: ['4. ลงจอด', '4. Land'] },
  ] },
  { type: 'studio_rule_height', title: ['ตอนสั่ง setHeight บอร์ดทำให้เอง', 'What setHeight does by itself'], rows: [
    { text: ['บินต่ำสุดได้', 'Lowest height'], key: 'MIN_HEIGHT_CM', unit: 'ซม./cm', max: 30000, after: ['(สั่งต่ำกว่านี้ ใช้ค่านี้)', '(lower requests use this)'] },
    { text: ['    ต่ำกว่า 50: กด “เปิดบินต่ำ” ใน รีโมต / เฟิร์มแวร์', '    below 50: “fly low” button in firmware panel'] },
    { text: ['กันไถล: ถ้าบินต่ำกว่า', 'Anti-slide: when below'], key: 'LOW_HEIGHT_CM', unit: 'ซม./cm', max: 30000 },
    { text: ['    ให้หยุดนิ่ง', '    hold still for'], key: 'LOW_BRAKE_MS', unit: 'ms', max: 30000, after: ['ก่อนลดลง และหลังเลื่อน', 'before descending and after moves'] },
  ] },
  { type: 'studio_rule_yaw', title: ['กฎ · เมื่อหมุนและรอ', 'Rule · turn and wait'], rows: [
    { text: ['รอ = องศา ×', 'wait = degrees ×'], key: 'YAW_MS_PER_DEG', unit: 'ms', max: 1000 },
    { text: ['        +', '        +'], key: 'YAW_EXTRA_MS', unit: 'ms', max: 30000 },
  ] },
  { type: 'studio_rule_servo', title: ['เซอร์โว · ใช้กับทุกบล็อกเซอร์โว', 'Servo · every servo block'], rows: [
    { text: ['หน่วงก่อนขยับ', 'Delay before moving'], key: 'SERVO_PRE_MOVE_DELAY_MS', unit: 'ms', max: 30000 },
    { text: ['ขยับเป็น', 'Move in'], key: 'SERVO_MOVE_STEPS', max: 250, after: ['ขั้น × 20 ms (มาก = ช้า)', 'steps × 20 ms (more = slower)'] },
    { text: ['ค้างปลายทาง', 'Hold at the end'], key: 'SERVO_HOLD_FRAMES', max: 250, after: ['× 20 ms', '× 20 ms'] },
    { text: ['องศา: 0° =', 'Degrees: 0° ='], key: 'SERVO_DEGREE_MIN_PULSE', unit: 'µs', max: 3000 },
    { text: ['องศา: 180° =', 'Degrees: 180° ='], key: 'SERVO_DEGREE_MAX_PULSE', unit: 'µs', max: 3000 },
  ] },
  { type: 'studio_rule_safety', title: ['กฎความปลอดภัย (แก้ไม่ได้)', 'Safety rules (fixed)'], rows: [
    { text: ['โดรนพลิก → ตัดมอเตอร์ ยกเลิกภารกิจ', 'Flipped → motors off, mission cancelled'] },
    { text: ['กด K13 → ยกเลิกและลงจอด', 'K13 → cancel and land'] },
    { text: ['กด K14 → ตัดมอเตอร์', 'K14 → motors off'] },
    { text: ['จบภารกิจ → ไม่ลงจอดเอง', 'Mission end → does not land by itself'] },
  ] },
];

const fields = rules.flatMap(rule => rule.rows.flatMap(row => row.key ? [{ type: rule.type, key: row.key }] : []));

export function defineRuleBlocks(Blockly: BlocklyApi, language: 'th' | 'en') {
  const pick = (text: [string, string]) => text[language === 'th' ? 0 : 1];
  for (const rule of rules) {
    Blockly.Blocks[rule.type] = {
      init(this: BlocklyTypes.Block) {
        this.appendDummyInput().appendField(pick(rule.title));
        for (const row of rule.rows) {
          const input = this.appendDummyInput().appendField(pick(row.text));
          if (row.key) input.appendField(new Blockly.FieldNumber(0, 0, row.max, 1), row.key);
          if (row.unit) input.appendField(row.unit);
          if (row.after) input.appendField(pick(row.after));
        }
        this.setColour(rule.type === 'studio_rule_safety' ? '#A4453D' : '#5F6B7A');
        this.setDeletable(false);
        this.contextMenu = false; // a duplicate could never be deleted
        this.setTooltip(language === 'th'
          ? 'บอร์ดทำเองทุกภารกิจ · แก้ตัวเลขแล้วต้องคอมไพล์และอัปโหลดใหม่'
          : 'Applied by the board in every mission. Compile and upload again after a change.');
      },
    };
  }
}

export function syncRuleBlocks(Blockly: BlocklyApi, workspace: BlocklyTypes.Workspace, config: StudioConfig) {
  Blockly.Events.disable();
  try {
    for (const { type, key } of fields) {
      for (const block of workspace.getBlocksByType(type, false)) {
        if (Number(block.getFieldValue(key)) !== config[key]) block.setFieldValue(String(config[key]), key);
      }
    }
  } finally { Blockly.Events.enable(); }
}

/** Places the rule blocks in a column to the right of the program. */
export function addRuleBlocks(Blockly: BlocklyApi, workspace: BlocklyTypes.WorkspaceSvg, config: StudioConfig) {
  Blockly.Events.disable();
  try {
    const right = Math.max(0, ...workspace.getTopBlocks(false).map(block => block.getBoundingRectangle().right));
    let y = 24;
    for (const rule of rules) {
      const block = workspace.newBlock(rule.type);
      block.initSvg(); block.render();
      block.moveBy(right + 48, y);
      y += block.getHeightWidth().height + 24;
    }
  } finally { Blockly.Events.enable(); }
  syncRuleBlocks(Blockly, workspace, config);
}

/**
 * Sorts out events that come from a rule block, which never change the program itself.
 * Returns null for other events, otherwise the config value that was committed (if any).
 */
export function ruleEvent(Blockly: BlocklyApi, workspace: BlocklyTypes.Workspace, event: BlocklyTypes.Events.Abstract) {
  const { blockId, name, newValue } = event as BlocklyTypes.Events.BlockChange;
  const type = blockId ? workspace.getBlockById(blockId)?.type : undefined;
  if (!type || !rules.some(rule => rule.type === type)) return null;
  const field = event.type === Blockly.Events.BLOCK_CHANGE ? fields.find(item => item.type === type && item.key === name) : undefined;
  return { change: field ? { name: field.key, value: Number(newValue) } : null };
}
