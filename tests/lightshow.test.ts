import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { exportBlender } from '../src/lightshow/files';
import { applyLedEffect, createLedEffect, fadeBetweenColors, fadeLedInByFrame, ledEndRequired, turnOffLeds } from '../src/lightshow/led';
import { applyShowScript, heartScript, scriptExamples, ShowScriptError } from '../src/lightshow/script';
import { safetyAtFrame, safetyAtPose, safetyMarks } from '../src/lightshow/safety-visuals';
import { demoProject, heartCueCatchup, heartDrones, heartPointStatus, lessonOrder, lessons, seesHeartReveal, trainingProject, updateLegacyDemo, wingMotionGroup } from '../src/lightshow/lessons';
import {
  applyMotion, applyWorldDelta, bakeMotion, blankProject, editTransform, evaluate, flightVolume, formation, gridAxisForView, heart, inspectShow, isInsideReference, mixColor,
  newObject, placeDronesOnGrid, planDroneNames, positionOnWorkPlane, referenceHalfSize, referencePosition, reparent, sameFlightData, sampleColor, sampleTransform, sceneHierarchy, setColorKey, setKey, validateProject, withFlightExtent, workPlaneHeight,
  type ShowObject, type ShowProject,
} from '../src/lightshow/project';

const makeProject = (objects: ShowObject[], end = 31): ShowProject => ({ ...blankProject, end, objects });

test('live move warnings follow an Empty’s drones before applying the move', () => {
  const group = newObject('empty', 'Group', [0, 0, 5]);
  const child = { ...newObject('drone', 'Child', [0, 0, 0]), parent: group.id };
  const other = newObject('drone', 'Other', [4, 0, 5]);
  const project = makeProject([group, child, other]);
  const moved = applyWorldDelta(project, new Set([group.id]), 1, new Matrix4().makeTranslation(3, 0, 0), 'translate');
  const inspect = (scene: ShowProject) => safetyAtPose(scene.objects, evaluate(scene.objects, 1), scene.safety.distance);
  const collision = inspect(moved);
  assert.deepEqual(collision.pairs, [[other.id, child.id]]);
  assert.equal(collision.marks.get(child.id), safetyMarks.close);
  assert.equal(collision.marks.get(other.id), safetyMarks.close);
  assert.equal(inspect(project).pairs.length, 0);
});

test('older heart lessons reopen without the retired final exercise', async () => {
  const { completedSteps, restoreLessonProgress } = await import('../src/lightshow/lesson-progress');
  const length = lessons.heart.steps.length;
  assert.equal(length, 12);
  assert.equal(lessons.heart.steps.at(-1)?.target, 'timelineMulti');
  const prior = Array.from({ length }, (_, index) => index);
  const inRetiredStep = { lesson: 'heart' as const, step: 12, passed: prior };
  assert.equal(completedSteps(restoreLessonProgress(inRetiredStep)!).length, length);
  const finished = restoreLessonProgress({ lesson: 'heart', step: 13, passed: [...prior, 12] })!;
  assert.equal(finished.step, length);
  assert.deepEqual(completedSteps(finished), prior);
  const skipped = restoreLessonProgress({ lesson: 'heart', step: 13, skipped: [7, 12] })!;
  assert.deepEqual(skipped.skipped, [7]);
  assert.equal(completedSteps(skipped).length, length - 1);
  const reviewing = restoreLessonProgress({ ...inRetiredStep, reviewing: true, reviewReturn: 8, skipped: [12] })!;
  assert.equal(reviewing.step, 8);
  assert.equal(reviewing.reviewing, false);
});

test('snaps the two coordinates on each work plane and leaves the exact plane offset', () => {
  assert.deepEqual(positionOnWorkPlane([1.22, -2.3, 3.7], 'x', .15, true), [.15, -2.5, 3.5]);
  assert.deepEqual(positionOnWorkPlane([1.22, -2.3, 3.7], 'y', -.15, true), [1, -.15, 3.5]);
  assert.deepEqual(positionOnWorkPlane([1.22, -2.3, 3.7], 'z', .15, true), [1, -2.5, .15]);
  assert.deepEqual(positionOnWorkPlane([1.222, -2.304, 3.7], 'z', .15, false), [1.22, -2.3, .15]);
});

test('editing a capstone before completion clears only its review and download milestones', async () => {
  const { resetShowReview } = await import('../src/lightshow/lesson-progress');
  const progress = {
    lesson: 'show' as const,
    step: 7,
    passed: [0, 1, 2, 3, 4, 5, 6],
    actions: ['orbit', 'play', 'save'] as ('orbit' | 'play' | 'save')[],
  };
  const edited = resetShowReview(progress);
  assert.equal(edited?.step, 5);
  assert.deepEqual(edited?.passed, [0, 1, 2, 3, 4]);
  assert.deepEqual(edited?.actions, ['orbit']);
  assert.equal(resetShowReview(edited), edited);
  const done = { ...progress, step: lessons.show.steps.length };
  assert.equal(resetShowReview(done), done);
});

test('the wing lesson groups distinct points for flapping together and for staggered wave motion', () => {
  const project = trainingProject('wings');
  const renamed = { ...project, objects: project.objects.map((object, index) => ({ ...object, name: 'Point ' + index })) };
  const bird = wingMotionGroup(renamed, 'bird').filter(drone => drone !== undefined);
  const sine = wingMotionGroup(renamed, 'sine').filter(drone => drone !== undefined);
  assert.deepEqual(bird.map(object => object.transform.position[0]), [-6, 6]);
  assert.deepEqual(sine.map(object => object.transform.position[0]), [-2, 2, 4]);
  const settings = { frames: 30, amplitude: 1, cycles: 1, spread: .24 };
  const flapping = applyMotion(renamed, new Set(bird.map(object => object.id)), 1, { ...settings, kind: 'bird' });
  const complete = applyMotion(flapping, new Set(sine.map(object => object.id)), 1, { ...settings, kind: 'sine' });
  const height = (id: string) => sampleTransform(complete.objects.find(object => object.id === id)!, 8).position[2];
  assert.equal(height(bird[0].id), height(bird[1].id));
  assert(height(bird[0].id) > 5);
  assert.equal(new Set(sine.map(object => height(object.id).toFixed(3))).size, 3);
  assert(complete.objects.filter(object => bird.some(drone => drone.id === object.id)).every(object => object === flapping.objects.find(drone => drone.id === object.id)));
});

test('the automatic grid stays usable when orbiting away from a view preset', () => {
  const direction = (x: number, y: number, z: number) => new Vector3(x, y, z).normalize().toArray();
  assert.equal(gridAxisForView(direction(13, -22, 13), 'z'), 'z');
  assert.equal(gridAxisForView(direction(0, -1, .001), 'z'), 'y');
  assert.equal(gridAxisForView(direction(0, 1, .001), 'z'), 'y');
  assert.equal(gridAxisForView(direction(1, .02, .01), 'y'), 'x');
  assert.equal(gridAxisForView(direction(-1, .02, .01), 'y'), 'x');
  assert.equal(gridAxisForView(direction(.01, .02, -1), 'y'), 'z');
  assert.equal(gridAxisForView(direction(.2, .01, 1), 'y'), 'z');
  assert.equal(gridAxisForView(direction(.9, -.5, .2), 'y'), 'y');
});

test('reference placement respects the image aspect, center and working axes', () => {
  const image = { url: '', visible: true, opacity: .5, size: 8, x: 1, y: 2, z: 3 };
  assert.equal(isInsideReference({ ...image, axis: 'y' }, 2, [5, 2, 5]), true);
  assert.equal(isInsideReference({ ...image, axis: 'y' }, 2, [5, 2, 5.01]), false);
  assert.equal(isInsideReference({ ...image, axis: 'z' }, 2, [-3, 4, 3]), true);
  assert.equal(isInsideReference({ ...image, axis: 'z' }, 2, [-3, 4.01, 3]), false);
  assert.equal(isInsideReference({ ...image, axis: 'x' }, .5, [1, 6, 11]), true);
  assert.equal(isInsideReference({ ...image, axis: 'x' }, .5, [1, 6.01, 11]), false);
  assert.deepEqual(referenceHalfSize({ ...image, axis: 'x', aspect: .5 }), [0, 4, 8]);
  assert.deepEqual(referenceHalfSize({ ...image, axis: 'z', aspect: 4 }), [4, 1, 0]);
  assert.deepEqual(referenceHalfSize(image), [4, 0, 4]);
});

test('the heart guide counts near-matching drones consistently and still checks depth', () => {
  const bottom = newObject('drone', 'Bottom', [.005, 0, 2]);
  const misplaced = newObject('drone', 'Wrong depth', [-2, .1, 4]);
  const decoy = newObject('empty', 'Not a drone', [-2, 0, 4]);
  const project = makeProject([bottom, misplaced, decoy]);
  assert.deepEqual(heartPointStatus(project), [true, ...Array(9).fill(false)]);
  const context = { project, view: 'front' as const, oblique: false, frame: 1, checked: false, actions: [] };
  assert.equal(lessons.heart.steps[1].check(context), true);
  assert.equal(lessons.heart.steps[2].check(context), false);
});

test('groups nested objects under their parent even when a file lists children first', () => {
  const group = newObject('empty', 'Group', [0, 0, 0]);
  const other = newObject('empty', 'Other group', [0, 0, 0]);
  const joint = { ...newObject('empty', 'Joint', [0, 0, 2]), parent: group.id };
  const drone = { ...newObject('drone', 'Attached', [0, 0, 4]), parent: joint.id };
  const sibling = { ...newObject('drone', 'Sibling', [0, 0, 6]), parent: group.id };
  const rows = sceneHierarchy([drone, sibling, group, other, joint]);
  assert.deepEqual(rows.map(row => [row.object.name, row.depth, row.groupEnd]), [
    ['Group', 0, 4], ['Sibling', 1, 2], ['Joint', 1, 4], ['Attached', 2, 4], ['Other group', 0, 5],
  ]);
  assert.equal(rows[3].parentName, 'Joint');
});
const worldPosition = (project: ShowProject, id: string, frame: number) =>
  new Vector3().setFromMatrixPosition(evaluate(project.objects, frame).get(id)!);

describe('drone light show project', () => {
  test('batch drone names follow scene order and avoid occupied names', () => {
    const reserved = newObject('drone', 'ปีก_01', [0, 0, 5]);
    const a = newObject('drone', 'A', [1, 0, 5]);
    const b = newObject('drone', 'B', [2, 0, 5]);
    const group = newObject('empty', 'ปีก_03', [0, 0, 0]);
    const scene = [reserved, a, group, b];
    const selected = new Set([b.id, a.id, group.id]);
    assert.deepEqual([...planDroneNames(scene, selected, ' ปีก ')], [[a.id, 'ปีก_02'], [b.id, 'ปีก_04']]);
    assert.equal(planDroneNames(scene, selected, ' ').size, 0);
  });
  test('the capstone instructions produce a ring that passes the training checks', async () => {
    const base = trainingProject('show');
    const points = formation('ring', 8, 5, 6).map((position, i) => newObject('drone', 'Drone ' + i, position));
    const bounds = withFlightExtent(withFlightExtent(withFlightExtent(base.safety, 'x', 12), 'y', 12), 'z', 12);
    const layout = { ...base, end: 41, safety: bounds, objects: points };
    const motion = bakeMotion(layout, new Set(points.map(o => o.id)), 1, { kind: 'sine', frames: 30, amplitude: .5, cycles: 1, spread: .24 });
    const project = { ...layout, objects: points.map(object => ({
      ...object,
      keys: {
        ...object.keys,
        position: motion.get(object.id)!,
        color: setKey(setKey([], 1, '#ff3e94', 'linear'), 21, '#3ccaff', 'linear'),
      },
    })) };
    assert.equal((await inspectShow(project)).total, 0);
    const context = { project, view: 'perspective' as const, oblique: true, frame: 1, checked: true, actions: ['play', 'save', 'export'] as const };
    assert.ok(lessons.show.steps.every(step => step.check(context)));
    const stacked = project.objects.map(o => ({ ...o, transform: project.objects[0].transform }));
    assert.equal(lessons.show.steps[2].check({ ...context, project: { ...project, objects: stacked } }), false);
    assert.deepEqual(lessonOrder, ['controls', 'heart', 'spatial', 'wings', 'effects', 'show']);
  });
  test('the wing lesson requires a bone parent and playing a linked drone through two different poses', () => {
    const [, hierarchy, , pose] = lessons.wings.steps;
    const empty = newObject('empty', 'Empty', [0, 0, 5]);
    const root = newObject('bone', 'Root', [0, 0, 5]);
    const child = newObject('bone', 'Child', [1, 0, 5]);
    const drone = { ...newObject('drone', 'Wing', [2, 0, 5]), parent: root.id };
    const context = { project: makeProject([root, child, drone]), view: 'perspective' as const, oblique: true, frame: 21, checked: false, actions: [] };
    assert.equal(hierarchy.check({ ...context, project: makeProject([root, empty, { ...child, parent: empty.id }]) }), false);
    assert.equal(hierarchy.check({ ...context, project: makeProject([root, { ...child, parent: root.id }]) }), true);
    assert.equal(pose.check({ ...context, actions: ['playWingPose'] }), false);
    const first = editTransform(root, 1, { rotation: [0, 0, 0] }, true);
    const second = editTransform(first, 21, { rotation: [0, 35 * Math.PI / 180, 0] }, true);
    const posed = { ...context, project: makeProject([second, child, drone]) };
    assert.equal(pose.check(posed), false);
    assert.equal(pose.check({ ...posed, actions: ['playWingPose'] }), true);
    assert.equal(pose.check({ ...posed, project: makeProject([second, child]), actions: ['playWingPose'] }), false);
  });
  test('the front-view lesson requires a visible XZ grid and a straight-on view', () => {
    const step = lessons.heart.steps[0];
    const context = { project: trainingProject('heart'), view: 'front' as const, oblique: false, frame: 1, checked: false, actions: [] };
    assert.equal(step.check(context), false);
    assert.equal(step.check({ ...context, visibleGridAxis: 'z' }), false);
    assert.equal(step.check({ ...context, visibleGridAxis: 'y', oblique: true }), false);
    assert.equal(step.check({ ...context, visibleGridAxis: 'y' }), true);
  });
  test('the moving Python heart qualifies for the color lesson through its Empty', () => {
    const project = applyShowScript(trainingProject('heart'), heartScript);
    const group = heartDrones(project);
    assert.equal(group.length, 10);
    assert(group.every(drone => drone.parent));
    const step = lessons.heart.steps[4];
    const colored = { ...project, objects: project.objects.map(object => object.kind === 'drone'
      ? { ...object, keys: { ...object.keys, color: setKey([], 21, '#3ccaff', 'linear') } } : object) };
    const context = { project: colored, view: 'front' as const, oblique: false, frame: 21, checked: false, actions: [] };
    assert.equal(step.check(context), true);
    const offShape = { ...colored, objects: colored.objects.map(object => object.id === group[1].id
      ? { ...object, transform: { ...object.transform, position: [20, 0, 1] as [number, number, number] } } : object) };
    assert.equal(offShape.objects.filter(object => object.kind === 'drone').length, 10);
    assert.equal(step.check({ ...context, project: offShape }), false);
  });
  test('the heart timing step checks all ten tracks and keeps the learner’s chosen colors', () => {
    const step = lessons.heart.steps.find(candidate => candidate.target === 'timelineMulti')!;
    const moved = heart.map((position, i) => {
      const drone = newObject('drone', 'Point ' + i, position);
      return { ...drone, keys: { ...drone.keys, color: setKey(setKey([], 3, '#cc6600', 'hold'), 23, '#44cc66', 'linear') } };
    });
    const context = { project: makeProject(moved), view: 'front' as const, oblique: false, frame: 23, checked: false, actions: [] };
    assert.equal(step.check(context), true);
    const [first, ...rest] = moved;
    const unmoved = { ...first, keys: { ...first.keys, color: setKey(setKey([], 1, '#cc6600', 'hold'), 21, '#44cc66', 'linear') } };
    assert.equal(step.check({ ...context, project: makeProject([unmoved, ...rest]) }), false);
  });
  test('the heart color steps require all ten points to have a key at the requested frame', () => {
    const step = lessons.heart.steps[3];
    const objects = heart.map((position, index) => ({ ...newObject('drone', 'Drone ' + index, position), color: '#ff3e94' }));
    const withPinkKey = (object: ShowObject, frame: number) => ({
      ...object, keys: { ...object.keys, color: setKey([], frame, '#ff3e94', 'linear') },
    });
    const context = { project: makeProject(objects), view: 'front' as const, oblique: false, frame: 1, checked: false, actions: [] };
    assert.equal(step.check(context), false);
    assert.equal(step.check({ ...context, project: makeProject(objects.map(object => withPinkKey(object, 2))) }), false);
    assert.equal(step.check({ ...context, project: makeProject([withPinkKey(objects[0], 1), ...objects.slice(1)]) }), false);
    assert.equal(step.check({ ...context, project: makeProject(objects.map(object => withPinkKey(object, 1))) }), true);
    const blue = objects.map(object => ({
      ...object, keys: { ...object.keys, color: setKey([], 21, '#3ccaff', 'linear') },
    }));
    assert.equal(lessons.heart.steps[4].check({ ...context, project: makeProject([...blue.slice(0, -1), objects.at(-1)!]) }), false);
    assert.equal(lessons.heart.steps[4].check({ ...context, project: makeProject(blue) }), true);
  });
  test('recovering an older heart lesson finds missing cue tracks and keeps separate color work', () => {
    const group = heart.map((position, i) => ({ ...newObject('drone', 'Drone ' + i, position), color: '#ff3e94' }));
    const [tip, staticPink, starterKey, customKeys, staticGreen, alreadySynced] = group;
    tip.keys.color = setKey(setKey([], 8, '#ff3e94', 'hold'), 18, '#3ccaff', 'linear');
    starterKey.keys.color = setKey([], 1, '#ff3e94', 'linear');
    customKeys.keys.color = setKey([], 8, '#00ff00', 'hold');
    staticGreen.color = '#00ff00';
    alreadySynced.keys.color = tip.keys.color;
    const plan = heartCueCatchup(heartDrones(makeProject([...group].reverse())));
    assert.deepEqual(plan?.keys, tip.keys.color);
    assert.equal(plan?.targets.size, 6);
    assert.equal(plan?.targets.has(staticPink.id), true);
    assert.equal(plan?.targets.has(starterKey.id), true);
    assert.equal(plan?.targets.has(customKeys.id), false);
    assert.equal(plan?.targets.has(staticGreen.id), false);
    assert.equal(plan?.targets.has(alreadySynced.id), false);
    assert.equal(heartCueCatchup(group.slice(0, -1)), undefined);
    assert.equal(heartCueCatchup(group.map(drone => ({ ...drone, keys: { ...drone.keys, color: tip.keys.color } }))), undefined);
  });
  test('the reference tracing lesson needs three distinct points on the picture plane', () => {
    const step = lessons.spatial.steps.find(candidate => candidate.target === 'trace')!;
    const context = { view: 'front' as const, oblique: false, frame: 1, checked: false, actions: [] };
    const first = newObject('drone', 'First corner', [-2, 0, 4]);
    const second = newObject('drone', 'Second corner', [2, 0, 4]);
    const duplicate = newObject('drone', 'Same corner', [-2, 0, 4]);
    const offPlane = newObject('drone', 'Off plane', [0, 1, 2]);
    const last = newObject('drone', 'Tip', [0, 0, 2]);
    assert.equal(step.check({ ...context, project: makeProject([first, second, duplicate, offPlane]) }), false);
    assert.equal(step.check({ ...context, project: makeProject([first, second, last]) }), true);
  });
  test('the spatial ring lesson checks the shape of each layer, not just the point count', () => {
    const [lower, upper] = lessons.spatial.steps.filter(step => 'ringHeight' in step);
    const group = (shape: 'ring' | 'row', height: number) => formation(shape, 8, 5, height)
      .map((position, i) => newObject('drone', `Point ${i}`, position));
    const context = { view: 'top' as const, oblique: false, frame: 1, checked: false, actions: [] };
    assert.equal(lower.check({ ...context, project: makeProject(group('row', 6)) }), false);
    assert.equal(lower.check({ ...context, project: makeProject(group('ring', 6)) }), true);
    assert.equal(upper.check({ ...context, project: makeProject(group('ring', 9)) }), false);
    assert.equal(upper.check({ ...context, project: makeProject([...group('ring', 6), ...group('ring', 9)]) }), true);
  });
  test('the angled grid lesson requires placing a point on a visible fixed XY plane', () => {
    const step = lessons.spatial.steps.find(step => step.target === 'grid')!;
    const active = newObject('drone', 'On the grid', [2, 1, 12]);
    const context = {
      project: { ...makeProject([active]), placementZ: 12 },
      view: 'top' as const, oblique: true, active, frame: 1, checked: false,
      visibleGridAxis: 'z' as const, fixedGridAxis: 'z' as const, actions: ['placeFixedGrid'] as const,
    };
    assert.equal(step.check({ ...context, fixedGridAxis: undefined }), false);
    assert.equal(step.check({ ...context, visibleGridAxis: undefined }), false);
    assert.equal(step.check({ ...context, oblique: false }), false);
    assert.equal(step.check({ ...context, actions: [] }), false);
    assert.equal(step.check(context), true);
  });
  test('validates versioned files without accepting cycles or missing parents', () => {
    const a = newObject('empty', 'A', [0, 0, 0]);
    const b = { ...newObject('empty', 'B', [0, 0, 0]), parent: a.id };
    assert.equal(validateProject(makeProject([a, b])).objects.length, 2);
    assert.throws(() => validateProject(makeProject([{ ...a, parent: b.id }, b])));
    assert.throws(() => validateProject(makeProject([b])));
    assert.throws(() => validateProject({ ...makeProject([a]), fps: 0 }));
  });

  test('opens both legacy and positioned reference images', () => {
    const reference = { url: 'data:image/webp;base64,YQ==', size: 10, opacity: .6, visible: true };
    assert.deepEqual(validateProject({ ...blankProject, reference }).reference, reference);
    assert.deepEqual(referencePosition(reference), [0, 0, 6]);
    const positioned = { ...reference, name: 'ภาพตัวอย่าง', x: -2.5, z: 4 };
    assert.deepEqual(validateProject({ ...blankProject, reference: positioned }).reference, positioned);
    const side = { ...positioned, axis: 'x', y: 3.5 };
    const loaded = validateProject({ ...blankProject, reference: side }).reference!;
    assert.deepEqual(loaded, side);
    assert.deepEqual(referencePosition(loaded), [-2.5, 3.5, 4]);
  });

  test('samples hold and eased position and colors at the actual frame', () => {
    let object = newObject('drone', 'A', [0, 0, 2]);
    object = editTransform(object, 1, { position: [0, 0, 2] }, true, 'hold');
    object = editTransform(object, 21, { position: [10, 0, 2] }, true);
    assert.deepEqual(sampleTransform(object, 20).position, [0, 0, 2]);
    assert.deepEqual(sampleTransform(object, 21).position, [10, 0, 2]);
    object.keys.color = setKey(setKey([], 1, '#ff3e94', 'ease'), 21, '#3ccaff', 'linear');
    assert.equal(sampleColor(object, 1), '#ff3e94');
    assert.equal(sampleColor(object, 21), '#3ccaff');
    assert.notEqual(sampleColor(object, 11), '#ff3e94');
  });

  test('moves a selected hierarchy once and preserves sampled motion when reparenting', () => {
    const root = newObject('bone', 'Root', [0, 0, 5]);
    const wing = { ...newObject('bone', 'Wing', [2, 0, 0]), parent: root.id };
    const drone = { ...newObject('drone', 'Drone', [3, 0, 0]), parent: wing.id };
    const rotating = editTransform(editTransform(root, 1, { rotation: [0, 0, 0] }, true), 21, { rotation: [0, Math.PI / 2, 0] }, true);
    const scene = makeProject([rotating, wing, drone]);
    const shifted = applyWorldDelta(scene, new Set([root.id, drone.id]), 1, new Matrix4().makeTranslation(1, 0, 0), 'translate');
    assert.deepEqual(worldPosition(shifted, drone.id, 1).toArray(), [6, 0, 5]);
    const detached = reparent(scene, drone, null, 11);
    const editable = makeProject([rotating, wing, detached]);
    for (const frame of [1, 10, 21, 30]) {
      assert.ok(worldPosition(scene, drone.id, frame).distanceTo(worldPosition(editable, drone.id, frame)) < 1e-6);
    }
  });

  test('moving drones between animated groups preserves inherited motion while a new drone follows its Empty', () => {
    const oldEmpty = newObject('empty', 'Old', [0, 0, 4]);
    oldEmpty.keys.position = setKey(setKey([], 1, [0, 0, 4], 'ease'), 21, [8, 0, 4], 'linear');
    const newEmpty = newObject('empty', 'New', [0, 2, 4]);
    newEmpty.keys.position = setKey(setKey([], 1, [0, 2, 4], 'linear'), 21, [-4, 2, 4], 'linear');
    const attached = { ...newObject('drone', 'Inherited motion', [0, 0, 2]), parent: oldEmpty.id };
    const fresh = newObject('drone', 'Fresh', [2, 2, 6]);
    const before = makeProject([oldEmpty, newEmpty, attached, fresh], 21);
    const frame = 11;
    const moved = reparent(before, attached, newEmpty.id, frame, { attachUnanimated: true });
    const bound = reparent(before, fresh, newEmpty.id, frame, { attachUnanimated: true });
    const after = { ...before, objects: [oldEmpty, newEmpty, moved, bound] };
    for (let at = before.start; at <= before.end; at++) {
      assert.ok(worldPosition(before, attached.id, at).distanceTo(worldPosition(after, attached.id, at)) < 1e-8);
    }
    assert.deepEqual(bound.keys.position, []);
    assert.ok(worldPosition(before, fresh.id, frame).distanceTo(worldPosition(after, fresh.id, frame)) < 1e-8);
    assert.ok(worldPosition(after, fresh.id, 21).distanceTo(new Vector3(0, 2, 6)) < 1e-8);
  });

  test('places a large spatial formation and previews motion without altering existing keys', () => {
    const locations = formation('sphere', 200, 10, 13);
    assert.equal(new Set(locations.map(p => p[2])).size, 200);
    assert.ok(locations.every(p => Math.abs(Math.hypot(p[0], p[1], p[2] - 13) - 10) < 1e-8));
    const objects = locations.map((p, i) => newObject('drone', 'Drone ' + i, p));
    const stage = makeProject(objects);
    const keys = bakeMotion(stage, new Set(objects.map(o => o.id)), 1, { kind: 'bird', frames: 24, amplitude: 2, cycles: 1, spread: .3 });
    assert.equal(keys.size, 200);
    assert.equal(keys.get(objects[0].id)?.length, 25);
    assert.deepEqual(keys.get(objects[0].id)?.[0].value, locations[0]);
    assert.ok(objects.every(o => !o.keys.position.length));
  });

  test('lays flat formations on the selected grid and keeps spheres three-dimensional', () => {
    const front = { axis: 'y', offset: 4 } as const;
    const side = { axis: 'x', offset: -3 } as const;
    const ring = formation('ring', 8, 5, 7, front);
    assert(ring.every(([x, y, z]) => y === 4 && Math.abs(Math.hypot(x, z - 7) - 5) < 1e-8));
    assert.deepEqual(formation('row', 3, 2, 7, side), [[-3, -2, 7], [-3, 0, 7], [-3, 2, 7]]);
    assert.deepEqual(formation('sphere', 8, 5, 7, front), formation('sphere', 8, 5, 7));
  });

  test('layers motion over a moving route in world Z even under a rotating parent', () => {
    const root = newObject('empty', 'Parent', [1, 3, 5]);
    root.keys.rotation = setKey(setKey([], 1, [0, 0, 0], 'linear'), 21, [Math.PI / 4, Math.PI / 3, 0], 'linear');
    root.keys.scale = setKey(setKey([], 1, [1, 1, 1], 'linear'), 21, [2, 1, 3], 'linear');
    const drone = { ...newObject('drone', 'Travel', [0, 0, 0]), parent: root.id };
    drone.keys.position = setKey(setKey([], 1, [0, 0, 0], 'linear'), 21, [8, 2, 0], 'linear');
    const project = makeProject([root, drone], 21);
    const settings = { kind: 'sine' as const, frames: 20, amplitude: 2, cycles: .75, spread: .24 };
    const added = bakeMotion(project, new Set([drone.id]), 1, { ...settings, followPath: true }).get(drone.id)!;
    assert.deepEqual(added[0].value, [0, 0, 0]);
    assert.deepEqual(added.at(-1)!.value, [8, 2, 0]);
    const combined = makeProject([root, { ...drone, keys: { ...drone.keys, position: added } }], 21);
    const change = worldPosition(combined, drone.id, 6).sub(worldPosition(project, drone.id, 6));
    assert.ok(change.distanceTo(new Vector3(0, 0, 2 * Math.sin(2 * Math.PI * .75 * 5 / 20))) < 1e-8);
    const replaced = bakeMotion(project, new Set([drone.id]), 1, settings).get(drone.id)!;
    assert.notDeepEqual(replaced.at(-1)!.value, [8, 2, 0]);
  });

  test('both motion modes keep the original route at every frame outside the effect', () => {
    for (const interpolation of ['linear', 'ease', 'hold'] as const) {
      const drone = newObject('drone', 'Travel', [0, 0, 4]);
      drone.keys.position = setKey(setKey([], 1, [0, 0, 4], interpolation), 41, [16, 4, 4], 'linear');
      const project = makeProject([drone], 41);
      for (const followPath of [true, false]) {
        const edited = applyMotion(project, new Set([drone.id]), 11, {
          kind: 'sine', frames: 10, amplitude: 2, cycles: .75, spread: .2, followPath,
        }).objects[0];
        for (let frame = 1; frame <= project.end; frame++) {
          if (frame >= 11 && frame <= 21 && !(followPath && (frame === 11 || frame === 21))) continue;
          const before = new Vector3(...sampleTransform(drone, frame).position);
          const after = new Vector3(...sampleTransform(edited, frame).position);
          assert.ok(before.distanceTo(after) < 1e-8, `${interpolation} at frame ${frame} (followPath=${followPath})`);
        }
        assert.notEqual(sampleTransform(edited, 14).position[2], 4);
        assert.equal(edited.keys.position[0], drone.keys.position[0]);
        assert.equal(edited.keys.position.at(-1), drone.keys.position.at(-1));
      }
    }
    const hovering = newObject('drone', 'Hovering', [0, 0, 4]);
    const restored = applyMotion(makeProject([hovering], 41), new Set([hovering.id]), 11, {
      kind: 'bird', frames: 10, amplitude: 2, cycles: .25, spread: 0,
    }).objects[0];
    assert.notEqual(sampleTransform(restored, 21).position[2], 4);
    assert.deepEqual(sampleTransform(restored, 22).position, hovering.transform.position);
    assert.deepEqual(sampleTransform(restored, 41).position, hovering.transform.position);
  });

  test('reports crossing, speed, boundary and altitude by object and frame', async () => {
    const moving = (name: string, x: number) => editTransform(
      editTransform(newObject('drone', name, [x, 0, 5]), 1, { position: [x, 0, 5] }, true),
      2, { position: [-x, 0, 5] }, true,
    );
    const a = moving('A', -3);
    const b = moving('B', 3);
    const c = newObject('drone', 'Outside', [50, 0, 40]);
    const report = await inspectShow(makeProject([a, b, c], 2));
    assert.equal(report.minimum, 0);
    assert.ok(report.findings.some(f => f.kind === 'ระยะห่าง' && f.frame === 2 && f.id === b.id && f.other === a.id && f.fraction === .5));
    assert.ok(report.findings.some(f => f.id === c.id && f.kind === 'ความสูง'));
    assert.ok(report.findings.some(f => f.id === c.id && f.kind === 'ขอบเขต'));
    assert.equal(report.maximum, 60);
    const heart = await inspectShow(demoProject());
    assert.equal(heart.minimum, 2);
    assert.equal(heart.total, 0);
  });

  test('does not repeat an endpoint warning at the next frame when drones move apart', async () => {
    const a = newObject('drone', 'Still', [0, 0, 5]);
    const b = editTransform(editTransform(newObject('drone', 'Moving', [1, 0, 5]), 1, { position: [1, 0, 5] }, true),
      2, { position: [4, 0, 5] }, true);
    const report = await inspectShow(makeProject([a, b], 2));
    assert.deepEqual(report.findings.filter(f => f.kind === 'ระยะห่าง').map(f => f.frame), [1]);
    assert.equal(report.minimum, 1);
  });

  test('does not invent a crossing when drones swap positions on a held key', async () => {
    const moving = (name: string, x: number) => {
      const drone = newObject('drone', name, [x, 0, 5]);
      drone.keys.position = setKey(setKey([], 1, [x, 0, 5], 'hold'), 2, [-x, 0, 5], 'linear');
      return drone;
    };
    const report = await inspectShow(makeProject([moving('A', -3), moving('B', 3)], 2));
    assert.equal(report.minimum, 6);
    assert.equal(report.counts['ระยะห่าง'], 0);
    assert.equal(report.counts['ความเร็ว'], 2);
  });

  test('locates a close approach just before a held position jumps', async () => {
    const parent = newObject('empty', 'Held parent', [0, 0, 5]);
    parent.keys.position = setKey(setKey([], 1, [0, 0, 5], 'hold'), 2, [6, 0, 5], 'linear');
    const held = { ...newObject('drone', 'Held', [0, 0, 0]), parent: parent.id };
    const approach = newObject('drone', 'Approach', [-3, 0, 5]);
    approach.keys.position = setKey(setKey([], 1, [-3, 0, 5], 'linear'), 2, [-.5, 0, 5], 'linear');
    const report = await inspectShow(makeProject([parent, held, approach], 2));
    const finding = report.findings.find(row => row.kind === 'ระยะห่าง')!;
    assert.equal(finding.fraction, 1);
    assert.equal(finding.value, .5);
    assert.deepEqual(finding.closestPoints, [[-.5, 0, 5], [0, 0, 5]]);
  });

  test('follows a rotating parent arc when checking separation and speed', async () => {
    const parent = newObject('empty', 'Pivot', [0, 0, 5]);
    parent.keys.rotation = setKey(setKey([], 1, [0, 0, 0], 'linear'), 2, [0, 0, Math.PI], 'linear');
    const orbiting = { ...newObject('drone', 'Orbiting', [5, 0, 0]), parent: parent.id };
    const center = newObject('drone', 'Center', [0, 0, 5]);
    const clear = await inspectShow(makeProject([parent, orbiting, center], 2));
    assert.equal(clear.counts['ระยะห่าง'], 0);
    assert.ok(clear.minimum > 4.99 && clear.minimum <= 5);
    assert.ok(clear.maximum > 156 && clear.maximum < 158);

    const inPath = newObject('drone', 'On the arc', [0, 5, 5]);
    const crossing = await inspectShow(makeProject([parent, orbiting, inPath], 2));
    const finding = crossing.findings.find(row => row.kind === 'ระยะห่าง')!;
    assert.ok(finding.value < 1e-8);
    assert.ok(Math.abs(finding.fraction! - .5) < 1e-8);
    assert.ok(new Vector3(...finding.closestPoints![1]).distanceTo(new Vector3(0, 5, 5)) < 1e-8);
  });

  test('static positions retain per-frame counts while bounding the warning list', async () => {
    const a = newObject('drone', 'A', [0, 0, 5]);
    const b = newObject('drone', 'B', [1, 0, 5]);
    b.keys.position = setKey([], 15, [1, 0, 5], 'linear');
    const report = await inspectShow(makeProject([a, b], 401));
    assert.equal(report.total, 401);
    assert.equal(report.counts['ระยะห่าง'], 401);
    assert.equal(report.minimum, 1);
    assert.equal(report.maximum, 0);
    assert.equal(report.findings.length, 375);
    assert.equal(report.findings.at(-1)?.frame, 375);
    const late = safetyAtFrame(report.visuals, 401);
    assert.deepEqual(late.pairs, [[b.id, a.id]]);
    assert.equal(late.marks.get(a.id), safetyMarks.close);
    assert.equal(late.marks.get(b.id), safetyMarks.close);
    assert.equal(safetyAtFrame(report.visuals, 402).marks.size, 0);
  });

  test('scene safety separates nearby pairs from a fast drone as the playhead moves', async () => {
    const drones = Array.from({ length: 10 }, (_, index) => newObject('drone', `Drone ${index}`, [index * 4 - 18, 0, 5]));
    const [speed, ...rest] = drones;
    speed.keys.position = setKey(setKey([], 1, [-18, 0, 5], 'linear'), 2, [-18, 5, 5], 'linear');
    const [a, b] = rest.slice(-2);
    b.keys.position = setKey(setKey([], 1, [a.transform.position[0] + 1, 0, 5], 'linear'), 3, b.transform.position, 'linear');
    const report = await inspectShow(makeProject(drones, 4));
    assert.deepEqual(safetyAtFrame(report.visuals, 1).pairs, [[b.id, a.id]]);
    const moving = safetyAtFrame(report.visuals, 2);
    assert.equal(moving.marks.get(speed.id), safetyMarks.fast);
    assert.equal(moving.marks.get(b.id), safetyMarks.fast);
    assert.equal(moving.pairs.length, 0);
    assert.equal(safetyAtFrame(report.visuals, 4).marks.size, 0);
  });

  test('retains the most severe crossing and its markers beyond the report limit', async () => {
    const still = newObject('drone', 'Still', [0, 0, 5]);
    const moving = newObject('drone', 'Moving', [1, 0, 5]);
    moving.keys.position = setKey(setKey([], 400, [1, 0, 5], 'linear'), 401, [-1, 0, 5], 'linear');
    const report = await inspectShow(makeProject([still, moving], 401));
    assert.equal(report.findings.filter(finding => finding.kind === 'ระยะห่าง').at(-1)?.frame, 375);
    assert.equal(report.worst['ระยะห่าง']?.frame, 401);
    assert.deepEqual(report.worst['ระยะห่าง']?.closestPoints, [[0, 0, 5], [0, 0, 5]]);
    assert.equal(report.worst['ความเร็ว']?.value, 20);
  });

  test('ranks height and boundary warnings by how far they exceed the grid limits', async () => {
    const high = newObject('drone', 'High', [0, 0, 32]);
    const low = newObject('drone', 'Low', [0, 0, -6]);
    const wide = newObject('drone', 'Wide', [2.5, 0, 8]);
    const deep = newObject('drone', 'Deep', [0, 21, 8]);
    const project = makeProject([high, low, wide, deep], 1);
    project.safety = { ...project.safety, minHeight: -2, maxHeight: 30, areaX: 2, areaY: 40 };
    const report = await inspectShow(project);
    assert.equal(report.worst['ความสูง']?.id, low.id);
    assert.equal(report.worst['ขอบเขต']?.id, wide.id);
  });

  test('uses the same volume for the displayed frame and depth checks', async () => {
    const edge = newObject('drone', 'At edge', [0, -7, 5]);
    const outside = newObject('drone', 'Outside Y', [0, 7.1, 5]);
    const project = { ...makeProject([edge, outside], 1), safety: { ...blankProject.safety, areaY: 14, minHeight: 2, maxHeight: 12 } };
    assert.deepEqual(flightVolume(project.safety), {
      min: [-20, -7, 2], max: [20, 7, 12], center: [0, 0, 7], size: [40, 14, 10],
    });
    const report = await inspectShow(project);
    assert.deepEqual(report.findings.filter(f => f.kind === 'ขอบเขต').map(f => f.id), [outside.id]);
  });

  test('preserves the working altitude and clamps it to the flight volume', () => {
    const stored = validateProject({ ...blankProject, placementZ: 8 });
    assert.equal(workPlaneHeight(blankProject), 2);
    assert.equal(workPlaneHeight(stored), 8);
    assert.equal(workPlaneHeight({ ...stored, safety: { ...stored.safety, maxHeight: 6 } }), 6);
    assert.equal(workPlaneHeight({ ...stored, safety: { ...stored.safety, minHeight: 10 } }), 10);
  });

  test('places the demo heart on XY and updates only the unedited vertical sample', () => {
    const demo = demoProject();
    assert.deepEqual(demo.objects.map(o => o.transform.position), heart.map(([x, , z]) => [x, z - 6, workPlaneHeight(demo)]));
    const old = validateProject({
      ...demo,
      objects: demo.objects.map((o, i) => ({ ...o, transform: { ...o.transform, position: heart[i] } })),
    });
    assert.deepEqual(updateLegacyDemo(old), demo);
    const edited = { ...old, objects: old.objects.map((o, i) => i === 0 ? { ...o, color: '#111111' } : o) };
    assert.equal(updateLegacyDemo(edited), edited);
  });

  test('puts selected drones on each world work plane at the current frame', () => {
    const empty = newObject('empty', 'Formation', [3, 5, 8]);
    empty.transform.rotation = [.5, .2, 1];
    empty.transform.scale = [2, 1, 3];
    const drone = { ...newObject('drone', 'Selected', [0, 0, 0]), parent: empty.id };
    drone.keys.position = setKey(setKey([], 1, [1, 2, 3], 'linear'), 11, [3, 4, 5], 'linear');
    const other = newObject('drone', 'Outside selection', [2, 4, 6]);
    const project = validateProject({ ...makeProject([empty, drone, other]), placementX: 4, placementY: -3, placementZ: 7 });
    const before = worldPosition(project, drone.id, 6);
    for (const [axis, offset] of [['x', 4], ['y', -3], ['z', 7]] as const) {
      const placed = placeDronesOnGrid(project, new Set([empty.id, drone.id]), 6, axis);
      const expected = before.clone();
      expected[axis] = offset;
      assert.ok(worldPosition(placed, drone.id, 6).distanceTo(expected) < 1e-8);
      assert.deepEqual(worldPosition(placed, drone.id, 11), worldPosition(project, drone.id, 11));
      assert.equal(placed.objects[0], project.objects[0]);
      assert.equal(placed.objects[2], project.objects[2]);
    }
  });

  test('treats entered axis extents as distances to both sides of zero', async () => {
    const safety = withFlightExtent(withFlightExtent(withFlightExtent(blankProject.safety, 'x', 50), 'y', 30), 'z', 50);
    assert.deepEqual(flightVolume(safety), {
      min: [-50, -30, -50], max: [50, 30, 50], center: [0, 0, 0], size: [100, 60, 100],
    });
    const inside = newObject('drone', 'On lower face', [0, 0, -50]);
    const outside = newObject('drone', 'Below lower face', [0, 0, -51]);
    const report = await inspectShow({ ...makeProject([inside, outside], 1), safety });
    assert.deepEqual(report.findings.filter(f => f.kind === 'ความสูง').map(f => f.id), [outside.id]);
  });

  test('opens older flight boxes with unchanged X/Y and centers the widest height about zero', () => {
    const original = { ...blankProject, safety: { ...blankProject.safety, areaX: 100, areaY: 60, minHeight: -50, maxHeight: 25 } };
    const loaded = validateProject(original);
    assert.deepEqual(flightVolume(loaded.safety).size, [100, 60, 100]);
    assert.deepEqual(flightVolume(loaded.safety).center, [0, 0, 0]);
    assert.equal(original.safety.maxHeight, 25);
  });

  test('writes an ASCII-encoded export payload containing the supported rig', () => {
    const bone = newObject('bone', 'ปีกซ้าย', [0, 0, 3]);
    const drone = { ...newObject('drone', '"\n# name', [1, 0, 0]), parent: bone.id };
    const python = exportBlender(makeProject([bone, drone]));
    const base64 = /b64decode\("([A-Za-z0-9+/=]+)"\)/.exec(python)?.[1];
    assert.ok(base64);
    const data = JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
    assert.equal(data.objects[1].parent, bone.id);
    assert.equal(data.objects[1].name, drone.name);
    assert.deepEqual(data.steps[drone.id][0].position, [1, 0, 0]);
  });

  test('exports LED colors for both object display and emission', () => {
    const project = applyShowScript(blankProject, scriptExamples.lights.source);
    const python = exportBlender(project);
    assert.match(python, /obj\.color = rgba/);
    assert.match(python, /obj\.keyframe_insert\(data_path="color", frame=frame\)/);
    assert.match(python, /socket\.keyframe_insert\(data_path="default_value", frame=frame\)/);
    const payload = /b64decode\("([A-Za-z0-9+/=]+)"\)/.exec(python)?.[1];
    assert.ok(payload);
    const { steps } = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    const last = steps['py-drone-5'] as { frame: number; color: string }[];
    assert.equal(last.find(entry => entry.frame === 21)?.color, '#000000');
    assert.equal(last.find(entry => entry.frame === 31)?.color, sampleColor(project.objects.at(-1)!, 31));
  });
});

test('rerunning Python replaces its formation and checks the edited motion', async () => {
  const original = demoProject();
  const slow = applyShowScript(original, heartScript);
  assert.equal(slow.objects.length, original.objects.length + 11);
  const empty = slow.objects.find(object => object.kind === 'empty')!;
  const children = slow.objects.filter(object => object.parent === empty.id);
  assert.equal(empty.emptyDisplay, 'cube');
  assert.equal(children.length, 10);
  const from = evaluate(slow.objects, 1);
  const to = evaluate(slow.objects, 31);
  for (const child of children) {
    assert.equal(child.keys.position.length, 0);
    assert.equal(to.get(child.id)!.elements[14] - from.get(child.id)!.elements[14], 2);
  }
  assert.equal((await inspectShow(slow)).total, 0);
  const fast = applyShowScript(slow, heartScript.replace('frame=31', 'frame=2'));
  assert.equal(fast.objects.length, slow.objects.length);
  assert.equal((await inspectShow(fast)).counts['ความเร็ว'], 10);
  assert.throws(() => applyShowScript(fast, 'import os'), /บรรทัด 1/);
  const mismatched = ['import bpy', 'points = [(0, 0), (1, 2, 3)]', 'for x, y in points:',
    '    bpy.ops.mesh.primitive_uv_sphere_add(location=(x, y, 0))'].join('\n');
  assert.throws(() => applyShowScript(original, mismatched),
    error => error instanceof ShowScriptError && error.line === 3 && /ข้อมูลแถว 2 ใน points/.test(error.message));
});

test('Blender Python applies sphere radius and keys local rotation independently from position', () => {
  const script = heartScript.replace('radius=0.2', 'radius=0.44') + '\n' + [
    'formation.rotation_euler = (0, 0, 0)',
    'formation.keyframe_insert(data_path="rotation_euler", frame=1)',
    'formation.rotation_euler = (0, 0, 1.57)',
    'formation.keyframe_insert(data_path="rotation_euler", frame=61)',
  ].join('\n');
  const show = applyShowScript(blankProject, script);
  const empty = show.objects.find(o => o.kind === 'empty')!;
  const drone = show.objects.find(o => o.parent === empty.id && o.transform.position[0] !== 0)!;
  assert.deepEqual(drone.transform.scale, [2, 2, 2]);
  assert.deepEqual(empty.keys.rotation.map(key => key.frame), [1, 61]);
  assert.deepEqual(empty.keys.position.map(key => key.frame), [1, 31, 61]);
  assert.ok(worldPosition(show, drone.id, 1).distanceTo(worldPosition(show, drone.id, 61)) > 1);
  assert.throws(() => applyShowScript(blankProject, script.replace('0.44', '-0.44')), /บรรทัด 10.*รัศมี Sphere/);
});

test('Python examples create independent linked formations that move together', () => {
  const spin = applyShowScript(blankProject, scriptExamples.spin.source);
  const empty = spin.objects.find(object => object.id === 'py-empty-1')!;
  assert.equal(spin.objects.filter(object => object.parent === empty.id).length, 10);
  assert.deepEqual(sampleTransform(empty, 61).rotation, [0, 0, .35]);
  assert.ok(worldPosition(spin, 'py-drone-2', 61).distanceTo(worldPosition(spin, 'py-drone-2', 1)) > 0);
  const row = applyShowScript(spin, scriptExamples.row.source);
  assert.equal(row.objects.filter(object => object.parent === empty.id).length, 5);
  for (const drone of row.objects.filter(object => object.kind === 'drone')) {
    assert.deepEqual(worldPosition(row, drone.id, 41).sub(worldPosition(row, drone.id, 1)).toArray(), [6, 0, 0]);
  }
});

test('Python RGBA keys start each drone’s fade at its own frame', () => {
  const source = scriptExamples.lights.source;
  const result = applyShowScript(blankProject, source);
  const drones = result.objects.filter(object => object.kind === 'drone');
  assert.equal(drones.length, 5);
  assert.deepEqual(drones.map(drone => drone.keys.color.at(-1)?.frame), [11, 16, 21, 26, 31]);
  assert.deepEqual(drones.at(-1)?.keys.color.map(key => key.frame), [1, 21, 31]);
  assert.notEqual(sampleColor(drones[0], 6), '#000000');
  assert.equal(sampleColor(drones[4], 21), '#000000');
  assert.equal(sampleColor(drones[4], 26), sampleColor(drones[0], 6));
  assert.equal(sampleColor(drones[4], 31), sampleColor(drones[0], 11));
  assert.throws(() => applyShowScript(blankProject, source.replace('(1, 0.05, 0.24, 1)', '(2, 0.05, 0.24, 1)')), /ใส่สี/);
  assert.throws(() => applyShowScript(blankProject, source.replace('drone.color = (0', 'formation.color = (0')), /ตั้งสี LED ให้ Sphere/);
});

test('LED reveal fades from black in descending world height and gradient uses both endpoint colors', () => {
  const high = newObject('drone', 'High', [0, 0, 8]);
  const low = newObject('drone', 'Low', [0, 0, 2]);
  const project = makeProject([low, high]);
  const ids = new Set([low.id, high.id]);
  const settings = { order: '-z', colors: ['#12ce9a', '#a832f0'], step: 3, fade: 2, chance: .5 } as const;
  const reveal = applyLedEffect(project, ids, 1, 20, { ...settings, colors: [...settings.colors], effect: 'reveal' });
  assert.equal(sampleColor(reveal.objects[1], 3), '#12ce9a');
  assert.equal(sampleColor(reveal.objects[0], 3), '#000000');
  assert.equal(sampleColor(reveal.objects[0], 6), '#12ce9a');
  const gradient = applyLedEffect(project, ids, 1, 20, { ...settings, colors: [...settings.colors], effect: 'gradient', step: 0, fade: 0 });
  assert.equal(sampleColor(gradient.objects[1], 1), '#12ce9a');
  assert.equal(sampleColor(gradient.objects[0], 1), '#a832f0');
});

test('inserting an LED effect or a fade preserves colors before and after its range', () => {
  const ease = newObject('drone', 'Ease', [0, 0, 4]);
  ease.keys.color = setKey(setKey([], 1, '#ff0000', 'ease'), 60, '#0000ff', 'linear');
  const fade = newObject('drone', 'Fade', [4, 0, 4]);
  fade.keys.color = setColorKey(setColorKey([], 15, '#ff0000', 'linear', 12), 46, '#ffff00', 'hold', 24);
  const stat = newObject('drone', 'Static', [8, 0, 4]);
  const project = { ...makeProject([ease, fade, stat]), end: 60 };
  const ids = new Set(project.objects.map(drone => drone.id));
  const settings = { effect: 'gradient', order: 'x', colors: ['#00aa00', '#00ff00'], step: 2, fade: 1, chance: .5 } as const;
  const affected = [
    applyLedEffect(project, ids, 9, 28, { ...settings, colors: [...settings.colors] }),
    fadeBetweenColors(project, ids, 9, 28, '#00aa00', '#00ff00'),
  ];
  for (const [edit, result] of affected.entries()) {
    const validated = validateProject(result);
    for (const [index, drone] of project.objects.entries()) {
      const edited = validated.objects[index];
      for (let frame = project.start; frame <= project.end; frame++) {
        if (frame >= 9 && (frame <= 28 || (edit === 1 && drone === stat))) continue;
        assert.equal(sampleColor(edited, frame, project.start), sampleColor(drone, frame, project.start), drone.name + ' frame ' + frame);
      }
    }
    assert.equal(sampleColor(validated.objects[0], 20), edit === 0 ? '#00aa00' : mixColor('#00aa00', '#00ff00', 11 / 19));
    assert.equal(sampleColor(validated.objects[2], 60), edit === 0 ? stat.color : '#00ff00');
    assert.ok(validated.objects[2].keys.color.length <= 5);
  }
});

test('LED keys interpolate from black, between colors, and then hold the last color', () => {
  const drone = newObject('drone', 'Animated', [0, 0, 2]);
  drone.keys.color = setKey(setKey([], 11, '#ff0000', 'linear'), 21, '#0000ff', 'linear');
  const staticDrone = newObject('drone', 'Static', [2, 0, 2]);
  const unselected = newObject('drone', 'Unselected', [4, 0, 2]);
  const project = { ...makeProject([drone, staticDrone, unselected]), start: 0 };
  const result = validateProject(turnOffLeds(project, new Set([drone.id, staticDrone.id]), 0));
  const [animated, off] = result.objects;
  assert.equal(sampleColor(animated, 0), '#000000');
  assert.equal(sampleColor(animated, 5), mixColor('#000000', '#ff0000', 5 / 11));
  assert.equal(sampleColor(animated, 11), '#ff0000');
  assert.equal(sampleColor(animated, 16), mixColor('#ff0000', '#0000ff', .5));
  assert.equal(sampleColor(animated, 30), '#0000ff');
  assert.equal(sampleColor(off, 30), '#000000');
  assert.deepEqual(result.objects[2], unselected);
});

test('each drone stays dark before its own first LED key', () => {
  const frames = [1, 4, 7, 11];
  const drones = frames.map(frame => {
    const drone = newObject('drone', String(frame), [frame, 0, 2]);
    drone.keys.color = setKey([], frame, '#ff3e94', 'linear');
    return drone;
  });
  assert.deepEqual(drones.map(drone => sampleColor(drone, 6)), ['#ff3e94', '#ff3e94', '#000000', '#000000']);
  assert.equal(sampleColor(drones[3], 10), '#000000');
  assert.equal(sampleColor(drones[3], 11), '#ff3e94');
  const staticDrone = newObject('drone', 'Static', [0, 0, 2]);
  assert.equal(sampleColor(staticDrone, 1), staticDrone.color);
});

test('manual LED cue fades during the last ten frames, including after a timeline move', async () => {
  const drone = newObject('drone', 'Selected', [0, 0, 2]);
  drone.keys.color = setKey(setKey([], 1, '#000000', 'linear'), 41, '#0000ff', 'linear');
  const other = newObject('drone', 'Other', [2, 0, 2]);
  const project = makeProject([drone, other], 45);
  const selected = new Set([drone.id]);
  const scheduled = fadeLedInByFrame(project, selected, 30, '#ff0000');
  const [switched, untouched] = scheduled.objects;
  assert.equal(sampleColor(switched, 1), '#000000');
  assert.equal(sampleColor(switched, 19), '#000000');
  assert.equal(sampleColor(switched, 20), '#000000');
  assert.equal(sampleColor(switched, 25), mixColor('#000000', '#ff0000', .5));
  assert.equal(sampleColor(switched, 30), '#ff0000');
  assert.equal(sampleColor(switched, 41), '#0000ff');
  assert.equal(untouched, other);
  const [early] = fadeLedInByFrame(project, selected, 5, '#ff0000').objects;
  assert.equal(sampleColor(early, 3, 1), mixColor('#000000', '#ff0000', .5));
  const [first] = fadeLedInByFrame(project, selected, 1, '#ff0000').objects;
  assert.equal(sampleColor(first, 1), '#ff0000');
  const { editTimelineKeys } = await import('../src/lightshow/timeline-keys');
  const moved = editTimelineKeys(validateProject(JSON.parse(JSON.stringify(scheduled))), selected, [{ channel: 'color', frame: 30 }], 5);
  assert.ok('project' in moved);
  assert.equal(sampleColor(moved.project.objects[0], 24), '#000000');
  assert.equal(sampleColor(moved.project.objects[0], 30), mixColor('#000000', '#ff0000', .5));
  assert.equal(sampleColor(moved.project.objects[0], 35), '#ff0000');
  const [short] = fadeLedInByFrame(project, selected, 30, '#ff0000', 4).objects;
  assert.equal(sampleColor(short, 26), '#000000');
  assert.equal(sampleColor(short, 28), mixColor('#000000', '#ff0000', .5));
  const [instant] = validateProject(fadeLedInByFrame(project, selected, 30, '#ff0000', 0)).objects;
  assert.equal(sampleColor(instant, 29), '#000000');
  assert.equal(sampleColor(instant, 30), '#ff0000');
});

test('lesson review keeps completed steps and visits only unresolved skips', async () => {
  const { completedSteps, exitLessonReview, goBackInLesson, moveLessonForward, reviewSkippedStep } = await import('../src/lightshow/lesson-progress');
  const finished = { lesson: 'controls' as const, step: 5, skipped: [1, 3] };
  const review = goBackInLesson(finished, 5);
  assert.equal(review.step, 1);
  assert.deepEqual(completedSteps(review), [0, 2, 4]);
  const next = moveLessonForward(review, 5, true);
  assert.equal(next.step, 3);
  assert.deepEqual(next.skipped, [3]);
  const fixed = moveLessonForward(next, 5, true);
  assert.equal(fixed.step, 5);
  assert.equal(fixed.reviewing, false);
  assert.deepEqual(fixed.skipped, []);
  assert.equal(completedSteps(fixed).length, 5);
  assert.equal(reviewSkippedStep(finished, 5, 2), finished);
  const lastFirst = reviewSkippedStep(finished, 5, 3);
  const backToList = moveLessonForward(lastFirst, 5, true);
  assert.equal(backToList.step, 5);
  assert.deepEqual(backToList.skipped, [1]);
  assert.deepEqual(completedSteps(backToList).sort((a, b) => a - b), [0, 2, 3, 4]);
  const midway = { lesson: 'controls' as const, step: 4, passed: [0, 2], skipped: [1, 3] };
  const midwayReview = reviewSkippedStep(midway, 8, 1);
  assert.equal(midwayReview.reviewReturn, 4);
  assert.equal(exitLessonReview(midwayReview, 8).step, 4);
  assert.deepEqual(exitLessonReview(midwayReview, 8).skipped, [1, 3]);
  assert.deepEqual(moveLessonForward(midwayReview, 8, true), {
    ...midway, passed: [0, 2, 1], skipped: [3], reviewing: false, reviewReturn: undefined,
  });
});

test('merging lesson reports averages only the recorded step times', async () => {
  const { combineInsightReports, emptyInsights, insightRows, readInsightReport, recordInsight } = await import('../src/lightshow/lesson-insights');
  const initial = { ...emptyInsights, enabled: true };
  const legacy = recordInsight(initial, 'controls', 0, 'skip');
  const timed = recordInsight(recordInsight(initial, 'controls', 0, 'pass', undefined, 12), 'controls', 0, 'skip', 'tool', 8);
  const row = insightRows(combineInsightReports([legacy, timed]))[0];
  assert.equal(row.skip + row.pass, 3);
  assert.deepEqual(row.time, { samples: 2, seconds: 20 });
  const imported = readInsightReport(JSON.stringify({ version: 1, steps: [row] }));
  assert.deepEqual(insightRows(imported)[0].time, row.time);
  const invalid = readInsightReport(JSON.stringify({ version: 1, steps: [{ ...row, time: { samples: 4, seconds: 20 } }] }));
  assert.equal(insightRows(invalid)[0].time, undefined);
});

test('workspace tool settings keep valid inputs and default missing or invalid saves', async () => {
  const { defaultWorkspaceTools, readWorkspaceTools } = await import('../src/lightshow/workspace-tools');
  assert.deepEqual(readWorkspaceTools(undefined), defaultWorkspaceTools);
  assert.deepEqual(readWorkspaceTools({ colorA: 'bad', ledCueFrame: -1 }), defaultWorkspaceTools);
  const saved = {
    ...defaultWorkspaceTools,
    colorA: '#010203',
    fadeEnd: 21,
    ledEffectEnd: 38,
    ledCueFrame: 45,
    ledCueDuration: 5,
    effect: { ...defaultWorkspaceTools.effect, kind: 'bird' as const, followPath: true },
  };
  assert.deepEqual(readWorkspaceTools(saved), saved);
  assert.equal(readWorkspaceTools({ fadeEnd: 52 }).fadeEnd, 52);
  assert.equal(readWorkspaceTools({ fadeEnd: 52 }).ledEffectEnd, 52);
});

test('a crowded formation cannot hide the warning for another category', async () => {
  const crowded = Array.from({ length: 40 }, (_, i) => newObject('drone', 'Crowd ' + i, [0, 0, 2]));
  const moving = newObject('drone', 'Outside X', [0, 12, 2]);
  moving.keys.position = setKey(setKey([], 1, [0, 12, 2], 'hold'), 3, [6, 12, 2], 'linear');
  const project = { ...makeProject([...crowded, moving], 3), safety: { ...blankProject.safety, areaX: 10, areaY: 40 } };
  const report = await inspectShow(project);
  assert.ok(report.counts['ระยะห่าง'] > 1500);
  assert.ok(report.findings.some(f => f.kind === 'ความเร็ว' && f.id === moving.id));
  assert.deepEqual(report.findings.find(f => f.kind === 'ขอบเขต' && f.id === moving.id)?.position, [6, 12, 2]);
});

test('the flight data changes when timing or motion changes, but not when editing LED cues', () => {
  const drone = newObject('drone', 'One', [0, 0, 2]);
  const project = makeProject([drone]);
  const colored = { ...drone, keys: { ...drone.keys, color: setKey(drone.keys.color, 8, '#ffffff', 'linear') } };
  assert.equal(sameFlightData(project, { ...project, objects: [colored] }), true);
  assert.equal(sameFlightData(project, { ...project, fps: 20 }), false);
  const moved: ShowObject = { ...drone, keys: { ...drone.keys, position: setKey(drone.keys.position, 8, [2, 0, 2], 'linear') } };
  assert.equal(sameFlightData(project, { ...project, objects: [moved] }), false);
});

test('timeline moves grouped keys together and rejects a conflicting destination atomically', async () => {
  const { editTimelineKeys, prepareTimelineRetiming } = await import('../src/lightshow/timeline-keys');
  const a = newObject('drone', 'A', [0, 0, 2]);
  const b = newObject('drone', 'B', [3, 0, 2]);
  a.keys.color = setKey(setKey([], 1, '#000000', 'hold'), 3, '#ffffff', 'ease');
  a.keys.position = setKey([], 3, [0, 0, 5], 'linear');
  b.keys.color = setKey(setKey([], 1, '#000000', 'hold'), 5, '#00ff00', 'linear');
  const project = makeProject([a, b]);
  const marks = [{ channel: 'color', frame: 1 }, { channel: 'color', frame: 3 }, { channel: 'position', frame: 3 }] as const;
  const moved = editTimelineKeys(project, new Set([a.id, b.id]), marks, 2);
  assert.ok('project' in moved);
  assert.deepEqual(moved.project.objects[0].keys.color.map(k => [k.frame, k.interpolation]), [[3, 'hold'], [5, 'ease']]);
  assert.deepEqual(moved.project.objects[0].keys.position[0].value, [0, 0, 5]);
  assert.deepEqual(moved.project.objects[1].keys.color.map(k => k.frame), [3, 5]);
  const blocked = editTimelineKeys(project, new Set([a.id, b.id]), marks, 4);
  assert.deepEqual(blocked, { blockedFrame: 5 });
  const check = prepareTimelineRetiming(project.objects, marks, project.start, project.end);
  assert.equal(check(2), undefined);
  assert.equal(check(4), 5);
  assert.equal(prepareTimelineRetiming(project.objects, marks, project.start, project.end, true)(2), 3);
  assert.deepEqual(project.objects[0].keys.color.map(k => k.frame), [1, 3]);
});

test('timeline resolves a unique cue owner when the active drone does not own that frame', async () => {
  const { resolveTimelineKey } = await import('../src/lightshow/timeline-keys');
  const a = newObject('drone', 'A', [0, 0, 5]);
  const b = newObject('drone', 'B', [1, 0, 5]);
  const c = newObject('drone', 'C', [2, 0, 5]);
  a.keys.color = setKey([], 11, '#ff0000', 'hold');
  const selected = new Set([a.id, b.id, c.id]);
  const mark = { channel: 'color', frame: 11 } as const;
  assert.equal(resolveTimelineKey([a, b, c], selected, c, mark).source?.object, a);
  b.keys.color = setKey([], 11, '#00ff00', 'linear');
  assert.deepEqual(resolveTimelineKey([a, b, c], selected, c, mark), { source: undefined, ambiguous: true });
  assert.equal(resolveTimelineKey([a, b, c], selected, b, mark).source?.object, b);
});

test('timeline duplication keeps originals and checks them for destination collisions', async () => {
  const { editTimelineKeys } = await import('../src/lightshow/timeline-keys');
  const drone = newObject('drone', 'One', [0, 0, 2]);
  drone.keys.color = setKey(setKey([], 1, '#ff0000', 'hold'), 4, '#0000ff', 'linear');
  const scene = makeProject([drone]);
  const selection = new Set([drone.id]);
  const marks = [{ channel: 'color', frame: 1 }, { channel: 'color', frame: 4 }] as const;
  assert.deepEqual(editTimelineKeys(scene, selection, marks, 3, true), { blockedFrame: 4 });
  const result = editTimelineKeys(scene, selection, marks, 5, true);
  assert.ok('project' in result);
  assert.deepEqual(result.project.objects[0].keys.color.map(key => [key.frame, key.interpolation]), [[1, 'hold'], [4, 'linear'], [6, 'hold'], [9, 'linear']]);
});

test('retiming scales position and LED keys about one playhead and preserves interpolation', async () => {
  const { editTimelineKeys } = await import('../src/lightshow/timeline-keys');
  const drone = newObject('drone', 'One', [0, 0, 2]);
  drone.keys.color = setKey(setKey([], 5, '#ff0000', 'hold'), 15, '#0000ff', 'ease');
  drone.keys.position = setKey([], 15, [1, 0, 2], 'linear');
  const scene = makeProject([drone]);
  const selection = new Set([drone.id]);
  const marks = [{ channel: 'color', frame: 5 }, { channel: 'color', frame: 15 }, { channel: 'position', frame: 15 }] as const;
  const result = editTimelineKeys(scene, selection, marks, { pivot: 10, factor: 1.5 });
  assert.ok('project' in result);
  assert.deepEqual(result.project.objects[0].keys.color.map(key => [key.frame, key.interpolation]), [[3, 'hold'], [18, 'ease']]);
  assert.deepEqual(result.project.objects[0].keys.position[0], { frame: 18, value: [1, 0, 2], interpolation: 'linear' });
  assert.deepEqual(editTimelineKeys(scene, selection, marks, { pivot: 10, factor: .01 }), { blockedFrame: 10 });
  assert.deepEqual(editTimelineKeys(scene, selection, marks, { pivot: 10, factor: 3 }), { blockedFrame: -5 });
  assert.deepEqual(scene.objects[0].keys.color.map(key => key.frame), [5, 15]);
});

test('lesson insights count activity only when enabled and export known steps', async () => {
  const { emptyInsights, readInsights, recordInsight, insightRows } = await import('../src/lightshow/lesson-insights');
  assert.equal(recordInsight(emptyInsights, 'controls', 0, 'hint'), emptyInsights);
  let state = { ...emptyInsights, enabled: true };
  state = recordInsight(state, 'controls', 0, 'open');
  state = recordInsight(state, 'controls', 0, 'hint');
  state = recordInsight(state, 'controls', 0, 'skip');
  assert.equal(recordInsight(state, 'controls', 999, 'open'), state);
  const restored = readInsights(JSON.stringify({ ...state, account: 'ignored' }));
  assert.deepEqual(restored, state);
  assert.deepEqual(insightRows(restored), [{
    lesson: lessons.controls.title, number: 1, title: lessons.controls.steps[0].title, open: 1, hint: 1, locate: 0, skip: 1, pass: 0,
  }]);
  assert.equal(recordInsight(emptyInsights, 'controls', 0, 'skip', 'tool'), emptyInsights);
  const feedback = recordInsight(restored, 'controls', 0, 'skip', 'tool');
  const withFeedback = readInsights(JSON.stringify(feedback));
  assert.deepEqual(withFeedback, feedback);
  assert.equal(insightRows(withFeedback)[0].skip, 2);
  assert.deepEqual(insightRows(withFeedback)[0].skipReasons, { tool: 1 });
});

test('combines lesson reports without mixing up steps or dropping skip reasons', async () => {
  const { combineInsightReports, emptyInsights, insightRows, readInsightReport, recordInsight } = await import('../src/lightshow/lesson-insights');
  const initial = { ...emptyInsights, enabled: true };
  const a = recordInsight(recordInsight(initial, 'controls', 0, 'open'), 'controls', 0, 'skip', 'gesture');
  const b = recordInsight(recordInsight(initial, 'controls', 0, 'pass'), 'effects', 0, 'skip', 'instructions');
  const exportReport = (data: typeof initial) => JSON.stringify({ version: 1, steps: insightRows(data) });
  const combined = combineInsightReports([readInsightReport(exportReport(a)), readInsightReport(exportReport(b))]);
  const [controls, effects] = insightRows(combined);
  assert.deepEqual([controls.open, controls.skip, controls.pass, controls.skipReasons], [1, 1, 1, { gesture: 1 }]);
  assert.deepEqual(effects.skipReasons, { instructions: 1 });
  assert.deepEqual(readInsightReport(exportReport(combined)), combined);
  assert.throws(() => readInsightReport(JSON.stringify({ version: 1, steps: [{ ...controls, number: 999, title: undefined }] })));
  assert.throws(() => readInsightReport(JSON.stringify({ version: 1, steps: [controls, controls] })));
});

test('reports a pass after returning to a skipped step and preserves it when combined with an older report', async () => {
  const { combineInsightReports, emptyInsights, insightRows, readInsightReport, recordInsight } = await import('../src/lightshow/lesson-insights');
  const enabled = { ...emptyInsights, enabled: true };
  const first = recordInsight(enabled, 'controls', 0, 'skip', 'instructions', 4);
  const recovered = recordInsight(first, 'controls', 0, 'pass', undefined, 6, true);
  const legacy = recordInsight(enabled, 'controls', 0, 'pass', undefined, 9);
  const encode = (state: typeof enabled) => JSON.stringify({ version: 1, steps: insightRows(state) });
  const combined = combineInsightReports([readInsightReport(encode(recovered)), readInsightReport(encode(legacy))]);
  const [row] = insightRows(combined);
  assert.deepEqual([row.skip, row.pass, row.recovered, row.time], [1, 2, 1, { samples: 3, seconds: 19 }]);
  assert.deepEqual(readInsightReport(encode(combined)), combined);
  const invalidRecovery = readInsightReport(JSON.stringify({ version: 1, steps: [{ ...row, recovered: 3 }] }));
  assert.equal(insightRows(invalidRecovery)[0].recovered, undefined);
});

test('ordered effects reserve every drone’s turn and completion fade', () => {
  const high = newObject('drone', 'High', [0, 0, 8]);
  const mid = newObject('drone', 'Mid', [0, 0, 5]);
  const low = newObject('drone', 'Low', [0, 0, 2]);
  const project = makeProject([low, high, mid]);
  const ids = new Set(project.objects.map(o => o.id));
  const settings = { effect: 'reveal', order: '-z', colors: ['#ff0000', '#000000'], step: 5, fade: 2, chance: 1 } as const;
  const reveal = { ...settings, colors: [...settings.colors] };
  assert.equal(ledEndRequired(1, 3, reveal), 13);
  assert.throws(() => applyLedEffect(project, ids, 1, 12, reveal), /เฟรม 13/);
  const { result, cues } = createLedEffect(project, ids, 1, 13, reveal);
  assert.deepEqual(cues.map(cue => [cue.name, cue.start, cue.end]), [['High', 1, 3], ['Mid', 6, 8], ['Low', 11, 13]]);
  assert.equal(sampleColor(result.objects[1], 3), '#ff0000');
  assert.equal(sampleColor(result.objects[2], 8), '#ff0000');
  assert.equal(sampleColor(result.objects[0], 13), '#ff0000');
  const chase = { ...reveal, effect: 'chase' as const };
  const chasePreview = createLedEffect(project, ids, 1, 16, chase);
  assert.deepEqual(chasePreview.cues.map(cue => [cue.name, cue.start, cue.end]), [['High', 1, 6], ['Mid', 6, 11], ['Low', 11, 16]]);
  const last = chasePreview.result.objects[0];
  assert.equal(sampleColor(last, 11), '#ff0000');
  assert.equal(sampleColor(last, 16), '#000000');
});

test('the reveal lesson checks a viewed preview as well as lighting from the tip downward', () => {
  const project = trainingProject('effects');
  const selected = new Set(project.objects.map(drone => drone.id));
  const settings = { effect: 'reveal', order: '-z', colors: ['#ff3e94'], step: 2, fade: 3, chance: 1 } as const;
  const { result, cues } = createLedEffect(project, selected, 1, 22, { ...settings, colors: [...settings.colors] });
  assert.equal(seesHeartReveal(result, 1), false);
  assert.equal(seesHeartReveal(result, cues[0].end), true);
  assert.equal(seesHeartReveal(result, cues.at(-1)!.end), false);
  const context = { project: result, view: 'front' as const, oblique: false, frame: 1, checked: false, actions: ['previewLed'] as const };
  assert.equal(lessons.effects.steps[1].check(context), false);
  assert.equal(lessons.effects.steps[1].check({ ...context, actions: ['previewReveal'] }), true);
});
