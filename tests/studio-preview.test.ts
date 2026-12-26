import { Parser, Language } from 'web-tree-sitter';
import { flattenBlocks, printSourceBlock, sourceTree } from '../src/language/source-tree';
import { inspectProgram } from '../src/studio/program';
import { simulate } from '../src/flight/engine';
import { buildScenarioConfig } from '../src/flight/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewProgram } from '../src/studio/preview-program';
import { simulatorSource } from '../src/studio/simulator-adapter';
import { parse } from '../src/flight/parser';

import { timedExample as sketch } from '../src/studio/timed-example';

test('C++ blocks preserve timed LED and servo callbacks and isolate nested edits', async () => {
  await Parser.init({ locateFile: () => resolve('public/language/web-tree-sitter.wasm') });
  const parser = new Parser();
  parser.setLanguage(await Language.load(resolve('public/language/tree-sitter-cpp.wasm')));
  const map = (source: string) => {
    const tree = parser.parse(source)!;
    try { return sourceTree(tree.rootNode, source, 1); }
    finally { tree.delete(); }
  };
  assert.equal(inspectProgram(sketch).ok, false);
  const mapped = map(sketch);
  assert.equal(mapped.error, undefined);
  const print = () => mapped.blocks.map(printSourceBlock).join('') + mapped.tail;
  assert.equal(print(), sketch);
  const functions = mapped.blocks.filter(b => b.kind === 'function_definition');
  assert.deepEqual(functions.map(b => b.label), ['void key1()', 'void setup()', 'void loop()']);
  const loop = functions[0].slots[0].find(b => b.kind === 'while_statement')!;
  assert.equal(loop.slots[0].filter(b => b.kind === 'if_statement').length, 4);
  const timer = flattenBlocks(loop.slots[0]).find(b => b.label === 'nextLed += 3000UL;')!;
  timer.pieces[0] = timer.pieces[0].replace('3000UL', '2000UL');
  assert.equal(print(), sketch.replace('3000UL', '2000UL'));
  const broken = map('void key1() {\n  drone.poll()\n}');
  assert.match(broken.error ?? '', /บรรทัด 2/);
  assert.equal(broken.blocks.length, 0);
  assert.match(map('void f() {}\nvoid f(void) {}').error ?? '', /บรรทัด 2/);
  assert.equal(map('void f() {}\nvoid f(int n) {}').error, undefined);
  parser.delete();
});

test('Studio K1 schedules LED and servo independently', () => {
  const missions = previewProgram(sketch);
  assert.equal(missions[0]?.key, 1);
  const result = parse(simulatorSource(missions), 'any', 1);
  assert.deepEqual(result.errors, []);
  const calls = result.calls;
  const run = simulate(simulatorSource(missions), buildScenarioConfig({pattern:'blank',event:'mission',objects:[]}), 0, 1);
  assert.equal(run.duration, 90000);
  const outputs = run.events.filter(e => e.actuation);
  assert.deepEqual(outputs.slice(-2).map(e => [e.t,e.actuation]), [
    [90000,{type:'led',port:5,rgb:[255,255,255]}],
    [90000,{type:'servo',ports:[{port:4,pulse:1500}]}],
  ]);
  assert.deepEqual(outputs.filter(e => e.actuation?.type === 'servo').map(e => e.t),
    [0,0,10000,20000,30000,40000,50000,60000,70000,80000,90000]);
  assert.equal(calls.filter(c => c.name.toLowerCase() === 'ledcolor').length,32);
  assert.deepEqual(calls.filter(c => c.name.toLowerCase() === 'servorelease').map(c=>c.args[1]),[1500,1700,1300,1700,1300,1700,1300,1700,1300,1700,1500]);
  assert.equal(calls.filter(c=>c.name==='delay').reduce((sum,c)=>sum+c.args[0],0),90000);
  assert.deepEqual(previewProgram(sketch.replace('3000UL','0UL')),[]);
  assert.deepEqual(previewProgram(sketch.replace('drone.poll();','drone.takeOff();')),[]);
});

test('setup and loop retain both taps and independent keys', () => {
  const missions = previewProgram(`
    void setup() { drone.beginDefault(); drone.onKeyTap(Arduino::KEY_4, left, right); }
    void loop() { drone.onKey12(home); drone.poll(); }
    void left() { drone.servoRelease(PORT4, 1300); }
    void right() { drone.servoRelease(PORT4, 1700); }
    void home() { drone.servoRelease(PORT4, 1500); }
  `);
  const code = simulatorSource(missions);
  assert.equal(parse(code,'any',4,'single').calls[0]?.args[1],1300);
  assert.equal(parse(code,'any',4,'double').calls[0]?.args[1],1700);
  assert.equal(parse(code,'any',12).calls[0]?.args[1],1500);
});

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { compilePreview, tracePreview } from '../src/studio/avr-preview';

const resources = resolve(process.env.DRONE_STUDIO_RESOURCES || '.desktop-resources');
const avrTest = existsSync(resolve(resources,'arduino/data/packages/arduino/tools/avr-gcc')) ? test : test.skip;
const runSketch = async (source: string) => tracePreview(await compilePreview(source, resources));

avrTest('executes the actual timed C++ sketch on emulated AVR', async () => {
  const missions = await runSketch(sketch);
  const run = simulate(simulatorSource(missions),buildScenarioConfig({pattern:'blank',event:'mission',objects:[]}),0,1);
  assert.equal(run.duration,90000);
  assert.deepEqual(run.events.filter(e=>e.actuation?.type==='servo').map(e=>e.t),
    [0,0,10000,20000,30000,40000,50000,60000,70000,80000,90000]);
  assert.equal(run.events.filter(e=>e.actuation?.type==='led').length,32);
});

avrTest('executes branches, pointers, templates, recursion, structs and computed bindings', async () => {
  const missions = await runSketch(`
    template<class T> T twice(T x) { return x+x; }
    struct Pair { int channel; int pulse; };
    int factorial(int n) { return n <= 1 ? 1 : n*factorial(n-1); }
    int seed = 0;
    void press() {
      Pair data[]={{4,1200},{3,1300},{2,1400}};
      Pair *ptr=data;
      do {
        switch(ptr->channel) {
          case 3: break;
          default: drone.servoRelease(ptr->channel,ptr->pulse+twice(seed));
        }
      } while (++ptr != data+3);
      for(int i=0;i<4;i++) { if(i==1) continue; if(i==3) break; delay(10); }
      pArduino->set_height(90);
      if (drone.heightCm() > 80) drone.ledColor(PORT5,seed,0,0);
    }
    void other() { drone.beep(2); }
    void setup(){ seed=factorial(4); drone.onKeyTap(seed/3,press,other); }
    void loop(){ drone.poll(); }
  `);
  assert.deepEqual(missions.map(m=>[m.key,m.doubleTap]),[[8,false],[8,true]]);
  assert.deepEqual(missions[0].steps,[
    {name:'servoRelease',args:[4,1248]}, {name:'servoRelease',args:[2,1448]},
    {name:'wait',args:[20]}, {name:'setHeight',args:[90]}, {name:'ledColor',args:[5,24,0,0]},
  ]);
  assert.deepEqual(missions[1].steps,[{name:'beep',args:[2]}]);
});

avrTest('stops runaway loops and surfaces compiler diagnostics', async () => {
  await assert.rejects(runSketch('void key1(){ while(true) delay(1000); }'), /150/);
  await assert.rejects(runSketch('void key1(){ missingFunction(); }'), /missingFunction/);
});

avrTest('runs setup then loop once before dispatch and isolates a stuck key', async () => {
  const flash = await compilePreview(`
    int count=0;
    void setup() { count=2; }
    void start() { drone.beep(count); }
    void stuck() { while(true) delay(500); }
    void loop() {
      drone.onKey1(stuck);
      drone.onKey2(start);
      drone.beep(++count);
    }
  `,resources);
  const warnings: string[] = [];
  const missions = await tracePreview(flash,120,undefined,warnings);
  assert.match(warnings[0],/K1/);
  assert.equal(missions[0].key,2);
  assert.deepEqual(missions[0].setupSteps,[{name:'beep',args:[3]}]);
  assert.deepEqual(missions[0].steps,[{name:'beep',args:[3]}]);
});
