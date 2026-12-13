import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFlightOrder } from '../src/studio/flight-check';
import { parseProgram, printProgram, starter } from '../src/studio/program';

const check = (body: string, extra = '') => checkFlightOrder(parseProgram(`void key1() {\n${body}\n}\n${extra}void loop() { drone.onKey1(key1); }\n`));
const ready = 'drone.calibrateAndDelay(3000);\ndrone.takeOff();\ndrone.wait(3000);\n';

test('the starter and a correct order pass', () => {
  assert.deepEqual(checkFlightOrder(parseProgram(starter)), []);
  assert.deepEqual(check(`${ready}drone.setHeight(100);\ndrone.wait(500);\ndrone.fw(50);\ndrone.autoLand();`), []);
  assert.deepEqual(check('drone.calibration();\ndrone.wait(3000);\ndrone.takeOff();\ndrone.wait(3000);\ndrone.sh(100);'), []);
  assert.deepEqual(check('drone.beep(2);\ndrone.wait(100);'), []);
});

test('wrong orders are reported', () => {
  assert.match(check('drone.setHeight(100);')[0], /ต้องอยู่หลัง/);
  assert.match(check('drone.takeOff();')[0], /มาก่อน calibrate/);
  assert.match(check('drone.calibrateAndDelay(2000);\ndrone.takeOff();')[0], /2000 ms/);
  assert.match(check('drone.calibrateAndDelay(3000);\ndrone.sh(100);')[0], /ต้องอยู่หลัง/);
  assert.match(check('drone.calibrateAndDelay(3000);\ndrone.takeOff();\ndrone.wait(2200);\ndrone.sh(100);')[0], /2200 ms/);
  assert.match(check(`${ready}drone.setHeight(100);\ndrone.fw(50);`)[0], /wait/);
  assert.match(check(`${ready}drone.autoLand();\ndrone.fw(50);`)[0], /ต้องอยู่หลัง/);
  assert.match(check(`${ready}drone.setHeight(30);\ndrone.wait(200);\ndrone.posHold(2);`)[0], /อาจแทนเป้าความสูง/);
  assert.deepEqual(check(`${ready}drone.setHeight(30);\ndrone.wait(1500);\ndrone.posHold(2);`), []);
});

test('functions, branches and loops are followed', () => {
  assert.deepEqual(check('prepare();\ndrone.sh(100);', `void prepare() {\n${ready}}\n`), []);
  assert.match(check(`${ready}if (drone.heightCm() > 10) { drone.autoLand(); }\ndrone.fw(50);`)[0], /ต้องอยู่หลัง/);
  assert.match(check(`${ready}for (int i = 0; i < 2; i++) { drone.fw(20); drone.autoLand(); }`)[0], /ต้องอยู่หลัง/);
});

test('beep survives a blocks round trip and may run in setup()', () => {
  const missions = parseProgram('void setup() { drone.beep(1); }\nvoid key1() { drone.beep(3); }\nvoid loop() { drone.onKey1(key1); }\n');
  assert.deepEqual(parseProgram(printProgram(missions)), missions);
  assert.throws(() => parseProgram('void setup() { drone.takeOff(); }\nvoid loop() {}\n'), /takeOff\(\)/);
});
