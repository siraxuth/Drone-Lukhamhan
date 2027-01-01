import test from "node:test";
import assert from "node:assert/strict";
import { readMission, templates } from "../src/studio/mission-files";
import { simulate } from "../src/flight/engine";
import { buildScenarioConfig } from "../src/flight/config";
import { emptyKit, kitPayload } from "../src/flight/practice-kit";
test("student templates survive sharing without source code", () => {
  assert.equal(templates.length, 39);
  for (const m of templates) {
    const parsed = readMission(
      JSON.parse(JSON.stringify({ ...m, code: "private" })),
    );
    assert.equal("code" in parsed, false);
    assert.deepEqual(parsed.config.objects, m.config.objects);
  }
});
test("invalid courses and excess equipment cannot be imported", () => {
  const m = templates[5],
    o = m.config.objects[0];
  for (const objects of [[o, o], [{ ...o, x: 99 }]])
    assert.throws(() =>
      readMission({ ...m, config: { ...m.config, objects } }),
    );
  for (const patch of [
    { darts: 9 },
    { servos: 1, darts: 8 },
    { loads: [21, 0, 0, 0] },
  ])
    assert.throws(() => readMission({ ...m, kit: { ...m.kit, ...patch } }));
});
const program = (body: string) =>
  "void setup(){drone.onKey1(fly);} void fly(){calibration();delay(3000);takeOff();delay(3000);sh(100);" +
  body +
  "autoLand();}";
test("optional base hoop must be crossed when enabled", () => {
  for (const takeoffHoop of [true, false]) {
    const cfg = buildScenarioConfig({ ...templates[6].config, takeoffHoop });
    assert.equal(simulate(program(""), cfg, 0, 1).ok, !takeoffHoop);
  }
});
test("four bays and two servos have finite supplies", () => {
  const initialPayload = kitPayload({
    ...emptyKit,
    frame: "C",
    darts: 8,
    bays: 4,
    direction: "split",
  });
  const cfg = { ...buildScenarioConfig(templates[6].config), initialPayload };
  const r = simulate(
    program("shoot();shootB();".repeat(5) + "dropAll();"),
    cfg,
    0,
    1,
  );
  assert.equal(
    r.events.filter((e) => e.kind === "shot" || e.kind === "shot_b").length,
    8,
  );
  assert.deepEqual(
    Object.values(r.payloadRemaining.channels ?? {}),
    [0, 0, 0, 0],
  );
  assert.deepEqual(r.payloadRemaining.darts, { front: 0, back: 0 });
});

test('timed flight templates preserve duration and speed in Studio simulation', async () => {
  const { categories } = await import('../src/language/cpp-toolbox');
  const { simulatorSource } = await import('../src/studio/simulator-adapter');
  const { previewProgram } = await import('../src/studio/preview-program');
  const { checkFlightOrder } = await import('../src/studio/flight-check');
  const { parse } = await import('../src/flight/parser');
  const [basics, timed] = categories(false);
  const start = basics.items.slice(0,3).map(item=>item.code).join('\n');
  for(const [i,item] of timed.items.entries()){
    const missions=previewProgram(`void key1(){${start}\n${item.code}\ndelay(1000);drone.autoLand();}`);
    assert.equal(missions.length,1);
    assert.deepEqual(checkFlightOrder(missions),[]);
    const result=parse(simulatorSource(missions),'any',1);
    assert.deepEqual(result.errors,[]);
    assert.deepEqual(result.calls.find(c=>c.name===['fwt','bwt','mlt','mrt'][i])?.args,[1000,2]);
  }
});

test('map editor creates valid objects, copies settings and moves the start and landing pad separately', async () => {
  const { newItem, moveObject, items } = await import('../src/studio/mission-design');
  const mission = structuredClone(templates[6]);
  for (const [kind] of items) {
    const item = newItem(mission.config, kind);
    mission.config.objects.push(item);
    const copy = newItem(mission.config, kind, undefined, item);
    assert.notEqual(item.id, copy.id);
    if (item.type === 'waypoint' && copy.type === 'waypoint') assert.equal(copy.order, 2);
    mission.config.objects.push(copy);
  }
  mission.config = moveObject(mission.config, '__start', { x: 1, y: -2 });
  mission.config = moveObject(mission.config, '__base', { x: 2, y: 1 });
  mission.config = moveObject(mission.config, mission.config.objects[0].id, { x: 7, y: 2.215 });
  const { config } = readMission(JSON.parse(JSON.stringify(mission)));
  assert.equal(config.objects.length, items.length * 2);
  assert.equal(config.objects[0].x, 4.8);
  assert.equal(config.start?.x, 1);
  assert.equal(config.base?.x, 2);
  config.objects[0].id = '__start';
  assert.throws(() => readMission({ ...mission, config }));
});

test('suggested kit fills only missing equipment and respects the per-flight limit', async () => {
  const { missingEquipment } = await import('../src/studio/mission-design');
  const base = templates[5].config;
  const kit = { ...emptyKit, frame: 'A' as const, bays: 1, loads: [5, 20, 20, 20] as typeof emptyKit.loads };
  const suggestion = missingEquipment(base, kit);
  assert.equal(suggestion.next.needle, true);
  assert.equal(suggestion.next.darts, 1);
  assert.equal(suggestion.next.loads[0], 20);
  assert.equal(kit.loads[0], 5);
  assert.deepEqual(missingEquipment(base, suggestion.next).names, []);
  const crowded = { ...base, objects: Array.from({ length: 10 }, () => base.objects[0]) };
  const full = missingEquipment(crowded, kit);
  assert.equal(full.limit, true);
  assert.equal(full.next.bays, 4);
  assert.equal(
    full.next.loads.reduce((a, b) => a + b, 0),
    80,
  );
});
