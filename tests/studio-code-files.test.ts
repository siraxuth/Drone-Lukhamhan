import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileSuggestions, headerSuggestions, moveFile, orderedFiles, renameCodeFile, resolveCodeName } from '../src/studio/code-files';
import { projectDestination, studioProjectExtensions } from '../src/studio/project-format';
import { createStudioProject, decodeStudioProject, encodeStudioProject, parseStudioProject } from '../src/studio/project-file';
import { defaultConfig, setupDefaults } from '../src/studio/catalog';
import { defaultServoTuneSettings } from '../src/studio/servo-settings';
import tauri from '../src-tauri/tauri.conf.json';

const board = { 'Lift.cpp': '#include "Lift.hpp"', 'Lift.hpp': '#pragma once' };

test('tab order survives save/open without changing sketch or compilation order', async () => {
  const order = orderedFiles(board, ['Lift.hpp', 'old.ino', 'Lift.hpp']);
  assert.deepEqual(order, ['Lift.hpp', 'Main.ino', 'Lift.cpp']);
  assert.deepEqual(moveFile(order, 'Main.ino', 'Lift.cpp', true), ['Lift.hpp', 'Lift.cpp', 'Main.ino']);
  assert.deepEqual(moveFile(order, 'Lift.cpp', 'Lift.hpp', false), ['Lift.cpp', 'Lift.hpp', 'Main.ino']);
  const project = createStudioProject({ name: 'Test', workspace: {
    source: 'void setup() {}', mode: 'cpp', config: defaultConfig, model: setupDefaults,
    blockDraft: [], servoTune: defaultServoTuneSettings, firmwareSource: board, fileOrder: order,
  } });
  const decoded = await decodeStudioProject(await encodeStudioProject(project));
  assert.deepEqual(decoded.project?.workspace.fileOrder, order);
  assert.deepEqual(decoded.project?.workspace.firmwareSource, board);
  delete project.workspace.fileOrder;
  assert.deepEqual(parseStudioProject(JSON.stringify(project)).workspace.fileOrder, ['Main.ino', ...Object.keys(board)]);
});

test('rename updates only matching include directives in the sketch and sibling files', () => {
  const main = ['#include <Lift.hpp>', '# include "./Lift.hpp"', '// #include "Lift.hpp"', '/*', '#include "Lift.hpp"', '*/', '#include "other/Lift.hpp"'].join('\n');
  const files = { 'Main.ino': main, ...board };
  const next = renameCodeFile(files, 'Lift.hpp', 'Arm.hpp');
  assert.equal(next['Lift.cpp'], '#include "Arm.hpp"');
  assert.equal(next['Main.ino'], main.replace('<Lift.hpp>', '<Arm.hpp>').replace('./Lift.hpp', './Arm.hpp'));
  assert.equal(next['Arm.hpp'], '#pragma once');
  assert.ok(!('Lift.hpp' in next));
  assert.equal(files['Lift.cpp'], board['Lift.cpp']);
  assert.throws(() => renameCodeFile(files, 'Main.ino', 'New.ino'));
  assert.throws(() => renameCodeFile(files, 'Lift.hpp', 'lift.cpp'));
});

test('new and renamed files suggest valid names, headers and safe defaults', () => {
  const names = ['Lift.cpp', 'Main.ino', 'Read.h', 'Sensor.hpp'];
  assert.equal(resolveCodeName('Arm', names, 'Read.h'), 'Arm.h');
  assert.equal(resolveCodeName('Arm', names), 'Arm.ino');
  for (const bad of ['MAIN.ino', '../A.cpp', 'CON.ino', 'Studio.ino', 'Lift.CPP', 'x.exe'])
    assert.equal(resolveCodeName(bad, names), null);
  assert.ok(fileSuggestions('', names).includes('Lift.hpp'));
  assert.deepEqual(fileSuggestions('Lift.c', names), ['Lift2.cpp']);
  assert.deepEqual(headerSuggestions('#include "Se', 'nsor.hpp"', names, 'Main.ino'),
    { prefix: 'Se', tail: 'nsor.hpp', closing: '', names: ['Sensor.hpp'] });
  assert.equal(headerSuggestions('// #include "', '', names, 'Main.ino'), null);
});

test('the file pickers and desktop shell agree on both project extensions', () => {
  assert.equal(projectDestination('Flight'), 'Flight.drnx');
  assert.equal(projectDestination('Flight.DRONEPROJ'), 'Flight.DRONEPROJ');
  assert.equal(projectDestination('Flight.DRNX'), 'Flight.DRNX');
  assert.deepEqual(tauri.bundle.fileAssociations[0].ext, studioProjectExtensions.map(ext => ext.slice(1)));
  assert.equal(tauri.bundle.windows.nsis.installerIcon, 'icons/icon.ico');
});
