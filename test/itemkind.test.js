// The item kind module, straight through its interface (no server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe } from '../server/itemkind.js';
import { scanRoot } from '../server/scan.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-kind-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const write = (rel, text) => {
  const file = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};

test('describe: thumbState by kind and capture status', () => {
  const st = (kind, status) => describe({ kind, ext: 'X', images: ['a.png'], size: 1, files: 1, thumb: { status } }).thumbState;
  for (const status of ['queued', 'capturing', 'failed', 'done']) {
    assert.equal(st('docx', status), 'none');
    assert.equal(st('images', status), 'ready', 'an image set shows its first image regardless of capture');
  }
  for (const kind of ['proto', 'video']) {
    assert.deepEqual(['queued', 'capturing', 'failed', 'done'].map((s) => st(kind, s)), ['queued', 'capturing', 'failed', 'ready']);
  }
});

test('describe: labels and badge by kind', () => {
  const proto = { kind: 'proto', build: false, size: 2048, files: 3 };
  assert.deepEqual(
    [describe(proto).kindLabel, describe(proto).badge, describe(proto).typeLine, describe(proto).sizeLine],
    ['HTML', 'HTML', 'HTML page', '2 KB · 3 files']
  );
  const built = describe({ ...proto, build: true });
  assert.deepEqual([built.badge, built.typeLine], ['BUILD', 'Built HTML project']);
  const docx = describe({ kind: 'docx', ext: 'DOCX', size: 10, files: 1 });
  assert.deepEqual([docx.kindLabel, docx.badge, docx.typeLine], ['Word file', 'DOCX', 'Word document · DOCX']);
  const images = describe({ kind: 'images', images: ['a.png', 'b.png'], size: 5, files: 2 });
  assert.deepEqual([images.badge, images.typeLine], ['PNG · 2', 'Image set · 2 PNG']);
  const video = describe({ kind: 'video', ext: 'MP4', size: 3 * 1024 ** 2, files: 1, meta: { duration: 75, width: 1280, height: 720 } });
  assert.deepEqual([video.badge, video.sizeLine], ['MP4 · 1:15', '1280×720 · 3.0 MB']);
});

test('describe: type is what the author set, else a default by kind; the key ignores case', () => {
  const t = (over) => {
    const d = describe({ kind: 'proto', size: 1, files: 1, ...over });
    return [d.typeKey, d.typeLabel];
  };
  assert.deepEqual(t({}), ['artifact', 'Artifact'], 'an unset html page is just an artifact');
  assert.deepEqual(t({ type: 'dashboard' }), ['dashboard', 'Dashboard']);
  assert.deepEqual(t({ type: 'Dashboard' }), ['dashboard', 'Dashboard'], 'one chip for any casing');
  assert.deepEqual(t({ type: ' exec deck ' }), ['exec deck', 'Exec deck']);
  assert.deepEqual(t({ kind: 'images', images: ['a.png'], type: null }), ['image set', 'Image set']);
  assert.deepEqual(t({ kind: 'video', ext: 'MP4' }), ['video', 'Video']);
  assert.deepEqual(t({ kind: 'docx', ext: 'DOCX' }), ['word file', 'Word file']);
  assert.deepEqual(t({ kind: 'video', ext: 'MP4', type: 'recording' }), ['recording', 'Recording'], 'any kind can be typed');
});

test('describe: nothing about an html page is guessed from its content', () => {
  const d = describe({ kind: 'proto', build: false, size: 1, files: 1 });
  assert.equal('canEdit' in d, false);
  assert.equal('filterType' in d, false);
  assert.equal('isDoc' in d, false);
});

test('scan: .docx is its own kind, and html is never classified by what it says', () => {
  const root = path.join(tmp, 'scan');
  write('scan/Report.docx', 'x');
  write('scan/prose.html', '<h1>Notes</h1><p>' + 'Some written text. '.repeat(40) + '</p>');
  write('scan/app.html', '<h1>App</h1>' + '<button>a</button>'.repeat(6));
  const items = scanRoot(root, { ignore: [], build: { outDirs: [] } });
  const byRel = (rel) => items.find((i) => i.rel === rel);
  assert.equal(byRel('Report.docx').kind, 'docx');
  for (const rel of ['prose.html', 'app.html']) {
    assert.equal(byRel(rel).kind, 'proto');
    assert.equal('isDoc' in byRel(rel), false);
  }
});
