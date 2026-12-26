'use client';

import { RuleDialog } from './RuleSettings';
import { BlockChoiceMenu } from '@/language/BlockChoiceMenu';
import { blockGestures } from '@/language/block-theme';
import { useEffect, useRef, useState } from 'react';
import type * as BlocklyTypes from 'blockly';
import { flightBasics, flightWaits, flightLabel, moreGroups, directions } from './flight-toolbox';
import { commandEnglish, commandGroupEnglish, commandGroups, commandImplementation, type StudioConfig } from './catalog';
import { addRuleBlocks, defineRuleBlocks, ruleEvent, syncRuleBlocks, type RuleKey } from './rule-blocks';
import { isCallStep, isIfStep, isRepeatStep, type Mission, type Step, type UserFunction } from './program';
import { isServoPortArg, servoPorts } from './servo-ports';

type BlocklyApi = typeof import('blockly');
const keyType = 'studio_key';
const setupType = 'studio_setup';
const colorFieldType = 'studio_color_picker';
export type StudioLanguage = 'th' | 'en';
let colorFieldRegistered = false;
const rgbToHex = (red: number, green: number, blue: number) => `#${[red, green, blue].map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const hexToRgb = (hex: string) => {
  const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
  return match ? match.slice(1).map(value => Number.parseInt(value, 16)) : [255, 0, 0];
};
const keyList = Array.from({ length: 12 }, (_, index) => index + 1);
const compactArgumentLabel = (label: string, language: StudioLanguage) => {
  const thai = label.replace(/\s*\([^)]*\)/g, '').trim();
  if (label === 'ระดับความเร็ว') return language === 'th' ? 'สปีด (1–3)' : 'Speed (1–3)';
  if (label === 'ด้าน (1 ขวา / 2 ซ้าย)') return language === 'th' ? '1 ขวา / 2 ซ้าย' : '1 right / 2 left';
  if (language === 'th') return /\((ซม\.|ms|°)\)/.test(label) ? label : thai;
  if (label.includes('พอร์ต')) return 'Port';
  if (label.includes('ความสว่าง')) return 'Brightness';
  if (label.includes('index')) return 'Index';
  if (label.includes('หมายเลขมอเตอร์')) return 'Motor';
  if (label.includes('ระดับกำลัง')) return 'Power';
  if (label.includes('ระดับความเร็ว')) return 'Speed';
  if (label.includes('ทิศทาง')) return 'Direction';
  if (label.includes('ระยะ')) return 'Distance (cm)';
  if (label.includes('ความสูง')) return 'Height (cm)';
  if (label.includes('เวลา')) return 'Time (ms)';
  if (label.includes('พัลส์')) return label.includes('180') ? 'Pulse at 180°' : label.includes('0°') ? 'Pulse at 0°' : 'Pulse';
  if (label.includes('มุม')) return 'Angle';
  return thai;
};

function defineBlocks(Blockly: BlocklyApi, language: StudioLanguage) {
  if (!colorFieldRegistered) {
    class StudioColorField extends Blockly.FieldTextInput {
      static fromJson(options: Record<string, unknown>) {
        return new StudioColorField(String(options.colour ?? options.value ?? options.text ?? '#FF0000'));
      }

      constructor(value: string) {
        super(value, next => /^#[\da-f]{6}$/i.test(next ?? '') ? next.toUpperCase() : null);
      }

      // Blockly renders a field through getText_(), not getText(). Keep the
      // stored value as a hex string for code generation, but show a clickable
      // color chip inside the block.
      protected getText_() { return '●'; }

      initView() {
        super.initView();
        this.updateSwatch();
      }

      applyColour() {
        super.applyColour();
        this.updateSwatch();
      }

      protected doValueUpdate_(value: string) {
        super.doValueUpdate_(value);
        this.updateSwatch();
      }

      protected render_() {
        super.render_();
        this.updateSwatch();
      }

      protected showEditor_(event?: Event) {
        const picker = document.createElement('input');
        picker.type = 'color';
        picker.value = this.getValue() ?? '#FF0000';
        picker.setAttribute('aria-label', 'เลือกสี LED');
        Object.assign(picker.style, {
          position: 'fixed',
          left: `${event instanceof MouseEvent ? event.clientX : 0}px`,
          top: `${event instanceof MouseEvent ? event.clientY : 0}px`,
          width: '30px', height: '30px', opacity: '0.01',
          zIndex: '2147483647', pointerEvents: 'none',
        });
        document.body.appendChild(picker);
        let disposed = false;
        const dispose = () => {
          if (disposed) return;
          disposed = true;
          window.clearTimeout(safetyTimer);
          picker.removeEventListener('input', update);
          picker.removeEventListener('change', dispose);
          picker.removeEventListener('cancel', dispose);
          picker.removeEventListener('blur', dispose);
          picker.remove();
        };
        const update = () => this.setValue(picker.value.toUpperCase());
        picker.addEventListener('input', update);
        picker.addEventListener('change', dispose, { once: true });
        picker.addEventListener('cancel', dispose, { once: true });
        picker.addEventListener('blur', dispose, { once: true });
        const safetyTimer = window.setTimeout(dispose, 120_000);
        try {
          if (typeof picker.showPicker === 'function') picker.showPicker();
          else picker.click();
        } catch {
          picker.click();
        }
      }

      private updateSwatch() {
        const root = this.getSvgRoot();
        if (!root) return;
        const text = this.getTextElement();
        let swatch = root.querySelector<SVGRectElement>('[data-studio-color-swatch]');
        if (!swatch) {
          swatch = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          swatch.setAttribute('data-studio-color-swatch', '');
          swatch.setAttribute('width', '15');
          swatch.setAttribute('height', '15');
          swatch.setAttribute('rx', '3');
          swatch.setAttribute('stroke', '#ffffff');
          swatch.setAttribute('stroke-width', '1.5');
          root.insertBefore(swatch, text);
        }
        const x = Number(text.getAttribute('x') ?? 0);
        const y = Number(text.getAttribute('y') ?? 0);
        let box: { x: number; y: number; width: number; height: number } | null = null;
        try { box = text.getBBox(); } catch { /* The text is not attached yet. */ }
        text.style.visibility = 'hidden';
        swatch.setAttribute('x', String(box ? box.x + (box.width - 15) / 2 : x + 1));
        swatch.setAttribute('y', String(box ? box.y + (box.height - 15) / 2 : y - 13));
        const color = this.getValue() ?? '#FF0000';
        swatch.setAttribute('fill', color);
        swatch.style.fill = color;
        swatch.style.stroke = '#ffffff';
        root.setAttribute('aria-label', `เลือกสี LED ${this.getValue() ?? '#FF0000'}`);
        root.style.cursor = 'pointer';
      }
    }
    const registeredColorFieldType = `field_${colorFieldType}`;
    Blockly.fieldRegistry.unregister(registeredColorFieldType);
    Blockly.fieldRegistry.register(registeredColorFieldType, StudioColorField);
    colorFieldRegistered = true;
  }

  Blockly.Blocks[keyType] = {
      init(this: BlocklyTypes.Block) {
        const field = new Blockly.FieldDropdown(() => {
          const workspace = this.workspace as BlocklyTypes.WorkspaceSvg;
          const used = new Set(workspace.getTopBlocks(false).filter(block => block.type === keyType && block !== this)
            .map(block => Number(block.getFieldValue('KEY'))));
          const options = keyList.filter(key => !used.has(key)).map(key => [language === 'th' ? `กดคีย์รีโมต K${key}` : `Press key K${key}`, String(key)] as [string, string]);
          return options.length ? options : [[language === 'th' ? 'ไม่มี KEY ว่าง' : 'No free key', '1']];
        });
        this.appendDummyInput().appendField(language === 'th' ? 'ปุ่มรีโมต' : 'Remote key').appendField(field, 'KEY');
        this.appendStatementInput('SINGLE').appendField(language === 'th' ? '1 · กดครั้งเดียว' : '1 · Single press');
        this.appendStatementInput('DOUBLE').appendField(language === 'th' ? '2 · กดสองครั้ง' : '2 · Double press');
        this.setColour('#2878D0');
        this.setTooltip(() => {
          const key = this.getFieldValue('KEY');
          return `K${key} ใช้ได้ทั้งสองรูปแบบ: กดครั้งเดียวจะทำคำสั่งในช่อง 1 และกดสองครั้งจะทำคำสั่งในช่อง 2\n\nคำสั่ง Arduino:\ndrone.onKeyTap(Arduino::KEY_${key}, key${key}, key${key}Double);`;
        });
      },
    };
  Blockly.Blocks.studio_if_else = {
    init(this: BlocklyTypes.Block) {
      this.appendDummyInput().appendField(language === 'th' ? 'ถ้าความสูง' : 'If height').appendField(new Blockly.FieldDropdown([
        ['มากกว่า', '>'], ['ตั้งแต่', '>='], ['น้อยกว่า', '<'], ['ไม่เกิน', '<='], ['เท่ากับ', '=='], ['ไม่เท่ากับ', '!='],
      ].map(([thai, value]) => [language === 'th' ? thai : ({ '>': 'above', '>=': 'at least', '<': 'below', '<=': 'at most', '==': 'equal', '!=': 'not equal' } as Record<string, string>)[value], value] as [string, string])), 'OP').appendField(new Blockly.FieldNumber(120, 0, 500, 1), 'VALUE').appendField(language === 'th' ? 'ซม.' : 'cm');
      this.appendStatementInput('DO').appendField(language === 'th' ? 'ทำ' : 'Then');
      this.appendStatementInput('ELSE').appendField(language === 'th' ? 'มิฉะนั้น' : 'Else');
      this.setPreviousStatement(true); this.setNextStatement(true); this.setColour('#8A5BD3');
      this.setTooltip(() => `เลือกจากความสูงที่รีโมตส่งต่อมา ถ้าไม่มีค่าจะไปทาง else\n\nC++:\nif (drone.heightCm() ${this.getFieldValue('OP')} ${this.getFieldValue('VALUE')}) { ... } else { ... }`);
    },
  };
  Blockly.Blocks[setupType] = {
    init(this: BlocklyTypes.Block) {
      this.appendDummyInput().appendField('setup() · beginDefault()');
      this.appendStatementInput('BODY').appendField(language === 'th' ? 'คำสั่งตอนเริ่ม' : 'Startup actions');
      this.setColour('#3E8E68');
      this.setTooltip('โค้ดในส่วนนี้จะอยู่ใน setup() หลัง drone.beginDefault() และทำงานครั้งเดียวตอนเปิดบอร์ด');
    },
  };
  Blockly.Blocks.studio_repeat = {
    init(this: BlocklyTypes.Block) {
      this.appendDummyInput().appendField(language === 'th' ? 'ทำซ้ำ' : 'Repeat').appendField(new Blockly.FieldNumber(3, 0, 100, 1), 'COUNT').appendField(language === 'th' ? 'ครั้ง' : 'times');
      this.appendStatementInput('DO').appendField(language === 'th' ? 'คำสั่ง' : 'Commands');
      this.setPreviousStatement(true); this.setNextStatement(true); this.setColour('#D78320');
      this.setTooltip(() => `ทำคำสั่งที่ต่ออยู่ซ้ำตามจำนวนครั้ง\n\nC++:\nfor (uint8_t i = 0; i < ${this.getFieldValue('COUNT')}; i++) { ... }`);
    },
  };
  Blockly.Blocks.studio_function = {
    init(this: BlocklyTypes.Block) {
      this.appendDummyInput().appendField(language === 'th' ? 'ฟังก์ชัน' : 'function').appendField(new Blockly.FieldTextInput('armOpenDown'), 'NAME');
      this.appendStatementInput('BODY').appendField(language === 'th' ? 'คำสั่ง' : 'Commands');
      this.setColour('#5B6DA5');
      this.setTooltip(() => `ฟังก์ชันที่เรียกซ้ำจากภารกิจอื่นได้\n\nC++:\nvoid ${this.getFieldValue('NAME')}() { ... }`);
    },
  };
  Blockly.Blocks.studio_call = {
    init(this: BlocklyTypes.Block) {
      this.appendDummyInput().appendField(language === 'th' ? 'เรียกฟังก์ชัน' : 'call function').appendField(new Blockly.FieldTextInput('armOpenDown'), 'NAME');
      this.setPreviousStatement(true); this.setNextStatement(true); this.setColour('#5B6DA5');
      this.setTooltip(() => `เรียกใช้ฟังก์ชัน ${this.getFieldValue('NAME')}\n\nC++:\n${this.getFieldValue('NAME')}();`);
    },
  };
  const commands=commandGroups.flatMap(group=>group.commands);
  const direction=commands.find(c=>c.name==='direction')!;
  const blockCommands=[...commands,{...direction,name:'timedDirection',label:'บินตามเวลาแล้วหยุดนิ่ง'}];
  const definitions = blockCommands.map(command => {
    const isStripColor = command.name === 'ledColor';
    const isPixelColor = command.name === 'ledPixel';
    const englishArgs = (offset = 0) => command.args.slice(offset).map(arg => compactArgumentLabel(arg.label, language));
    const labels = isStripColor
      ? [compactArgumentLabel(command.args[0].label, language), language === 'th' ? 'สี' : 'Color']
      : isPixelColor
        ? [compactArgumentLabel(command.args[0].label, language), compactArgumentLabel(command.args[1].label, language), language === 'th' ? 'สี' : 'Color']
        : englishArgs();
    const ledPortOptions = [...servoPorts].sort((a, b) => Number(b.number === 5) - Number(a.number === 5));
    const portDropdown = { type: 'field_dropdown', name: 'ARG0', options: ledPortOptions.map(port => [port.name, String(port.number)]) };
    const args0 = isStripColor
      ? [portDropdown, { type: `field_${colorFieldType}`, name: 'COLOR', colour: rgbToHex(command.args[1].value, command.args[2].value, command.args[3].value) }]
      : isPixelColor
        ? [
          portDropdown,
          { type: 'field_number', name: 'ARG1', value: command.args[1].value, min: command.args[1].min, max: command.args[1].max, precision: 1 },
          { type: `field_${colorFieldType}`, name: 'COLOR', colour: rgbToHex(command.args[2].value, command.args[3].value, command.args[4].value) },
        ]
        : command.args.map((arg, index) => {
          const ledPort = command.name.startsWith('led') && index === 0;
          const servoPort = isServoPortArg(command.name, index) || ledPort;
          if((command.name==='direction'||command.name==='timedDirection') && index===0) return {type:'field_dropdown',name:'ARG0',options:(language==='th'?['เดินหน้า','ถอยหลัง','ซ้าย','ขวา','ขึ้น','ลง','หยุดนิ่ง']:['Forward','Backward','Left','Right','Up','Down','Hold']).map((label,i)=>[label,String(i+1)])};
          return servoPort
            ? { type: 'field_dropdown', name: `ARG${index}`, options: (ledPort ? ledPortOptions : servoPorts).map(port => [port.name, String(port.number)]) }
            : { type: 'field_number', name: `ARG${index}`, value: arg.value, min: arg.min, max: arg.max, precision: arg.decimal ? 0.01 : 1 };
        });
    const commandLabel = command.name === 'wait' ? (language === 'th' ? 'รอ (delay)' : 'Wait (delay)') : language === 'th' ? command.label : commandEnglish(command.name);
    // Three or more values in a row make a block wider than the workspace: give each its own line.
    const stacked = args0.length >= 3;
    const message0 = stacked
      ? `${commandLabel} ${args0.map((_, index) => `%${index * 2 + 1} ${labels[index]} %${index * 2 + 2}`).join(' ')}`
      : `${commandLabel}${labels.length ? ` · ${labels.map((label, index) => `%${index + 1} ${label}`).join(' · ')}` : ''}`;
    return ({
    type: `studio_${command.name}`,
    message0,
    ...(args0.length ? { args0: stacked ? args0.flatMap(field => [{ type: 'input_end_row' }, field]) : args0, inputsInline: true } : {}),
    previousStatement: null, nextStatement: null, colour: '#2878D0', tooltip: command.description,
  });
  });
  for (const definition of definitions) {
      Blockly.common.defineBlocksWithJsonArray([definition]);
      const blockDefinition = Blockly.Blocks[definition.type];
      const initialize = blockDefinition.init;
      const command = blockCommands.find(entry => `studio_${entry.name}` === definition.type)!;
      Blockly.Blocks[definition.type] = {
        ...blockDefinition,
        init(this: BlocklyTypes.Block) {
          initialize?.call(this);
          const timed=command.name==='timedDirection';
          const ms=timed?1000:flightWaits.get(command.name);
          if(ms!==undefined){
            const label=timed?(language==='th'?'บินนาน (ms)':'Fly (ms)'):(language==='th'?'รอ (ms)':'Wait (ms)');
            this.appendDummyInput().appendField(label).appendField(new Blockly.FieldNumber(ms,0,30000,1),'WAIT');
          }
          command.args.forEach((argument, index) => { if (isServoPortArg(command.name, index)) this.setFieldValue(String(argument.value), `ARG${index}`); });
          this.setTooltip(() => {
            const args = command.name === 'ledColor'
              ? [Number(this.getFieldValue('ARG0')), ...hexToRgb(String(this.getFieldValue('COLOR')))]
              : command.name === 'ledPixel'
                ? [Number(this.getFieldValue('ARG0')), Number(this.getFieldValue('ARG1')), ...hexToRgb(String(this.getFieldValue('COLOR')))]
                : command.args.map((_, index) => Number(this.getFieldValue(`ARG${index}`)));
            const values = args.length ? args : command.args.map(argument => argument.value);
            const delay=Number(this.getFieldValue('WAIT'));
            if(timed)return `drone.direction(${values.join(', ')});\ndrone.wait(${delay});\ndrone.posHold(2);`;
            if(ms!==undefined)return `drone.${command.name}(${values.join(', ')});`+(delay?`\ndrone.wait(${delay});`:'');
            return `${command.description}\n\nคำสั่ง Arduino:\n${commandImplementation(command.name, values)}`;
          });
        },
    };
  }
}

function toolboxXml(language: StudioLanguage) {
  const escapeXml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const basic=flightBasics.map(({name})=>`<block type="studio_${name}"/>`).join('');
  const timed=directions.map((_,i)=>`<block type="studio_timedDirection"><field name="ARG0">${i+1}</field></block>`).join('');
  const categories = `<category name="${flightLabel(language==='en')}" colour="#2878D0">${basic}</category><category name="${language==='en'?'Fly by time':'บินตามเวลา'}" colour="#2878D0">${timed}</category>` + moreGroups.map(group => `<category name="${escapeXml(language === 'th' ? (group.label === 'ไฟ LED · NeoPixel' ? 'ไฟ LED' : group.label) : commandGroupEnglish[group.label] ?? group.label)}" colour="#2878D0">${group.commands
    .map(command => `<block type="studio_${command.name}"/>`).join('')}</category>`).join('');
  const basics = language === 'th'
    ? ['ปุ่มรีโมต', 'ฟังก์ชัน', 'เงื่อนไข', 'วนซ้ำ']
    : ['Keys', 'Functions', 'Logic', 'Loops'];
  return `<xml xmlns="https://developers.google.com/blockly/xml"><category name="${basics[0]}" colour="#2878D0"><block type="${keyType}"/></category><category name="${basics[1]}" colour="#5B6DA5"><block type="studio_function"><field name="NAME">armOpenDown</field></block><block type="studio_call"/></category><category name="${basics[2]}" colour="#8A5BD3"><block type="studio_if_else"/></category><category name="${basics[3]}" colour="#D78320"><block type="studio_repeat"/></category>${categories}</xml>`;
}

function studioTheme(Blockly: BlocklyApi, host: HTMLElement) {
  const styles = getComputedStyle(host);
  const token = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  return Blockly.Theme.defineTheme('drone-studio-blocks', {
    base: Blockly.Themes.Zelos,
    name: 'drone-studio-blocks',
    startHats: false,
    componentStyles: {
      workspaceBackgroundColour: token('--canvas', '#f4f5f6'),
      toolboxBackgroundColour: token('--surface-2', '#eef0f2'),
      toolboxForegroundColour: token('--foreground', '#202124'),
      flyoutBackgroundColour: token('--surface', '#fff'),
      flyoutForegroundColour: token('--foreground', '#202124'),
      scrollbarColour: token('--muted-foreground', '#777'),
      insertionMarkerColour: token('--brand-blue', '#2878d0'),
      insertionMarkerOpacity: 0.25, scrollbarOpacity: 0.45, cursorColour: token('--brand-blue', '#2878d0'),
    },
    fontStyle: { family: styles.fontFamily || 'sans-serif', weight: '600', size: 14 },
  });
}

function readWorkspace(workspace: BlocklyTypes.WorkspaceSvg, original: Mission[]): Mission[] {
  function readSteps(first: BlocklyTypes.Block | null): Step[] {
    const steps: Step[] = [];
    let block = first;
    while (block) {
      if (block.type === 'studio_if_else') {
        steps.push({ kind: 'if', sensor: 'heightCm', operator: block.getFieldValue('OP') as '>' | '>=' | '<' | '<=' | '==' | '!=',
          value: Number(block.getFieldValue('VALUE')), then: readSteps(block.getInputTargetBlock('DO')),
          otherwise: readSteps(block.getInputTargetBlock('ELSE')) });
      } else if (block.type === 'studio_repeat') {
        steps.push({ kind: 'repeat', count: Number(block.getFieldValue('COUNT')), steps: readSteps(block.getInputTargetBlock('DO')) });
      } else if (block.type === 'studio_call') {
        steps.push({ kind: 'call', name: String(block.getFieldValue('NAME')).trim() });
      } else {
        const timed=block.type==='studio_timedDirection';
        const name = timed?'direction':block.type.replace(/^studio_/, '');
        const entry = commandGroups.flatMap(group => group.commands).find(command => command.name === name);
        if (entry) {
          const args = name === 'ledColor'
            ? [Number(block.getFieldValue('ARG0')), ...hexToRgb(String(block.getFieldValue('COLOR')))]
            : name === 'ledPixel'
              ? [Number(block.getFieldValue('ARG0')), Number(block.getFieldValue('ARG1')), ...hexToRgb(String(block.getFieldValue('COLOR')))]
              : entry.args.map((_, index) => Number(block!.getFieldValue(`ARG${index}`)));
          steps.push({ name, args });
          const delay=Number(block.getFieldValue('WAIT'));
          if(delay>0||timed||block.data==='explicit-wait')steps.push({name:'wait',args:[delay]});
          if(timed)steps.push({name:'posHold',args:[2]});
        }
      }
      block = block.getNextBlock();
    }
    return steps;
  }
  const functions: UserFunction[] = workspace.getTopBlocks(false).filter(block => block.type === 'studio_function')
    .map(block => ({ name: String(block.getFieldValue('NAME')).trim(), steps: readSteps(block.getInputTargetBlock('BODY')) }))
    .filter((fn, index, all) => /^[A-Za-z][A-Za-z_0-9]{0,63}$/.test(fn.name) && all.findIndex(item => item.name === fn.name) === index);
  const setupBlock = workspace.getTopBlocks(false).find(block => block.type === setupType);
  const setupSteps = readSteps(setupBlock?.getInputTargetBlock('BODY') ?? null);
  const result: Mission[] = [];
  for (const root of workspace.getTopBlocks(false).filter(block => block.type === keyType)) {
    const key = Number(root.getFieldValue('KEY'));
    for (const [doubleTap, input] of [[false, 'SINGLE'], [true, 'DOUBLE']] as const) {
      const previous = original.find(mission => mission.key === key && mission.doubleTap === doubleTap);
      result.push({ ...previous, key, doubleTap, steps: readSteps(root.getInputTargetBlock(input)), setupSteps, functions });
    }
  }
  return result;
}

function loadWorkspace(Blockly: BlocklyApi, workspace: BlocklyTypes.WorkspaceSvg, missions: Mission[]) {
  function* createSteps(steps:Step[]) {
    for(let i=0;i<steps.length;i++){
      const step=steps[i],wait=steps[i+1],hold=steps[i+2];
      if ('args' in step && wait && 'args' in wait && wait.name==='wait') {
        const timed=step.name==='direction' && hold && 'args' in hold && hold.name==='posHold' && hold.args[0]===2;
        if(timed||flightWaits.has(step.name)){
          yield createStep(step,wait.args[0],!!timed);
          i+=timed?2:1;
          continue;
        }
      }
      yield createStep(step);
    }
  }
  function createStep(step: Step, wait?:number,timed=false): BlocklyTypes.Block {
    const type = isIfStep(step) ? 'studio_if_else' : isRepeatStep(step) ? 'studio_repeat' : isCallStep(step) ? 'studio_call' : `studio_${(step as Extract<Step, { name: string }>).name}`;
    const block = workspace.newBlock(timed?'studio_timedDirection':type);
    if(block.getField('WAIT')){
      block.setFieldValue(String(wait??0),'WAIT');
      if(wait===0)block.data='explicit-wait';
    }
    if (isIfStep(step)) {
      block.setFieldValue(step.operator, 'OP'); block.setFieldValue(String(step.value), 'VALUE');
      block.initSvg(); block.render();
      const connectBranch = (input: string, children: Step[]) => {
        let connection = block.getInput(input)?.connection;
        for (const nested of createSteps(children)) {
          if (connection && nested.previousConnection) connection.connect(nested.previousConnection);
          connection = nested.nextConnection;
        }
      };
      connectBranch('DO', step.then); connectBranch('ELSE', step.otherwise);
      return block;
    }
    if (isRepeatStep(step)) {
      block.setFieldValue(String(step.count), 'COUNT');
      block.initSvg(); block.render();
      let connection = block.getInput('DO')?.connection;
      for (const nested of createSteps(step.steps)) {
        if (connection && nested.previousConnection) connection.connect(nested.previousConnection);
        connection = nested.nextConnection;
      }
      return block;
    }
    if (isCallStep(step)) {
      block.setFieldValue(step.name, 'NAME'); block.initSvg(); block.render();
      return block;
    }
    if (step.name === 'ledColor') {
      block.setFieldValue(String(step.args[0] ?? 5), 'ARG0');
      block.setFieldValue(rgbToHex(step.args[1] ?? 255, step.args[2] ?? 0, step.args[3] ?? 0), 'COLOR');
    } else if (step.name === 'ledPixel') {
      block.setFieldValue(String(step.args[0] ?? 5), 'ARG0');
      block.setFieldValue(String(step.args[1] ?? 0), 'ARG1');
      block.setFieldValue(rgbToHex(step.args[2] ?? 255, step.args[3] ?? 0, step.args[4] ?? 0), 'COLOR');
    } else {
      step.args.forEach((value, index) => block.setFieldValue(String(value), `ARG${index}`));
    }
    block.initSvg(); block.render();
    return block;
  }
  Blockly.Events.disable();
  try {
    workspace.clear();
    const setupBlock = workspace.newBlock(setupType);
    setupBlock.initSvg(); setupBlock.render();
    let setupConnection = setupBlock.getInput('BODY')?.connection;
    const setupSteps = missions.find(mission => mission.setupSteps?.length)?.setupSteps ?? [];
    for (const block of createSteps(setupSteps)) {
      if (setupConnection && block.previousConnection) setupConnection.connect(block.previousConnection);
      setupConnection = block.nextConnection as BlocklyTypes.RenderedConnection | null;
    }
    setupBlock.moveBy(24, 24);
    const setupHeight = setupBlock.getHeightWidth().height;
    const functions = [...new Map(missions.flatMap(mission => mission.functions ?? []).map(fn => [fn.name, fn])).values()];
    let functionRowHeight = 0;
    let functionRowsHeight = 0;
    functions.forEach((fn, index) => {
      const block = workspace.newBlock('studio_function');
      block.setFieldValue(fn.name, 'NAME'); block.initSvg(); block.render();
      let connection = block.getInput('BODY')?.connection;
      for (const nested of createSteps(fn.steps)) {
        if (connection && nested.previousConnection) connection.connect(nested.previousConnection);
        connection = nested.nextConnection;
      }
      functionRowHeight = Math.max(functionRowHeight, block.getHeightWidth().height);
      block.moveBy(24 + (index % 2) * 380, 24 + setupHeight + 36 + functionRowsHeight);
      if (index % 2 === 1 || index === functions.length - 1) {
        functionRowsHeight += functionRowHeight + 36;
        functionRowHeight = 0;
      }
    });
    const keys = [...new Set(missions.map(mission => mission.key))];
    const keysY = 24 + setupHeight + 36 + functionRowsHeight + (functions.length ? 24 : 0);
    for (const key of keys.length ? keys : [1]) {
      const root = workspace.newBlock(keyType);
      root.setFieldValue(String(key), 'KEY'); root.initSvg(); root.render();
      for (const [doubleTap, input] of [[false, 'SINGLE'], [true, 'DOUBLE']] as const) {
        const mission = missions.find(item => item.key === key && item.doubleTap === doubleTap);
        let connection = root.getInput(input)?.connection;
        for (const block of createSteps(mission?.steps ?? [])) {
          if (connection && block.previousConnection) connection.connect(block.previousConnection);
          connection = block.nextConnection as BlocklyTypes.RenderedConnection | null;
        }
      }
      root.moveBy(24 + (keys.indexOf(key) % 2) * 380, keysY + Math.floor(keys.indexOf(key) / 2) * 300);
    }
    workspace.render();
  } finally { Blockly.Events.enable(); }
}

export function StudioBlockEditor({ onOpenCpp, missions, onChange, config, onConfigChange, language, onLanguageChange }: {
  onOpenCpp: () => void;
  config: StudioConfig;
  onConfigChange: (name: RuleKey, value: number) => void;
  missions: Mission[];
  onChange: (missions: Mission[]) => void;
  language: StudioLanguage;
  onLanguageChange: (language: StudioLanguage) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const workspaceRef = useRef<BlocklyTypes.WorkspaceSvg | null>(null);
  const callback = useRef(onChange);
  const missionsRef = useRef(missions);
  const serialized = JSON.stringify(missions);
  const loaded = useRef('');
  const configRef = useRef(config);
  const configCallback = useRef(onConfigChange);
  useEffect(() => { callback.current = onChange; missionsRef.current = missions; }, [missions, onChange]);
  useEffect(() => {
    configRef.current = config;
    configCallback.current = onConfigChange;
    const workspace = workspaceRef.current;
    if (workspace) void import('blockly').then(Blockly => { if (workspaceRef.current === workspace) syncRuleBlocks(Blockly, workspace, config); });
  }, [config, onConfigChange]);

  useEffect(() => {
    let disposed = false;
    let workspace: BlocklyTypes.WorkspaceSvg | null = null;
    let observer: ResizeObserver | undefined;
    let flyoutObserver: MutationObserver | undefined;
    let themeObserver: MutationObserver | undefined;
    let releaseGestures: (()=>void) | undefined;
    let closeFlyoutButton: HTMLButtonElement | null = null;
    void import('blockly').then(Blockly => {
      if (disposed || !host.current) return;
      defineBlocks(Blockly, language);
      defineRuleBlocks(Blockly, language);
      workspace = Blockly.inject(host.current, {
        media: '/blockly/',
        toolbox: toolboxXml(language), renderer: 'zelos', theme: studioTheme(Blockly, host.current),
        grid: { spacing: 24, length: 3, colour: '#d7dce0', snap: true },
        zoom: { controls: true, pinch: true, wheel: true, startScale: host.current.clientWidth < 600 ? 0.68 : 0.9, maxScale: 1.5, minScale: 0.45, scaleSpeed: 1.1 },
        move: { scrollbars: true, drag: true, wheel: true }, trashcan: true, sounds: false,
      });
      workspaceRef.current = workspace;
      releaseGestures = blockGestures(host.current, workspace);
      themeObserver = new MutationObserver(()=>{
        if (workspace && host.current) workspace.setTheme(studioTheme(Blockly,host.current));
      });
      themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-desktop-theme','style']});
      const toolbox = workspace.getToolbox();
      const flyout = toolbox?.getFlyout() as BlocklyTypes.Flyout | null | undefined;
      if (flyout) {
        // A narrow window has no room for a drawer that stays open over the program.
        // Keep the drawer open on touch screens so users can drag several blocks without reopening it.
        flyout.autoClose = false;
        // Keep the command drawer at a steady size while the main workspace zooms.
        flyout.getFlyoutScale = () => host.current && host.current.clientWidth < 420 ? 0.72 : host.current && host.current.clientWidth < 760 ? 0.8 : 0.88;
      }
      if (host.current.clientWidth >= 760) toolbox?.selectItemByPosition(4);
      closeFlyoutButton = document.createElement('button');
      closeFlyoutButton.type = 'button';
      closeFlyoutButton.textContent = language === 'th' ? 'ปิดแผงคำสั่ง' : 'Close toolbox';
      closeFlyoutButton.setAttribute('aria-label', language === 'th' ? 'ปิดแผงคำสั่งบล็อก' : 'Close block toolbox');
      closeFlyoutButton.className = 'absolute z-30 hidden min-h-11 squircle-lg border border-line bg-surface px-3 text-xs font-semibold text-foreground shadow-md hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-blue';
      closeFlyoutButton.addEventListener('click', () => workspace?.getToolbox()?.clearSelection());
      host.current.appendChild(closeFlyoutButton);
      const positionFlyoutButton = () => {
        if (!host.current || !closeFlyoutButton) return;
        const flyoutOpen = Boolean(flyout?.isVisible());
        host.current.querySelectorAll<SVGElement>('.blocklyFlyoutScrollbar, .blocklyFlyout .blocklyScrollbarVertical')
          .forEach(scrollbar => {
            const display = flyoutOpen ? '' : 'none';
            if (scrollbar.style.display !== display) scrollbar.style.display = display;
          });
        const background = host.current.querySelector<SVGGraphicsElement>('.blocklyFlyoutBackground');
        const rect = background?.getBoundingClientRect();
        const hostRect = host.current.getBoundingClientRect();
        if (!flyoutOpen || !rect || rect.width === 0 || rect.height === 0) {
          closeFlyoutButton.classList.add('hidden');
          return;
        }
        closeFlyoutButton.classList.remove('hidden');
        const left = Math.max(8, Math.min(hostRect.width - 148, rect.right - hostRect.left - 132));
        const top = Math.max(8, rect.top - hostRect.top + 8);
        if (closeFlyoutButton.style.left !== `${left}px`) closeFlyoutButton.style.left = `${left}px`;
        if (closeFlyoutButton.style.top !== `${top}px`) closeFlyoutButton.style.top = `${top}px`;
      };
      flyoutObserver = new MutationObserver(() => requestAnimationFrame(positionFlyoutButton));
      flyoutObserver.observe(host.current, { subtree: true, childList: true, attributes: true, attributeFilter: ['transform', 'style', 'class'] });
      requestAnimationFrame(positionFlyoutButton);
      loadWorkspace(Blockly, workspace, missionsRef.current);
      addRuleBlocks(Blockly, workspace, configRef.current);
      loaded.current = JSON.stringify(missionsRef.current);
      workspace.addChangeListener(event => {
        if (event.isUiEvent || event.type === Blockly.Events.FINISHED_LOADING) return;
        const rule = ruleEvent(Blockly, workspace!, event);
        if (rule) { if (rule.change) configCallback.current(rule.change.name, rule.change.value); return; }
        const next = readWorkspace(workspace!, missionsRef.current);
        loaded.current = JSON.stringify(next);
        callback.current(next);
      });
      observer = new ResizeObserver(() => { if (workspace) Blockly.svgResize(workspace); positionFlyoutButton(); });
      observer.observe(host.current);
    }).catch(() => {});
    return () => { disposed = true; observer?.disconnect(); flyoutObserver?.disconnect(); themeObserver?.disconnect(); releaseGestures?.(); closeFlyoutButton?.remove(); workspace?.dispose(); workspaceRef.current = null; };
  }, [language]);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace || serialized === loaded.current) return;
    import('blockly').then(Blockly => {
      if (workspaceRef.current !== workspace || serialized === loaded.current) return;
      loadWorkspace(Blockly, workspace, missions);
      addRuleBlocks(Blockly, workspace, configRef.current);
      loaded.current = serialized;
    });
  }, [missions, serialized]);

  return <div className={full ? 'fixed inset-0 z-50 flex flex-col overflow-hidden bg-canvas' : 'flex h-full min-h-0 w-full flex-col overflow-hidden'}>
    <div className="flex min-h-9 shrink-0 flex-wrap items-center justify-end gap-1 border-b border-line bg-surface px-2 py-1">
      <RuleDialog config={config} language={language} change={onConfigChange}/>
      <button type="button" onClick={() => { const rule = workspaceRef.current?.getBlocksByType('studio_rule_land', false)[0]; if (rule) workspaceRef.current?.centerOnBlock(rule.id); }} className="min-h-7 squircle-lg border border-line px-2.5 text-xs font-semibold hover:bg-surface-2">{language === 'th' ? 'ไปที่กฎของบอร์ด' : 'Board rules'}</button>
      <button type="button" onClick={() => { const program = workspaceRef.current?.getBlocksByType(keyType, false)[0]; if (program) workspaceRef.current?.centerOnBlock(program.id); }} className="min-h-7 squircle-lg border border-line px-2.5 text-xs font-semibold hover:bg-surface-2">{language === 'th' ? 'ไปที่โปรแกรม' : 'Program'}</button>
      <button type="button" onClick={onOpenCpp} className="min-h-7 squircle-lg border border-line px-2.5 text-xs font-semibold hover:bg-surface-2">{language === 'th' ? 'บล็อก C++' : 'C++ blocks'}</button>
      <button type="button" onClick={() => workspaceRef.current?.zoomToFit()} className="min-h-7 squircle-lg border border-line px-2.5 text-xs font-semibold hover:bg-surface-2">{language === 'th' ? 'ดูทั้งหมด' : 'Fit all'}</button>
      <button type="button" aria-pressed={full} onClick={() => setFull(value => !value)} className="mr-auto min-h-7 squircle-lg border border-line px-2.5 text-xs font-semibold hover:bg-surface-2">{full ? (language === 'th' ? 'ออกจากเต็มจอ' : 'Exit full screen') : (language === 'th' ? 'เต็มจอ' : 'Full screen')}</button>
      <span className="mr-1 text-xs text-muted-foreground">{language === 'th' ? 'ภาษา' : 'Language'}</span>
      <button type="button" onClick={() => onLanguageChange('th')} aria-pressed={language === 'th'} className={`min-h-7 squircle-lg px-2.5 text-xs font-semibold ${language === 'th' ? 'bg-emphasis text-emphasis-foreground' : 'text-muted-foreground hover:bg-surface-2'}`}>ไทย</button>
      <button type="button" onClick={() => onLanguageChange('en')} aria-pressed={language === 'en'} className={`min-h-7 squircle-lg px-2.5 text-xs font-semibold ${language === 'en' ? 'bg-emphasis text-emphasis-foreground' : 'text-muted-foreground hover:bg-surface-2'}`}>EN</button>
    </div>
    <BlockChoiceMenu host={host} workspace={workspaceRef} />
    <div ref={host} aria-label={language === 'th' ? 'โปรแกรมบล็อกการบิน' : 'Flight block program'} className="flight-blockly studio-blockly relative min-h-0 flex-1 overflow-hidden" />
  </div>;
}
