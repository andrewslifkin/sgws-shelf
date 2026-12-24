// The sidecar format, straight through its interface (no server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseSidecar, writeSidecar, SidecarError } from '../server/sidecar.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-sidecar-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('parseSidecar: a type is any non-empty string, trimmed; anything else is none', () => {
  assert.equal(parseSidecar({ type: 'dashboard' }).type, 'dashboard');
  assert.equal(parseSidecar({ type: '  Exec deck ' }).type, 'Exec deck');
  assert.equal(parseSidecar({ type: 'document' }).type, 'document', 'values from older versions still read');
  for (const type of [undefined, '', '   ', 7, ['x'], null]) assert.equal(parseSidecar({ type }).type, null);
});

test('writeSidecar: sets, replaces and clears a type, on any kind', () => {
  const html = path.join(tmp, 'a.html');
  fs.writeFileSync(html, '<p>a</p>');
  const item = { kind: 'proto', path: html, single: true };
  writeSidecar(item, { type: 'report' });
  assert.equal(read(html + '.shelf.json').type, 'report');
  writeSidecar(item, { type: ' Deck ' });
  assert.equal(read(html + '.shelf.json').type, 'Deck');
  writeSidecar(item, { type: '' });
  assert.equal('type' in read(html + '.shelf.json'), false);

  const video = path.join(tmp, 'clip.mp4');
  fs.writeFileSync(video, 'x');
  writeSidecar({ kind: 'video', path: video }, { type: 'walkthrough' });
  assert.equal(read(video + '.shelf.json').type, 'walkthrough');
});

test('writeSidecar: a type longer than 40 characters is refused and nothing is written', () => {
  const html = path.join(tmp, 'long.html');
  fs.writeFileSync(html, '<p>x</p>');
  assert.throws(() => writeSidecar({ kind: 'proto', path: html, single: true }, { type: 'x'.repeat(41) }), SidecarError);
  assert.equal(fs.existsSync(html + '.shelf.json'), false);
});
