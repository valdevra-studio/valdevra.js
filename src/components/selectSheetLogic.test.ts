import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterSelectOptions,
  getSelectedOptionIndex,
  moveActiveOptionIndex,
  type SelectSheetOption,
} from './selectSheetLogic.ts';

const OPTIONS: SelectSheetOption[] = [
  { value: 'edge', label: 'Edge Worker', description: 'Cloudflare / Deno edge runtime' },
  { value: 'node', label: 'Node.js', description: 'Long-lived server process', disabled: true },
  { value: 'static', label: 'Static SPA', description: 'Prerendered CDN output', meta: 'dist/' },
];

test('filterSelectOptions matches label, value, description, and meta case-insensitively', () => {
  assert.equal(filterSelectOptions(OPTIONS, '').length, 3);
  assert.deepEqual(
    filterSelectOptions(OPTIONS, 'deno').map((o) => o.value),
    ['edge']
  );
  assert.deepEqual(
    filterSelectOptions(OPTIONS, 'DIST/').map((o) => o.value),
    ['static']
  );
  assert.deepEqual(
    filterSelectOptions(OPTIONS, 'node').map((o) => o.value),
    ['node']
  );
  assert.equal(filterSelectOptions(OPTIONS, 'nonexistent').length, 0);
});

test('moveActiveOptionIndex skips disabled options and wraps cleanly', () => {
  assert.equal(moveActiveOptionIndex(OPTIONS, 0, 'ArrowDown'), 2);
  assert.equal(moveActiveOptionIndex(OPTIONS, 2, 'ArrowDown'), 0);
  assert.equal(moveActiveOptionIndex(OPTIONS, 0, 'ArrowUp'), 2);
  assert.equal(moveActiveOptionIndex(OPTIONS, 2, 'ArrowUp'), 0);
  assert.equal(moveActiveOptionIndex(OPTIONS, 1, 'Home'), 0);
  assert.equal(moveActiveOptionIndex(OPTIONS, 0, 'End'), 2);
  assert.equal(moveActiveOptionIndex([], 0, 'ArrowDown'), -1);
  assert.equal(
    moveActiveOptionIndex([{ value: 'x', label: 'X', disabled: true }], 0, 'Home'),
    -1
  );
});

test('getSelectedOptionIndex selects matching enabled option or falls back to first enabled', () => {
  assert.equal(getSelectedOptionIndex(OPTIONS, 'static'), 2);
  assert.equal(getSelectedOptionIndex(OPTIONS, 'node'), 0);
  assert.equal(getSelectedOptionIndex(OPTIONS, 'missing'), 0);
  assert.equal(
    getSelectedOptionIndex([{ value: 'a', label: 'A', disabled: true }], 'a'),
    -1
  );
});
