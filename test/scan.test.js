// scanRoot on fixture trees: what gets detected, titled, ignored and counted.
// The `sig` strings are the contract with the index (a changed sig means a
// re-capture), so each format is pinned here: changing one by accident would
// re-capture every thumbnail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanRoot, makeIgnore } from '../server/scan.js';
import { idFor, groupIdFor } from '../server/ids.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-scan-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let n = 0;
// A fresh empty root per test; `put(rel, text)` writes a file under it.
function fixture() {
  const root = path.join(tmp, `r${n++}`);
  fs.mkdirSync(root, { recursive: true });
  const put = (rel, text = 'x') => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return file;
  };
  return { root, put };
}
const cfgWith = (over = {}) => ({ ignore: [], build: { outDirs: ['dist'] }, versions: { group: true }, ...over });
const scan = (root, over) => scanRoot(root, cfgWith(over));
const rels = (items) => items.map((i) => i.rel).sort();
const EPOCH = 1_700_000_000; // seconds; makes mtimes known
const stamp = (file) => fs.utimesSync(file, EPOCH, EPOCH);

test('ids: a path and a group each hash to 10 hex chars, and differently', () => {
  assert.match(idFor('/a/b'), /^[a-f0-9]{10}$/);
  assert.notEqual(idFor('/a/b'), idFor('/a/c'));
  assert.equal(groupIdFor('g1'), idFor('group:g1'));
});

test('ignore patterns: folder anywhere, basename glob, and a path glob', () => {
  const { root, put } = fixture();
  put('ok.html');
  put('a.tmp.html');
  put('drafts/in.html');
  put('nested/drafts/in.html');
  put('sub/skip.html');
  put('sub/keep.html');
  const items = scan(root, { ignore: ['*.tmp.html', 'drafts/', 'sub/skip.html'] });
  assert.deepEqual(rels(items), ['ok.html', 'sub/keep.html']);
});

test('makeIgnore: "name/" only matches folders', () => {
  const ignored = makeIgnore(['out/']);
  assert.equal(ignored('x/out', true), true);
  assert.equal(ignored('x/out', false), false);
  assert.equal(ignored('x/y.html', false), false);
});

test('titles and projects come from names; a leading date is dropped', () => {
  const { root, put } = fixture();
  put('2026-07-20_order-builder.html');
  put('Already Titled.html');
  put('MyThing.html');
  put('plain-name.html');
  put('my-project/foo.html');
  const byRel = Object.fromEntries(scan(root).map((i) => [i.rel, i]));
  assert.equal(byRel['2026-07-20_order-builder.html'].title, 'Order builder');
  assert.equal(byRel['Already Titled.html'].title, 'Already Titled');
  assert.equal(byRel['MyThing.html'].title, 'MyThing');
  assert.equal(byRel['plain-name.html'].title, 'Plain name');
  assert.equal(byRel['plain-name.html'].project, null);
  assert.equal(byRel['my-project/foo.html'].project, 'My project');
});

test('a shelf.json title and project win over the names', () => {
  const { root, put } = fixture();
  put('dir/p.html');
  put('dir/p.html.shelf.json', JSON.stringify({ title: 'Set title', project: 'Set project', tags: ['t'] }));
  const it = scan(root)[0];
  assert.deepEqual([it.title, it.project, it.tags, it.titled], ['Set title', 'Set project', ['t'], true]);
});

test('images, video and docx are detected; Word lock files are skipped', () => {
  const { root, put } = fixture();
  put('gallery/b.jpg');
  put('gallery/a.png');
  put('clip.mp4');
  put('Report.docx');
  put('~$Report.docx');
  const items = scan(root);
  assert.deepEqual(items.map((i) => i.kind).sort(), ['docx', 'images', 'video']);
  const images = items.find((i) => i.kind === 'images');
  assert.deepEqual(images.images, ['a.png', 'b.jpg']);
  assert.equal(images.files, 2);
  assert.equal(items.find((i) => i.kind === 'video').ext, 'MP4');
  assert.equal(items.find((i) => i.kind === 'docx').rel, 'Report.docx');
});

test('a folder with index.html is one prototype; without it each html file is its own', () => {
  const { root, put } = fixture();
  put('site/index.html');
  put('site/other.html');
  put('bag/a.html');
  put('bag/b.html');
  const items = scan(root);
  assert.deepEqual(rels(items), ['bag/a.html', 'bag/b.html', 'site']);
  assert.equal(items.find((i) => i.rel === 'site').single, undefined);
  assert.equal(items.find((i) => i.rel === 'bag/a.html').single, true);
});

test('a package.json with a build script is a built prototype; without one it is nothing', () => {
  const { root, put } = fixture();
  put('app/package.json', JSON.stringify({ scripts: { build: 'x' } }));
  put('lib/package.json', JSON.stringify({ scripts: { test: 'x' } }));
  const items = scan(root);
  assert.deepEqual(rels(items), ['app']);
  assert.deepEqual([items[0].build, items[0].entry], [true, 'index.html']);
});

test('fingerprint: shelf.json and build output only at the top, node_modules never', () => {
  const plain = fixture();
  plain.put('p/index.html');
  plain.put('p/shelf.json', '{}');
  plain.put('p/dist/x.js'); // not a build: counts
  plain.put('p/node_modules/m.js'); // never counts
  assert.equal(scan(plain.root)[0].files, 2, 'index.html + dist/x.js');

  const built = fixture();
  built.put('b/package.json', JSON.stringify({ scripts: { build: 'x' } }));
  built.put('b/shelf.json', '{}');
  built.put('b/dist/index.html'); // build output: skipped
  built.put('b/src/shelf.json', '{}'); // only the top-level shelf.json is skipped
  built.put('b/src/main.js');
  assert.equal(scan(built.root)[0].files, 3, 'package.json + src/shelf.json + src/main.js');
});

test('fingerprint stops reading folders once 5000 files are counted', () => {
  const { root, put } = fixture();
  put('big/index.html');
  fs.mkdirSync(path.join(root, 'big'), { recursive: true });
  for (let i = 0; i < 5100; i++) fs.writeFileSync(path.join(root, 'big', `f${i}.txt`), '');
  put('big/z/late.txt');
  assert.equal(scan(root)[0].files, 5101, 'the top folder is read whole, z/ is never reached');
});

test('sig formats are pinned (a change re-captures every thumbnail)', () => {
  const { root, put } = fixture();
  const stampAll = (...files) => files.forEach(stamp);
  // loose html
  const single = put('bag/x.html', 'hello');
  // folder prototype
  const folder = put('site/index.html', 'hello');
  // video, docx
  const video = put('v/clip.mp4', 'vid');
  const docx = put('d/Doc.docx', 'docx');
  // images
  const a = put('g/a.png', 'a');
  const b = put('g/b.png', 'bb');
  stampAll(single, folder, video, docx, a, b);
  const ms = EPOCH * 1000;
  const items = Object.fromEntries(scan(root).map((i) => [i.rel, i]));

  assert.equal(items['bag/x.html'].sig, `${ms}:5:x.html`);
  assert.equal(items.site.sig, `${ms}:1:5:index.html`);
  assert.equal(items['v/clip.mp4'].sig, `${ms}:3`);
  assert.equal(items['d/Doc.docx'].sig, `${ms}:4`);
  assert.equal(items.g.sig, `a.png|b.png:${ms}`);
});

test('sig formats: folder versions use the newest only, groups use every member', () => {
  const { root, put } = fixture();
  put('app/v1/index.html', 'one');
  put('app/v2/index.html', 'two!');
  stamp(path.join(root, 'app/v1/index.html'));
  stamp(path.join(root, 'app/v2/index.html'));
  const app = scan(root).find((i) => i.rel === 'app');
  assert.equal(app.sig, `${app.versions[0].tag}:${app.mtime}:${app.files}:${app.size}:2`);
  const before = app.sig;
  // an older version changing does not change the sig (capture shows the latest)
  fs.writeFileSync(path.join(root, 'app/v1/index.html'), 'changed a lot');
  stamp(path.join(root, 'app/v1/index.html'));
  assert.equal(scan(root).find((i) => i.rel === 'app').sig, before);

  const g = fixture();
  g.put('a.html', '1');
  g.put('b.html', '2');
  g.put('a.html.shelf.json', JSON.stringify({ group: 'grp', latest: true }));
  g.put('b.html.shelf.json', JSON.stringify({ group: 'grp' }));
  const merged = scan(g.root).find((i) => i.group === 'grp');
  assert.equal(merged.id, groupIdFor('grp'));
  assert.equal(merged.versions.length, 2);
  assert.match(merged.sig, /^group:[a-f0-9]{10}:[^|]+\|[a-f0-9]{10}:/);
});
