import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { CPU, avrInstruction } from 'avr8js';
import { commands } from './catalog';
import { commandAliases, type CommandStep, type Mission } from './program';

const run = promisify(execFile);
const methods = [...commands.values()];
const keys = Array.from({ length: 12 }, (_, i) => i + 1);

// The bridge writes arguments to unused ATmega328P I/O addresses, then strobes
// the command register. Only AVR machine code runs, never a host executable.
const bridge = `
#pragma once
#include <Arduino.h>
#define SIM_REG(n) (*(volatile uint8_t*)(n))
#define SIM_ARG(i) (*(volatile int32_t*)(0xc8 + 4*(i)))
#undef PORT1
#undef PORT2
#undef PORT3
#undef PORT4
#undef PORT5
#undef PORT6
enum { PORT1=1, PORT2, PORT3, PORT4, PORT5, PORT6 };
typedef void (*Handler)();
static Handler handlers[24];
static void bindKey(int k, Handler a, Handler b=nullptr) {
  if (k<1 || k>12) return;
  handlers[2*k-2]=a; handlers[2*k-1]=b;
}
unsigned long millis() { SIM_REG(0xf0)=250; return SIM_ARG(0); }
unsigned long micros() { SIM_REG(0xf0)=249; return SIM_ARG(0); }
void delay(unsigned long ms) { SIM_ARG(0)=ms; SIM_REG(0xf0)=251; }
void delayMicroseconds(unsigned int us) { SIM_ARG(0)=us; SIM_REG(0xf0)=248; }
struct Arduino {
  enum { ${keys.map(k => `KEY_${k}=${k}`).join(',')} };
  bool cancelled() { return false; }
  void service() {}
  void keyDo(int k, Handler h) { bindKey(k,h); }
  void keyDoTap(int k, Handler a, Handler b) { bindKey(k,a,b); }
  int get_height_cm() { SIM_REG(0xf0)=247; return SIM_ARG(0); }
};
struct DroneEasy : Arduino {
  void beginDefault() {}
  void begin() {}
  void poll() {}
  void ledService() {}
  int heightCm() { return get_height_cm(); }
  int readGroundDistanceCm() { return heightCm(); }
  int readStableGroundDistanceCm() { return heightCm(); }
  bool wait(unsigned long ms) { delay(ms); return true; }
  void onKey(int k, Handler h) { bindKey(k,h); }
  void onKeyTap(int k, Handler a, Handler b) { bindKey(k,a,b); }
  ${keys.map(k => `void onKey${k}(Handler h) { bindKey(${k},h); }`).join('\n')}
  void ledColor(int r,int g,int b) { ledColor(5,r,g,b); }
  void ledBrightness(int b) { ledBrightness(5,b); }
  ${methods.map(({name,args}, i) => {
    if (['poll','wait','heightCm','readGroundDistanceCm','readStableGroundDistanceCm'].includes(name)) return '';
    const params = args.map((a,j) => `long v${j}${a.optional && args.slice(j).every(x=>x.optional) ? '=' + a.value : ''}`);
    return `bool ${name}(${params.join(',')}) {
      ${args.map((_,j) => `SIM_ARG(${j})=v${j};`).join(' ')}
      SIM_REG(0xf0)=${i+1}; return true;
    }`;
  }).join('\n')}
};
struct StudioBoard : DroneEasy {
  ${Object.entries(commandAliases).filter(([alias,name]) => alias !== 'get_height_cm' && alias !== 'delay' && commands.has(name)).map(([alias,name]) =>
    `template<class... Args> bool ${alias}(Args... args) { return ${name}(args...); }`).join('\n')}
};
static StudioBoard drone;
static StudioBoard* pArduino=&drone;
bool studioSetServoTune(uint8_t port,int pulse) {
  if(port<1 || port>6 || pulse<300 || pulse>3000) return false;
  return drone.servoRelease(port,pulse);
}
${keys.map(k => `void key${k}() __attribute__((weak)); void key${k}Double() __attribute__((weak));`).join('\n')}
void setup() __attribute__((weak));
void loop() __attribute__((weak));
int main() {
  if(setup) setup();
  if(loop) loop();
  else {
    ${keys.map(k => `if(!handlers[${2*k-2}] && !handlers[${2*k-1}]) bindKey(${k},key${k},key${k}Double);`).join('\n')}
  }
  for(uint8_t i=0;i<24;i++) if(handlers[i]) { SIM_ARG(0)=i; SIM_REG(0xf0)=252; }
  SIM_REG(0xf0)=253;
  uint8_t selected=SIM_REG(0xf1);
  if(selected<24 && handlers[selected]) handlers[selected]();
  SIM_REG(0xf0)=254;
  for(;;) {}
}
`;

async function bundled(dir: string) {
  const [version] = (await readdir(dir)).filter(name => /^\d/.test(name)).sort().reverse();
  if (!version) throw new Error('ไม่พบชุดคอมไพล์ Arduino AVR');
  return join(dir, version);
}

export async function compilePreview(source: string, resources: string, signal?: AbortSignal) {
  const base = join(resources, 'arduino/data/packages/arduino');
  const bin = join(await bundled(join(base,'tools/avr-gcc')), 'bin');
  const core = await bundled(join(base,'hardware/avr'));
  const tool = (name: string) => join(bin, name + (process.platform === 'win32' ? '.exe' : ''));
  const cwd = await mkdtemp(join(tmpdir(),'studio-avr-'));
  const options = { cwd, signal, timeout: 12000, maxBuffer: 128000, windowsHide: true };
  try {
    await writeFile(join(cwd,'DroneEasy.hpp'), bridge);
    await writeFile(join(cwd,'sketch.cpp'), '#include "DroneEasy.hpp"\n#line 1 "sketch.ino"\n'+source);
    const cores = join(core,'cores/arduino');
    await run(tool('avr-g++'), ['-mmcu=atmega328p','-DF_CPU=16000000UL','-DARDUINO=10819',
      '-std=gnu++11','-Os','-ffunction-sections','-fdata-sections','-Wl,--gc-sections','-fno-exceptions',
      '-I.', '-I'+cores, '-I'+join(core,'variants/eightanaloginputs'), 'sketch.cpp',
      join(cores,'WMath.cpp'),join(cores,'WString.cpp'),'-o','preview.elf'],options);
    await run(tool('avr-objcopy'),['-O','binary','-j','.text','-j','.data','preview.elf','preview.bin'],options);
    const bytes = await readFile(join(cwd,'preview.bin'));
    if (bytes.length > 32768) throw new Error('โปรแกรมจำลองเกินพื้นที่ Flash ของ Nano');
    const flash = new Uint16Array(16384);
    new Uint8Array(flash.buffer).set(bytes);
    return flash;
  } catch (error) {
    const stderr = (error as {stderr?:string}).stderr;
    throw new Error(stderr?.slice(0,1500) || (error as Error).message);
  } finally {
    await rm(cwd,{recursive:true,force:true});
  }
}

// A key starts from the same initialized SRAM snapshot as every other key.
// Virtual delays advance instantly. Busy loops still advance on the 16 MHz clock.
export async function tracePreview(flash: Uint16Array, takeoffHeight = 120, signal?: AbortSignal, warnings: string[] = []) {
  const cpu = new CPU(flash, 2048);
  const bindings = new Set<number>();
  let steps: CommandStep[] = [];
  let height = 0, elapsedUs = 0, anchor = 0, cursor = 0;
  let stopped = 0, instructions = 0;
  const now = () => elapsedUs + Math.floor((cpu.cycles - anchor) / 16);
  const flush = () => {
    const ms = Math.floor(now()/1000);
    if (ms > 150000) throw new Error('เวลาจำลองเกิน 150 วินาที');
    if (ms > cursor) steps.push({name:'wait',args:[ms-cursor]});
    cursor = ms;
  };
  cpu.writeHooks[0xf0] = id => {
    const arg = (i: number) => cpu.dataView.getInt32(0xc8+4*i,true);
    const reply = (value: number) => cpu.dataView.setUint32(0xc8,value,true);
    if (id === 253 || id === 254) stopped = id;
    else if (id === 252) bindings.add(arg(0));
    else if (id === 250 || id === 249) reply(Math.floor(now()/(id === 250 ? 1000 : 1)));
    else if (id === 247) reply(height);
    else if (id === 251 || id === 248) {
      elapsedUs += (arg(0) >>> 0) * (id === 251 ? 1000 : 1);
      anchor = cpu.cycles;
      if (elapsedUs > 150000000) throw new Error('เวลาจำลองเกิน 150 วินาที');
    } else {
      const method = methods[id-1];
      if (!method) throw new Error('คำสั่ง AVR ไม่ถูกต้อง');
      flush();
      const args = method.args.map((_,i) => arg(i));
      const name = method.name;
      if (name === 'takeOff') height = takeoffHeight;
      if (['setHeight','sh','holdHeight','smoothSetHeight'].includes(name)) height = args[0];
      if (name === 'autoLand' || name === 'stopMotor') height = 0;
      steps.push({name,args});
      if (steps.length > 3000) throw new Error('ผลจำลองเกิน 3,000 คำสั่ง');
    }
    return true;
  };
  async function execute(until: number) {
    stopped = 0;
    instructions = 0;
    while (!stopped) {
      if (signal?.aborted) throw new Error('ยกเลิกการจำลอง');
      if (instructions >= 24000000) throw new Error('โปรแกรมยังไม่จบภายในงบคำสั่ง AVR ตรวจลูปและเงื่อนไขหยุด');
      for (let n=0; n<100000 && !stopped; n++) {
        if (cpu.pc >= flash.length || cpu.SP < 0x100) throw new Error('หน่วยความจำ AVR ไม่พอหรือโปรแกรมข้ามไปตำแหน่งที่ไม่ถูกต้อง');
        avrInstruction(cpu);
        instructions++;
      }
      if (!stopped) await new Promise(resolve => setImmediate(resolve));
    }
    if (stopped !== until) throw new Error('โปรแกรม AVR หยุดก่อนจบ');
    flush();
  }
  await execute(253);
  const setupSteps = steps;
  const initial = {data:cpu.data.slice(),pc:cpu.pc,cycles:cpu.cycles,height,elapsedUs,anchor,cursor};
  const missions: Mission[] = [];
  for (const slot of bindings) {
    cpu.data.set(initial.data);
    cpu.pc = initial.pc;
    cpu.cycles = initial.cycles;
    ({height,elapsedUs,anchor,cursor} = initial);
    cpu.data[0xf1] = slot;
    steps = [];
    try {
      await execute(254);
    } catch (error) {
      if (signal?.aborted) throw error;
      warnings.push(`K${1+Math.floor(slot/2)}${slot%2 ? ' ×2' : ''} · ${(error as Error).message}`);
      continue;
    }
    const restore = setupSteps.filter(step => ['ledColor','ledClear','servoRelease','servoReleaseDual'].includes(step.name));
    missions.push({key:1+Math.floor(slot/2),doubleTap:!!(slot%2),steps:[...steps,...restore],setupSteps});
  }
  if (!missions.length && warnings.length) throw new Error(warnings.join('\n'));
  if (!missions.length && setupSteps.length) missions.push({key:1,doubleTap:false,steps:setupSteps});
  if (!missions.length) throw new Error('ไม่พบปุ่มที่ผูกไว้หลังรัน setup() และ loop() รอบแรก');
  return missions;
}
