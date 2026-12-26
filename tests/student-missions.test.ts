import test from "node:test";
import assert from "node:assert/strict";
import { readMission, templates } from "../src/studio/mission-files";
import { simulate } from "../src/flight/engine";
import { buildScenarioConfig } from "../src/flight/config";
import { emptyKit, kitPayload } from "../src/flight/practice-kit";
test("student templates survive sharing without source code", () => {
  assert.equal(templates.length, 7);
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
