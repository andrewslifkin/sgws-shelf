import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shownProject, renameProject } from '../server/projects.js';

test('shownProject: the alias if there is one, else the name itself', () => {
  assert.equal(shownProject('Old', { Old: 'New' }), 'New');
  assert.equal(shownProject('Other', { Old: 'New' }), 'Other');
  assert.equal(shownProject(null, { Old: 'New' }), null);
  assert.equal(shownProject('toString', {}), 'toString', 'not fooled by Object.prototype');
});

test('renameProject: points the raw names behind the shown name at the new one', () => {
  assert.deepEqual(renameProject(['A', 'B'], {}, 'A', 'X'), { A: 'X' });
  assert.deepEqual(renameProject(['A', 'B'], { A: 'X' }, 'X', 'Y'), { A: 'Y' }, 'renames what the sidebar shows');
});

test('renameProject: merging into an existing name moves every raw name behind it', () => {
  // A and B were both renamed to X earlier; now X becomes Y.
  assert.deepEqual(renameProject(['A', 'B', 'C'], { A: 'X', B: 'X' }, 'X', 'Y'), { A: 'Y', B: 'Y' });
  // Renaming C to X folds it into the same shown name.
  assert.deepEqual(renameProject(['A', 'C'], { A: 'X' }, 'C', 'X'), { A: 'X', C: 'X' });
});

test('renameProject: renaming back to the original name drops the alias', () => {
  assert.deepEqual(renameProject(['A'], { A: 'X' }, 'X', 'A'), {});
});

test('renameProject: trims names, ignores empty raw names, leaves the input alone', () => {
  const aliases = { A: 'X' };
  assert.deepEqual(renameProject(['A', null, ''], aliases, ' X ', ' Y '), { A: 'Y' });
  assert.deepEqual(aliases, { A: 'X' });
});
