import assert from 'node:assert/strict';
import test from 'node:test';
import * as Blockly from 'blockly';
import {defaultConfig,setupDefaults} from '../src/studio/catalog';
import {readConfig} from '../src/studio/program';
import {effectiveRules,ruleSwitches} from '../src/studio/flight-rules';
import {defineRuleBlocks,syncRuleBlocks,ruleEvent} from '../src/studio/rule-blocks';
import {simulateStudio} from '../src/studio/simulation';
import {applyArduinoConfig} from '../src/studio/arduino-project';
import {buildFirmwareResult,readStudioFirmwareFiles} from '../src/studio/build';

test('old projects retain their shared timing and toggles preserve custom values',()=>{
 const c=readConfig({AUTO_LAND_HOLD_MS:825});
 assert.equal(c.LAND_FINAL_HOLD_MS,825);
 for(const key of Object.keys(ruleSwitches))assert.throws(()=>readConfig({[key]:2}));
 const off=readConfig({...c,LAND_ASSIST_ENABLED:0,LAND_FINAL_HOLD_MS:970});
 assert.equal(effectiveRules(off).firstMs,0);
 assert.equal(effectiveRules(off).approachCm,0);
 const on=readConfig({...JSON.parse(JSON.stringify(off)),LAND_ASSIST_ENABLED:1});
 assert.equal(effectiveRules(on).finalMs,970);
 assert.equal(effectiveRules(on).firstMs,825);
});

test('landing checkbox reports switches and restores the saved state',()=>{
 defineRuleBlocks(Blockly,'th');
 const workspace=new Blockly.Workspace();
 try{
  const b=workspace.newBlock('studio_rule_land');
  syncRuleBlocks(Blockly,workspace,{...defaultConfig,LAND_ASSIST_ENABLED:0,LAND_FINAL_HOLD_MS:910});
  assert.equal(b.getFieldValue('LAND_ASSIST_ENABLED'),'FALSE');
  assert.equal(b.getFieldValue('LAND_FINAL_HOLD_MS'),910);
  const event=new Blockly.Events.BlockChange(b,'field','LAND_ASSIST_ENABLED','FALSE','TRUE');
  assert.deepEqual(ruleEvent(Blockly,workspace,event)?.change,{name:'LAND_ASSIST_ENABLED',value:1});
 }finally{workspace.dispose()}
});

test('landing switches preserve native land, cancellation and timeout paths',async()=>{
 const files=await readStudioFirmwareFiles();
 for(let i=0;i<16;i++){
  const config={...defaultConfig,LAND_ASSIST_ENABLED:i&1,LAND_FIRST_ENABLED:(i>>1)&1,LAND_APPROACH_ENABLED:(i>>2)&1,LAND_FINAL_ENABLED:(i>>3)&1,LAND_FINAL_HOLD_MS:925};
  const code=applyArduinoConfig(files,config);
  const body=code['protocol.cpp'].split('void Arduino::auto_land() {')[1].split('\n}')[0];
  assert.match(body,/if \(missionLanding \|\| cancelled\(\)\) return;/);
  assert.match(body,/if \(sendFlightCommand\(F_AUTO_LAND\)\) missionLanding = missionActive;/);
  assert.equal((body.match(/if \(!sendFlightCommand\(F_DIRECTION/g)??[]).length,Number(!!(i&1&&i&2))+Number(!!(i&1&&i&4&&i&8)));
  assert.ok(code['config.hpp'].includes('LAND_APPROACH_CM = '+(i&1&&i&4?30:0)+';'));
  assert.equal(applyArduinoConfig(code,config)['protocol.cpp'],code['protocol.cpp']);
 }
 const code=applyArduinoConfig(files,{...defaultConfig,LOW_BRAKE_ENABLED:0,YAW_EXTRA_ENABLED:0,SERVO_DELAY_ENABLED:0});
 assert.match(code['config.hpp'],/LOW_HEIGHT_CM\s*=\s*0;/);
 assert.match(code['config.hpp'],/YAW_EXTRA_MS\s*=\s*0;/);
 assert.match(code['Servo.ino'],/SERVO_PRE_MOVE_DELAY_MS\s*=\s*0;/);
});

test('changing only the last hold changes simulation time by the same amount',()=>{
 const steps=[{name:'takeOff',args:[]},{name:'wait',args:[3000]},{name:'autoLand',args:[]}];
 const duration=(ms:number,enabled=1)=>simulateStudio(steps,{...defaultConfig,LAND_FINAL_HOLD_MS:ms,LAND_ASSIST_ENABLED:enabled},setupDefaults).duration;
 assert.equal(duration(1200)-duration(700),500);
 assert.equal(duration(1200,0),duration(700,0));
});

if(process.env.STUDIO_TEST_AVR)test('Arduino compiles assisted and direct landing into distinct firmware',{timeout:90000},async()=>{
 const program={source:'void key1(){drone.calibration();drone.wait(3000);drone.takeOff();drone.wait(3000);drone.autoLand();}'};
 const first=await buildFirmwareResult(program,{...defaultConfig,LAND_FINAL_HOLD_MS:945});
 const direct=await buildFirmwareResult(program,{...defaultConfig,LAND_ASSIST_ENABLED:0});
 assert.notEqual(first.hex,direct.hex);
});
