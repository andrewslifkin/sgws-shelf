// The item kind module, straight through its interface (no server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDocument, canEdit, describe } from '../server/itemkind.js';
import { scanRoot } from '../server/scan.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-kind-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const write = (rel, text) => {
  const file = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};

const PROSE = '<h1>Notes</h1><p>' + 'Some written text. '.repeat(40) + '</p>';
const APP = '<h1>App</h1>' + '<button>a</button>'.repeat(6);

test('isDocument: a type set in Shelf wins over everything', () => {
  const app = write('type/app.html', APP);
  assert.equal(isDocument('document', app), true);
  assert.equal(isDocument('prototype', write('type/prose.html', PROSE)), false);
});

test('isDocument: .meta.json contentType beats the guess', () => {
  const prose = write('meta/prose.html', PROSE);
  write('meta/prose.html.meta.json', JSON.stringify({ contentType: 'prototype' }));
  assert.equal(isDocument(undefined, prose), false);
  const app = write('meta/app.html', APP);
  write('meta/app.html.meta.json', JSON.stringify({ contentType: 'document' }));
  assert.equal(isDocument(undefined, app), true);
});

test('isDocument: the guess reads text-heavy pages as documents, control- or script-heavy ones as prototypes', () => {
  assert.equal(isDocument(undefined, write('guess/prose.html', PROSE)), true);
  assert.equal(isDocument(undefined, write('guess/app.html', APP)), false);
  assert.equal(isDocument(undefined, write('guess/script.html', '<p>hi</p><script src="app.js"></script>')), false);
  assert.equal(isDocument(undefined, path.join(tmp, 'guess/missing.html')), false);
});

test('canEdit: only an html document that is not built', () => {
  const doc = { kind: 'proto', isDoc: true, build: false, versions: [] };
  assert.equal(canEdit(doc), true);
  assert.equal(canEdit({ ...doc, isDoc: false }), false);
  assert.equal(canEdit({ ...doc, build: true }), false);
  assert.equal(canEdit({ ...doc, group: 'g', versions: [{ tag: 'a' }, { tag: 'b' }] }), true);
  assert.equal(canEdit({ ...doc, versions: [{ tag: 'v1' }, { tag: 'v2' }] }), true, 'folder versions are addressable by tag');
  assert.equal(canEdit({ kind: 'docx', isDoc: true }), false);
});

test('describe: thumbState by kind and capture status', () => {
  const st = (kind, status) => describe({ kind, isDoc: kind === 'docx', ext: 'X', images: ['a.png'], size: 1, files: 1, thumb: { status } }).thumbState;
  for (const status of ['queued', 'capturing', 'failed', 'done']) {
    assert.equal(st('docx', status), 'none');
    assert.equal(st('images', status), 'ready', 'an image set shows its first image regardless of capture');
  }
  for (const kind of ['proto', 'video']) {
    assert.deepEqual(['queued', 'capturing', 'failed', 'done'].map((s) => st(kind, s)), ['queued', 'capturing', 'failed', 'ready']);
  }
});

test('describe: filter type, labels and badge by kind', () => {
  const proto = { kind: 'proto', isDoc: false, build: false, size: 2048, files: 3 };
  assert.deepEqual(
    [describe(proto).filterType, describe(proto).kindLabel, describe(proto).badge, describe(proto).typeLine, describe(proto).sizeLine],
    ['proto', 'Prototype', 'HTML', 'HTML prototype', '2 KB · 3 files']
  );
  assert.equal(describe({ ...proto, build: true }).badge, 'BUILD');
  const htmlDoc = describe({ ...proto, isDoc: true });
  assert.deepEqual([htmlDoc.filterType, htmlDoc.kindLabel], ['doc', 'Document']);
  const docx = describe({ kind: 'docx', isDoc: true, ext: 'DOCX', size: 10, files: 1 });
  assert.deepEqual([docx.filterType, docx.kindLabel, docx.badge, docx.typeLine], ['doc', 'Document', 'DOCX', 'Word document · DOCX']);
  const images = describe({ kind: 'images', isDoc: false, images: ['a.png', 'b.png'], size: 5, files: 2 });
  assert.deepEqual([images.filterType, images.badge, images.typeLine], ['images', 'PNG · 2', 'Image set · 2 PNG']);
  const video = describe({ kind: 'video', isDoc: false, ext: 'MP4', size: 3 * 1024 ** 2, files: 1, meta: { duration: 75, width: 1280, height: 720 } });
  assert.deepEqual([video.filterType, video.badge, video.sizeLine], ['video', 'MP4 · 1:15', '1280×720 · 3.0 MB']);
});

test('scan: .docx is kind docx and a document; a document in a v1/v2 folder is classified and editable', () => {
  const root = path.join(tmp, 'scan');
  write('scan/Report.docx', 'x');
  write('scan/memo/v1/index.html', PROSE);
  write('scan/memo/v2/index.html', PROSE);
  write('scan/tool/v1/index.html', APP);
  write('scan/tool/v2/index.html', APP);
  const cfg = { ignore: [], build: { outDirs: [] }, versions: { group: true } };
  const items = scanRoot(root, cfg);
  const byRel = (rel) => items.find((i) => i.rel === rel);

  const docx = byRel('Report.docx');
  assert.equal(docx.kind, 'docx');
  assert.equal(docx.isDoc, true);

  const memo = byRel('memo');
  assert.equal(memo.versions.length, 2);
  assert.equal(memo.isDoc, true);
  assert.equal(describe(memo).filterType, 'doc');
  assert.equal(describe(memo).canEdit, true);

  const tool = byRel('tool');
  assert.equal(tool.isDoc, false);
  assert.equal(describe(tool).filterType, 'proto');
});
