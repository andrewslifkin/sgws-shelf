// Pin and unmerge on versions found by file name, through the sidecar rules (no server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanRoot } from '../server/scan.js';
import { changeVersions, mergeItems } from '../server/sidecar.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-versionops-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const cfg = { ignore: [], build: { outDirs: ['dist'] } };

let n = 0;
function fixture(...files) {
  const root = path.join(tmp, `r${n++}`);
  fs.mkdirSync(root, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(root, f), f);
  return root;
}
const sc = (root, f) => JSON.parse(fs.readFileSync(path.join(root, f + '.shelf.json'), 'utf8'));

test('pinning a version of a group found by name saves the group, and the id stays', () => {
  const root = fixture('deck.html', 'deck-2.html');
  const [before] = scanRoot(root, cfg);
  changeVersions(before, 'pin', 'deck');
  const [after] = scanRoot(root, cfg);
  assert.equal(after.id, before.id);
  assert.deepEqual(after.versions.map((v) => v.tag), ['deck', 'deck-2'], 'the pinned file is first');
  assert.equal(sc(root, 'deck.html').group, 'auto:/deck');
});

test('unmerging a group found by name keeps it apart on the next scan', () => {
  const root = fixture('deck.html', 'deck-2.html');
  changeVersions(scanRoot(root, cfg)[0], 'unmerge');
  const items = scanRoot(root, cfg);
  assert.equal(items.length, 2);
  assert.equal(sc(root, 'deck.html').ungrouped, true);
});

test('merging again clears ungrouped and groups them', () => {
  const root = fixture('deck.html', 'deck-2.html');
  changeVersions(scanRoot(root, cfg)[0], 'unmerge');
  mergeItems(scanRoot(root, cfg));
  const items = scanRoot(root, cfg);
  assert.equal(items.length, 1);
  assert.equal('ungrouped' in sc(root, 'deck.html'), false);
});
