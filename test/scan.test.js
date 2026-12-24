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
const cfgWith = (over = {}) => ({ ignore: [], build: { outDirs: ['dist'] }, ...over });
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

test('sig formats: a group uses every member', () => {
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

test('sibling v1/v2 folders are separate artifacts, titled with their parent', () => {
  const { root, put } = fixture();
  put('app/v1/index.html', 'one');
  put('app/v2/index.html', 'two');
  const items = scan(root);
  assert.deepEqual(rels(items), ['app/v1', 'app/v2']);
  assert.ok(items.every((i) => i.versions.length === 0));
  assert.deepEqual(items.map((i) => i.title).sort(), ['App v1', 'App v2']);
});

// ---------- versions found by file name ----------
const grouped = (items) => items.filter((i) => i.group);
const tagsOf = (i) => i.versions.map((v) => v.tag);

test('name.html with name-2.html and name-v3.html is one artifact; the highest number is the latest', () => {
  const { root, put } = fixture();
  put('deck.html', 'a');
  put('deck-2.html', 'b');
  put('deck-v3.html', 'c');
  const items = scan(root);
  assert.equal(items.length, 1);
  const [deck] = items;
  assert.deepEqual(tagsOf(deck), ['deck-v3', 'deck-2', 'deck']);
  assert.equal(deck.title, 'Deck', 'titled by the name they share, not by the latest file');
  assert.equal(deck.id, groupIdFor('auto:/deck'));
});

test('name-v1.html and name-v2.html group with no plain name.html', () => {
  const { root, put } = fixture();
  put('plan-v1.html', 'a');
  put('plan-v2.html', 'b');
  const items = scan(root);
  assert.equal(items.length, 1);
  assert.deepEqual(tagsOf(items[0]), ['plan-v2', 'plan-v1']);
});

test('names that only look like versions stay on their own', () => {
  const { root, put } = fixture();
  put('solo-v2.html', 'a'); // a lone version
  put('q3-2.html', 'b'); // a bare number needs q3.html
  put('report.html', 'c');
  put('report-2025.html', 'd'); // a year, not a version
  put('x/deck.html', 'e'); // another folder
  put('y/deck-2.html', 'f');
  assert.equal(grouped(scan(root)).length, 0);
  assert.equal(scan(root).length, 6);
});

test('a group by name keeps its id when a new version appears, so its star survives', () => {
  const { root, put } = fixture();
  put('deck.html', 'a');
  put('deck-2.html', 'b');
  const before = scan(root)[0].id;
  put('deck-3.html', 'c');
  const after = scan(root);
  assert.equal(after.length, 1);
  assert.equal(after[0].id, before);
  assert.deepEqual(tagsOf(after[0]), ['deck-3', 'deck-2', 'deck']);
});

test('ungrouped, and a pinned or saved group, are respected', () => {
  const { root, put } = fixture();
  put('deck.html', 'a');
  put('deck-2.html', 'b');
  put('deck-3.html', 'c');
  put('deck-3.html.shelf.json', JSON.stringify({ ungrouped: true }));
  const items = scan(root);
  assert.equal(items.length, 2, 'the opted-out file is its own artifact');
  assert.deepEqual(tagsOf(items.find((i) => i.group)), ['deck-2', 'deck']);

  const p = fixture();
  p.put('plan.html', 'a');
  p.put('plan-2.html', 'b');
  p.put('plan.html.shelf.json', JSON.stringify({ group: 'auto:/plan', latest: true }));
  p.put('plan-2.html.shelf.json', JSON.stringify({ group: 'auto:/plan' }));
  p.put('plan-3.html', 'c');
  const [plan] = scan(p.root);
  assert.deepEqual(tagsOf(plan), ['plan', 'plan-3', 'plan-2'], 'the pinned file stays the latest; a new version joins behind it');

  const other = fixture();
  other.put('doc.html', 'a');
  other.put('doc-2.html', 'b');
  other.put('doc-2.html.shelf.json', JSON.stringify({ group: 'mine' }));
  assert.equal(scan(other.root).length, 2, 'a file saved in another group is not pulled in');
});
