import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { describeSymbol, evaluate, indexFiles } from '../src/studio/symbols';

const config = `#pragma once
// height used on take off
constexpr uint16_t HEIGHT_FLIGHT = 120;
constexpr float MS_PER_CM = 15.5f;
constexpr uint16_t HALF = HEIGHT_FLIGHT / 2;
#define PB2 10
#define PORT1 PB2
`;
const header = `class DroneEasy {
public:
  void moveForward(int cm, uint8_t speed = 2) const;  // forward by distance
  uint16_t heightCm() const;
};
extern DroneEasy drone;
enum Key { NONE = 0, KEY_1, KEY_2 };
`;
const main = `void key1() {
  int target = HALF + 5;
  for (uint8_t i = 0; i < 3; i++) {
    drone.moveForward(target);
  }
  // target in a comment
}
void key2() { unsigned long target = 7; drone.heightCm(); }
`;
const index = indexFiles({ 'config.hpp': config, 'DroneEasy.hpp': header, 'Main.ino': main });
const at = (needle: string, skip = 0, file = 'Main.ino', text = main, overrides = {}) => {
  let i = -1; for (let n = 0; n <= skip; n++) i = text.indexOf(needle, i + 1);
  return describeSymbol(index, file, text, i, overrides);
};

describe('studio symbols', () => {
  test('constants show type, range and worked-out value', () => {
    const half = at('HALF')!;
    assert.deepEqual([half.kind, half.type, half.value, half.where], ['ค่าคงที่', 'constexpr uint16_t', '60  (= HEIGHT_FLIGHT / 2)', 'config.hpp:5']);
    const height = at('HEIGHT_FLIGHT', 0, 'config.hpp', config)!;
    assert.deepEqual([height.value, height.doc, height.typeNote], ['120', 'height used on take off', '2 ไบต์ · 0 ถึง 65535']);
    assert.equal(at('PORT1', 0, 'config.hpp', config)!.value, '10  (= PB2)');
    assert.match(at('MS_PER_CM', 0, 'config.hpp', config)!.value!, /^15\.5/);
  });
  test('the Config page value wins and is explained', () => {
    assert.match(at('HALF', 0, 'Main.ino', main, { HEIGHT_FLIGHT: 100 })!.value!, /^50/);
    assert.match(at('HEIGHT_FLIGHT', 0, 'config.hpp', config, { HEIGHT_FLIGHT: 100 })!.note!, /100/);
  });
  test('locals resolve to their own block, members to their class', () => {
    const first = at('target', 1)!, second = at('target', 3)!;
    assert.deepEqual([first.type, first.value, first.where], ['int', '65  (= HALF + 5)', 'Main.ino:2']);
    assert.deepEqual([second.type, second.value], ['unsigned long', '7']);
    assert.equal(at('i < 3')!.type, 'uint8_t');
    const move = at('moveForward')!;
    assert.deepEqual([move.name, move.type, move.doc], ['DroneEasy::moveForward', 'void (int cm, uint8_t speed = 2)', 'forward by distance']);
    assert.equal(at('KEY_2', 0, 'DroneEasy.hpp', header)!.value, '2');
  });
  test('comments and keywords show nothing', () => {
    assert.equal(at('target', 2), null);
    assert.equal(at('void'), null);
  });
  test('the evaluator refuses anything that is not a constant expression', () => {
    const none = () => null;
    assert.equal(evaluate('(uint16_t)(7 / 2) << 1', none)!.value, 6);
    assert.equal(evaluate('7 / 2.0', none)!.value, 3.5);
    assert.equal(evaluate('millis()', none), null);
    assert.equal(evaluate('process.exit(1)', none), null);
  });
});
