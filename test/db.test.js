// The index: what syncRoot reports as changed, when a thumbnail is re-queued,
// and who owns an id when two watched folders overlap. db.js opens its file at
// import, so the data dir is set first; each test file runs in its own process.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-db-'));
process.env.SHELF_HOME = home;
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));
let db;
before(async () => {
  db = await import('../server/db.js');
});
const item = (id, sig = 's1', extra = {}) => ({ id, sig, kind: 'proto', title: id, ...extra });
const status = (id) => db.getItem(id).thumb.status;

test('a new item is changed and queued; the same sig is not', () => {
  assert.deepEqual(db.syncRoot('/r1', [item('aaaaaaaaaa')]), ['aaaaaaaaaa']);
  assert.equal(status('aaaaaaaaaa'), 'queued');
  db.setThumb('aaaaaaaaaa', 'done');
  assert.deepEqual(db.syncRoot('/r1', [item('aaaaaaaaaa', 's1', { title: 'Renamed' })]), []);
  assert.equal(status('aaaaaaaaaa'), 'done', 'a details-only change keeps the thumbnail');
  assert.equal(db.getItem('aaaaaaaaaa').title, 'Renamed', 'but the data is updated');
});

test('a changed sig re-queues the thumbnail and clears its error', () => {
  db.setThumb('aaaaaaaaaa', 'failed', 'boom');
  assert.deepEqual(db.syncRoot('/r1', [item('aaaaaaaaaa', 's2')]), ['aaaaaaaaaa']);
  assert.deepEqual([status('aaaaaaaaaa'), db.getItem('aaaaaaaaaa').thumb.error], ['queued', null]);
});

test('items that disappear from a root are removed', () => {
  db.syncRoot('/r2', [item('bbbbbbbbbb'), item('cccccccccc')]);
  db.syncRoot('/r2', [item('cccccccccc')]);
  assert.equal(db.getItem('bbbbbbbbbb'), null);
  assert.ok(db.getItem('cccccccccc'));
});

test('an id another root already owns is left alone', () => {
  db.syncRoot('/owner', [item('dddddddddd')]);
  db.setThumb('dddddddddd', 'done');
  assert.deepEqual(db.syncRoot('/other', [item('dddddddddd', 's9')]), [], 'not reported as changed');
  assert.equal(status('dddddddddd'), 'done', 'thumbnail untouched');
  assert.deepEqual(db.syncRoot('/owner', [item('dddddddddd')]), [], 'and the owner sees no change either');
  db.syncRoot('/other', []);
  assert.ok(db.getItem('dddddddddd'), 'the other root dropping it does not remove the owner’s item');
});

test('forgetRoot removes a root’s items and pendingIds lists unfinished captures', () => {
  db.syncRoot('/r3', [item('eeeeeeeeee'), item('ffffffffff')]);
  db.setThumb('ffffffffff', 'done');
  assert.ok(db.pendingIds().includes('eeeeeeeeee'));
  assert.ok(!db.pendingIds().includes('ffffffffff'));
  db.forgetRoot('/r3');
  assert.equal(db.getItem('eeeeeeeeee'), null);
});

test('stars follow the id, not the row', () => {
  db.syncRoot('/r4', [item('1111111111')]);
  db.setStar('1111111111', true);
  assert.equal(db.getItem('1111111111').starred, true);
  assert.equal(db.allItems().find((i) => i.id === '1111111111').starred, true);
  db.setStar('1111111111', false);
  assert.equal(db.getItem('1111111111').starred, false);
});
