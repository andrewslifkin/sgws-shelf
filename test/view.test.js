// The library view: pure functions from ui/src/view.js, no DOM or React.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRecent, searchItems, filterLibrary, libraryCounts, nestLocations, libraryHeading, idsInProject, toggleSelection, pruneSelection } from '../ui/src/view.js';

const NOW = 1_800_000_000_000;
const DAY = 86400000;
let n = 0;
const item = (over = {}) => ({
  id: `i${n++}`,
  title: 'Untitled',
  project: null,
  author: null,
  rel: 'untitled.html',
  tags: [],
  starred: false,
  mtime: NOW - DAY,
  kind: 'proto',
  typeKey: 'artifact',
  typeLabel: 'Artifact',
  locationDir: '/root',
  location: ['root'],
  ...over,
});
const titles = (r) => r.visible.map((i) => i.title);
const filters = (over = {}) => ({ scope: 'all', project: null, tag: null, location: null, type: 'all', q: '', sort: 'modified', ...over });

const lib = [
  item({ title: 'Checkout', project: 'Shop', author: 'Ann', rel: 'shop/checkout.html', tags: ['flow', 'mobile'], mtime: NOW - 2 * DAY, starred: true, locationDir: '/root/shop', location: ['root', 'shop'] }),
  item({ title: 'Brief', project: 'Shop', rel: 'shop/brief.html', typeKey: 'report', typeLabel: 'Report', mtime: NOW - 10 * DAY, tags: ['flow'], locationDir: '/root/shop', location: ['root', 'shop'] }),
  item({ title: 'Clip', project: 'Promo', rel: 'promo/clip.mp4', kind: 'video', typeKey: 'video', typeLabel: 'Video', mtime: NOW - 1 * DAY, locationDir: '/root/promo', location: ['root', 'promo'] }),
  item({ title: 'Loose', rel: 'loose.html', mtime: NOW - 5 * DAY }),
];

test('isRecent: within 7 days, the boundary is out', () => {
  assert.equal(isRecent({ mtime: NOW - 7 * DAY + 1 }, NOW), true);
  assert.equal(isRecent({ mtime: NOW - 7 * DAY }, NOW), false);
});

test('searchItems: title, project, author, path and tags; blank returns a copy', () => {
  const find = (q) => searchItems(lib, q).map((i) => i.title);
  assert.deepEqual(find('check'), ['Checkout']);
  assert.deepEqual(find('promo'), ['Clip'], 'project and path both say promo');
  assert.deepEqual(find('ANN'), ['Checkout']);
  assert.deepEqual(find('mobile'), ['Checkout']);
  assert.deepEqual(find('shop/'), ['Checkout', 'Brief'], 'a folder name finds what is inside it');
  assert.deepEqual(find('nothing like this'), []);
  const all = searchItems(lib, '  ');
  assert.equal(all.length, lib.length);
  assert.notEqual(all, lib, 'a copy, so callers can sort it');
});

test('filterLibrary: each filter alone', () => {
  const run = (over) => titles(filterLibrary(lib, filters(over), NOW));
  assert.deepEqual(run({}), ['Clip', 'Checkout', 'Loose', 'Brief']);
  assert.deepEqual(run({ scope: 'starred' }), ['Checkout']);
  assert.deepEqual(run({ scope: 'recent' }), ['Clip', 'Checkout', 'Loose']);
  assert.deepEqual(run({ project: 'Shop' }), ['Checkout', 'Brief']);
  assert.deepEqual(run({ tag: 'flow' }), ['Checkout', 'Brief']);
  assert.deepEqual(run({ location: '/root/promo' }), ['Clip']);
  assert.deepEqual(run({ type: 'report' }), ['Brief']);
  assert.deepEqual(run({ q: 'shop' }), ['Checkout', 'Brief']);
});

test('filterLibrary: filters combine', () => {
  const r = filterLibrary(lib, filters({ project: 'Shop', scope: 'recent', tag: 'flow' }), NOW);
  assert.deepEqual(titles(r), ['Checkout']);
});

test('filterLibrary: sort orders', () => {
  const run = (sort) => titles(filterLibrary(lib, filters({ sort }), NOW));
  assert.deepEqual(run('modified'), ['Clip', 'Checkout', 'Loose', 'Brief']);
  assert.deepEqual(run('name'), ['Brief', 'Checkout', 'Clip', 'Loose']);
  assert.deepEqual(run('project'), ['Clip', 'Checkout', 'Brief', 'Loose'], 'by project name, newest first within one, no project last');
  assert.deepEqual(run('nonsense'), run('modified'), 'an unknown sort falls back to modified');
});

test('filterLibrary: does not modify what it is given', () => {
  const copy = lib.map((i) => i.id);
  filterLibrary(lib, filters({ sort: 'name' }), NOW);
  assert.deepEqual(lib.map((i) => i.id), copy);
});

test('chips: one per type in use, counts follow every filter except the type chip', () => {
  const chips = (over) => Object.fromEntries(filterLibrary(lib, filters(over), NOW).chips.map((c) => [c.key, c.count]));
  assert.deepEqual(chips({}), { all: 4, artifact: 2, report: 1, video: 1 });
  assert.deepEqual(chips({ project: 'Shop' }), { all: 2, artifact: 1, report: 1, video: 0 }, 'a type with none left stays as a chip');
  assert.deepEqual(chips({ type: 'report' }), { all: 4, artifact: 2, report: 1, video: 1 }, 'picking a chip does not zero the others');
  assert.deepEqual(filterLibrary(lib, filters(), NOW).chips.map((c) => c.label), ['All', 'Artifact', 'Report', 'Video'], 'most used first, then by name');
  assert.deepEqual(titles(filterLibrary(lib, filters({ type: 'doc' }), NOW)), ['Clip', 'Checkout', 'Loose', 'Brief'], 'a chip whose type is gone shows everything');
  const mixed = [item({ title: 'A', typeKey: 'dashboard', typeLabel: 'Dashboard' }), item({ title: 'B', typeKey: 'dashboard', typeLabel: 'dashboard' })];
  assert.equal(filterLibrary(mixed, filters(), NOW).chips.length, 2, 'all + one dashboard chip');
});

test('libraryCounts: totals, projects, tags and nested locations', () => {
  const c = libraryCounts(lib, NOW);
  assert.deepEqual([c.total, c.recent, c.starred], [4, 3, 1]);
  assert.deepEqual(c.projects, [['Promo', 1], ['Shop', 2]]);
  assert.deepEqual(c.types.map((t) => [t.key, t.n]), [['artifact', 2], ['report', 1], ['video', 1]]);
  assert.deepEqual(c.tags, [['flow', 2], ['mobile', 1]], 'most used first, then by name');
  assert.deepEqual(c.locations.map((l) => [l.dir, l.n, l.level, l.label]), [
    ['/root', 1, 0, 'root'],
    ['/root/promo', 1, 1, 'promo'],
    ['/root/shop', 2, 1, 'shop'],
  ]);
});

test('nestLocations: children sit under their nearest listed parent, labelled relative to it', () => {
  const out = nestLocations([
    { dir: '/a/b/c', segments: ['a', 'b', 'c'] },
    { dir: '/a', segments: ['a'] },
    { dir: '/x/y', segments: ['x', 'y'] },
    { dir: '/a/b', segments: ['a', 'b'] },
  ]);
  assert.deepEqual(out.map((l) => [l.dir, l.level, l.label]), [
    ['/a', 0, 'a'],
    ['/a/b', 1, 'b'],
    ['/a/b/c', 2, 'c'],
    ['/x/y', 0, 'x / y'],
  ]);
  assert.equal(nestLocations([{ dir: '/ab', segments: ['ab'] }, { dir: '/a', segments: ['a'] }]).every((l) => l.level === 0), true, '/ab is not inside /a');
});

test('the grid and ⌘K find the same items for the same text', () => {
  for (const q of ['shop', 'flow', 'clip', 'zzz']) {
    const grid = titles(filterLibrary(lib, filters({ q }), NOW)).sort();
    const palette = searchItems(lib, q).map((i) => i.title).sort();
    assert.deepEqual(palette, grid, q);
  }
});

const ids = ['a', 'b', 'c', 'd', 'e'];
const sel = (...x) => new Set(x);

test('toggleSelection flips one id and never mutates its input', () => {
  const before = sel('a');
  assert.deepEqual([...toggleSelection(before, ids, null, 'b')], ['a', 'b']);
  assert.deepEqual([...toggleSelection(before, ids, null, 'a')], []);
  assert.deepEqual([...before], ['a']);
});

test('a range click sets the span to the clicked id’s new state, in either direction', () => {
  assert.deepEqual([...toggleSelection(sel(), ids, 'b', 'd', true)].sort(), ['b', 'c', 'd'], 'selecting forward');
  assert.deepEqual([...toggleSelection(sel(), ids, 'd', 'b', true)].sort(), ['b', 'c', 'd'], 'selecting backward');
  assert.deepEqual([...toggleSelection(sel('a', 'b', 'c', 'd'), ids, 'b', 'd', true)], ['a'], 'deselecting a span when the target was on');
  assert.deepEqual([...toggleSelection(sel('a'), ids, 'a', 'a', true)], [], 'a range from an id to itself is one flip');
});

test('a range with no usable anchor is a single flip', () => {
  assert.deepEqual([...toggleSelection(sel(), ids, null, 'c', true)], ['c']);
  assert.deepEqual([...toggleSelection(sel(), ids, 'gone', 'c', true)], ['c']);
  assert.deepEqual([...toggleSelection(sel(), ids, 'a', 'gone', true)], ['gone']);
});

test('pruneSelection drops hidden ids and keeps the same Set when nothing changed', () => {
  const s = sel('a', 'b');
  assert.equal(pruneSelection(s, ids), s);
  assert.deepEqual([...pruneSelection(s, ['b', 'c'])], ['b']);
  assert.deepEqual([...pruneSelection(s, [])], []);
});

test('libraryHeading names the filter, else the scope', () => {
  const items = [item({ locationDir: '/r/x', location: ['r', 'x'] })];
  assert.equal(libraryHeading(items, {}), 'All artifacts');
  assert.equal(libraryHeading(items, { scope: 'recent' }), 'Recent');
  assert.equal(libraryHeading(items, { scope: 'starred' }), 'Starred');
  assert.equal(libraryHeading(items, { project: 'Atlas', tag: 'ux', location: '/r/x' }), 'Atlas · #ux · r / x');
  assert.equal(libraryHeading(items, { scope: 'recent', tag: 'ux' }), '#ux');
  assert.equal(libraryHeading(items, { location: '/missing' }), 'All artifacts');
});

test('idsInProject: every artifact in that project, none from another', () => {
  const ids = (name) => idsInProject(lib, name).map((id) => lib.find((i) => i.id === id).title);
  assert.deepEqual(ids('Shop'), ['Checkout', 'Brief']);
  assert.deepEqual(ids('Promo'), ['Clip']);
  assert.deepEqual(ids('Nope'), []);
});
