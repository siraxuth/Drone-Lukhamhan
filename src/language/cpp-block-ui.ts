import { commandGroups } from '@/studio/catalog';
import { commandAliases } from '@/studio/program';
import type * as B from 'blockly';
import { operators, type Shape, type Part } from './cpp-blocks';

export type Api = typeof B;
export type VisualBlock = B.Block & { shape?: Shape };

const commands = new Map(commandGroups.flatMap((group) => group.commands).map((c) => [c.name, c]));
const builtins = new Set(['delay', 'millis', 'micros', 'studioSetServoTune', 'delayMicroseconds']);
type Field = Extract<Part, { kind: 'field' }>;

function fieldFor(api: Api, part: Field, en: boolean) {
  const { initial, role } = part;
  if (
    role === 'method' ||
    (role === 'callee' &&
      (builtins.has(initial) || commands.has(initial) || Object.hasOwn(commandAliases, initial))) ||
    (role === 'function' && ['setup', 'loop'].includes(initial))
  ) {
    return new api.FieldLabelSerializable(initial);
  }
  if (role === 'flightDirection') {
    const choices = en
      ? ['Forward', 'Backward', 'Left', 'Right', 'Up', 'Down', 'Hold']
      : ['เดินหน้า', 'ถอยหลัง', 'ซ้าย', 'ขวา', 'ขึ้น', 'ลง', 'หยุดนิ่ง'];
    return new api.FieldDropdown(choices.map((label, i) => [label, String(i + 1)] as [string, string]));
  }
  const options = operators[role];
  if (options?.includes(initial)) {
    return new api.FieldDropdown(options.map((value) => [value, value] as [string, string]));
  }
  if (/^(define|reference|function|method|callee)$/.test(role)) {
    return new api.FieldTextInput(initial, (value) =>
      value && /^[\p{L}_][\p{L}\p{N}_]*$/u.test(value) ? value : null,
    );
  }
  if (role === 'number_literal') {
    return new api.FieldTextInput(initial, (value) =>
      value && /^[+-]?(?:0x[\da-f']+|0b[01']+|(?:\d[\d']*\.?[\d']*|\.\d+)(?:e[+-]?\d+)?)[ulf]*$/i.test(value)
        ? value
        : null,
    );
  }
  return new api.FieldTextInput(initial);
}

export function symbol(block: VisualBlock, role: string) {
  const field = block.shape?.parts.find((p) => p.kind === 'field' && p.role === role);
  return field?.kind === 'field' ? String(block.getFieldValue(field.name)) : '';
}

function hue(shape: Shape) {
  if (shape.mode === 'program' || shape.kind === 'function_definition') return 192;
  if (shape.kind === 'comment') return 70;
  if (shape.kind === 'declaration' || shape.kind === 'identifier') return 32;
  if (shape.kind.includes('subscript') || shape.kind === 'initializer_list') return 170;
  if (shape.kind === 'call_expression' || shape.kind === 'expression_statement') return 215;
  if (shape.mode === 'statement') return 280;
  return 125;
}

const languages = new WeakMap<B.Workspace, boolean>();

export function setBlockLanguage(workspace: B.Workspace, english: boolean) {
  languages.set(workspace, english);
}

// Labels are presentation only. The generator retains the original punctuation.
function tokenLabel(kind: string, text: string, en: boolean) {
  const label = text.trim().replace(/\s+/g, ' ');
  if (label === ';' || label === 'drone.') return '';
  if (kind === 'conditional_expression') {
    if (label === '?') return en ? 'then' : 'จริงใช้';
    if (label === ':') return en ? 'else' : 'เท็จใช้';
  }
  if (['if_statement', 'while_statement', 'function_definition'].includes(kind)) {
    if (/^if\s*\($/.test(label)) return en ? 'if' : 'ถ้า';
    if (/^while\s*\($/.test(label)) return en ? 'while' : 'ทำซ้ำขณะที่';
    if (/^}\s*else\s*\{?$/.test(label)) return en ? 'else' : 'มิฉะนั้น';
    if (/^(?:\)\s*\{?|}|\(\)\s*\{)$/.test(label)) return '';
  }
  if (kind === 'return_statement' && /^return;?$/.test(label)) return en ? 'return' : 'ออกจากฟังก์ชัน';
  return label;
}

// A picker updates the three literal reporters as one undo step. Never
// replace computed components such as rgb[index] with a fixed colour.
function colourMenu(api: Api, block: B.BlockSvg & VisualBlock, en: boolean) {
  block.customContextMenu = (menu) => {
    const row = block.shape?.kind === 'initializer_list';
    if (!row && !['ledColor', 'ledPixel'].includes(symbol(block, 'method'))) return;
    const values = block.inputList
      .filter((input) => input.connection)
      .map((input) => input.connection!.targetBlock());
    if ((row && values.length !== 3) || values.length < 3) return;
    const rgb = values.slice(-3);
    const components = rgb.map((b) => b && symbol(b, 'number_literal'));
    if (!components.every((v) => v && /^\d{1,3}$/.test(v) && Number(v) <= 255)) return;
    menu.push({
      text: en ? 'Choose LED colour' : 'เลือกสี LED',
      enabled: true,
      callback: () => {
        const picker = document.createElement('input');
        picker.type = 'color';
        picker.value = '#' + components.map((v) => Number(v).toString(16).padStart(2, '0')).join('');
        picker.onchange = () => {
          api.Events.setGroup(true);
          try {
            rgb.forEach((b, i) => {
              const component = parseInt(picker.value.slice(1 + i * 2, 3 + i * 2), 16);
              if (b?.getParent() === block) b.setFieldValue(String(component), 'F0');
            });
          } finally {
            api.Events.setGroup(false);
          }
        };
        picker.click();
      },
    });
  };
}

export function registerBlocks(api: Api) {
  for (const mode of ['program', 'statement', 'value']) {
    const type = 'cpp_' + mode;
    if (api.Blocks[type]) continue;
    api.Blocks[type] = {
      init(this: VisualBlock) {
        if (mode === 'statement') {
          this.setPreviousStatement(true);
          this.setNextStatement(true);
        } else if (mode === 'value') this.setOutput(true);
        else {
          this.setDeletable(false);
          this.appendDummyInput().appendField('Main.ino');
        }
      },
      saveExtraState(this: VisualBlock) {
        return this.shape;
      },
      loadExtraState(this: VisualBlock, shape: Shape) {
        this.shape = shape;
        this.setColour(hue(shape));
        this.setInputsInline(
          !(shape.kind === 'initializer_list' && shape.parts.filter((p) => p.kind === 'value').length > 3),
        );
        const en =
          languages.get((this.workspace as B.WorkspaceSvg).targetWorkspace ?? this.workspace) ?? false;
        if (this instanceof api.BlockSvg && !this.isInFlyout) colourMenu(api, this, en);
        const labels: (string | Field)[] = [];
        if (shape.kind === 'conditional_expression') labels.push(en ? 'if' : 'ถ้า');
        if (shape.kind === 'function_definition') labels.push(en ? 'function' : 'ฟังก์ชัน');
        const attach = (input: B.Input) => {
          for (const label of labels) {
            if (typeof label === 'string') input.appendField(label);
            else input.appendField(fieldFor(api, label, en), label.name);
          }
          labels.length = 0;
        };
        const call = shape.parts.find((p) => p.kind === 'field' && ['method', 'callee'].includes(p.role));
        const name = call?.kind === 'field' ? call.initial : '';
        const cmd = commands.get(name) ?? commands.get(commandAliases[name]);
        const known = !!cmd || builtins.has(name) || (call?.kind === 'field' && call.role === 'method');
        let argIndex = 0;
        if (cmd) this.setTooltip(en ? name : cmd.description);
        for (const part of shape.parts) {
          if (part.kind === 'token') {
            const label = tokenLabel(shape.kind, part.text, en);
            if (label && !(known && /^[(),;]+$/.test(label))) labels.push(label);
          } else if (part.kind === 'field') labels.push(part);
          else if (part.kind === 'value') {
            const arg = cmd?.args[argIndex];
            if (part.name === 'WAIT')
              labels.push(shape.wait?.stop ? (en ? 'fly (ms)' : 'บินนาน (ms)') : en ? 'wait (ms)' : 'รอ (ms)');
            else if (name === 'delay') labels.push(en ? 'time (ms)' : 'เวลา (ms)');
            else if (arg) {
              const english = arg.label.includes('ซม.')
                ? arg.label.includes('สูง')
                  ? 'height (cm)'
                  : 'distance (cm)'
                : arg.label.includes('ความเร็ว')
                  ? 'speed (1–3)'
                  : arg.label.includes('เวลา')
                    ? 'time (ms)'
                    : arg.label.includes('มุม')
                      ? 'angle (°)'
                      : name === 'setYaw'
                        ? '1 right / 2 left'
                        : '';
              const label =
                name === 'direction' && argIndex === 0
                  ? ''
                  : en
                    ? english
                    : arg.label.replace('ระดับความเร็ว', 'สปีด (1–3)');
              if (label) labels.push(label);
            }
            argIndex++;
            attach(this.appendValueInput(part.name));
          } else {
            if (labels.length) attach(this.appendDummyInput());
            this.appendStatementInput(part.name);
          }
        }
        if (shape.wait?.stop) labels.push(en ? 'then hold' : 'แล้วหยุดนิ่ง');
        if (labels.length) attach(this.appendDummyInput());
      },
    };
  }
}
