import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPattern, findMatches, replaceMatches } from '../src/studio/code-search';

const plain = { caseSensitive: false, wholeWord: false, regex: false };
const text = 'drone.takeOff();\n  drone.wait(300);\n// Wait นาน wait_more\n';
const find = (query: string, options = plain) => findMatches(text, buildPattern(query, options).pattern!);

test('finds with line and column, honouring case and whole word', () => {
  assert.deepEqual(find('wait').map(m => [m.line, m.column]), [[1, 8], [2, 3], [2, 12]]);
  assert.equal(find('wait', { ...plain, caseSensitive: true }).length, 2);
  assert.equal(find('wait', { ...plain, wholeWord: true }).length, 2);
  assert.equal(find('น', { ...plain, wholeWord: true }).length, 0);
  assert.equal(find('(').length, 2);
});

test('replaces one or all; $ is literal unless regex mode is on', () => {
  const literal = buildPattern('wait', { ...plain, wholeWord: true }).pattern!;
  assert.match(replaceMatches(text, literal, '$1', plain), /drone\.\$1\(300\)/);
  const second = find('drone')[1].start;
  assert.equal(replaceMatches(text, buildPattern('drone', plain).pattern!, 'd', plain, second), text.replace('  drone', '  d'));
  const regex = { ...plain, regex: true };
  assert.match(replaceMatches(text, buildPattern('wait\\((\\d+)\\)', regex).pattern!, 'settle($1)', regex), /settle\(300\)/);
});

test('bad and empty patterns are harmless', () => {
  assert.equal(buildPattern('(', { ...plain, regex: true }).pattern, null);
  assert.ok(buildPattern('(', { ...plain, regex: true }).error);
  assert.equal(buildPattern('', plain).pattern, null);
  assert.equal(findMatches(text, buildPattern('^', { ...plain, regex: true }).pattern!).length, 0);
});
