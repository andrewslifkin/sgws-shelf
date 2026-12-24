// The version resolver, straight through its interface (no server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { safeTag, protoOrigin, parseProtoHost, claimTag, latestOf, versionOf, versionByHost, servedDir, VersionError } from '../server/versions.js';
import { scanRoot } from '../server/scan.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-versions-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const write = (rel, text) => {
  const file = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const cfg = { ignore: [], build: { outDirs: ['dist'] } };

test('safeTag is the host form of a tag, never empty', () => {
  assert.equal(safeTag('V1.0 Final'), 'v1-0-final');
  assert.equal(safeTag('…'), 'version');
});

test('claimTag suffixes a tag whose safe form is already taken', () => {
  const taken = new Set();
  assert.equal(claimTag('v1.0', taken), 'v1.0');
  assert.equal(claimTag('v1-0', taken), 'v1-0-2');
  assert.equal(claimTag('v1-0', taken), 'v1-0-3');
  assert.equal(claimTag('other', taken), 'other');
});

test('versionOf: no tag is the latest, an unknown tag throws, an item with none gives null', () => {
  const item = { versions: [{ tag: 'b' }, { tag: 'a' }] };
  assert.equal(versionOf(item), item.versions[0]);
  assert.equal(versionOf(item, ''), item.versions[0]);
  assert.equal(versionOf(item, 'a'), item.versions[1]);
  assert.throws(() => versionOf(item, 'z'), (e) => e instanceof VersionError && e.status === 404);
  assert.equal(versionOf({ versions: [] }), null);
  assert.equal(latestOf({}), null);
});

test('versionByHost matches the safe form and returns null when nothing does', () => {
  const item = { versions: [{ tag: 'V1.0' }, { tag: 'v2' }] };
  assert.equal(versionByHost(item, 'v1-0'), item.versions[0]);
  assert.equal(versionByHost(item, 'v3'), null);
});

// Two files made into one group by their sidecars; `latest` marks the pinned one.
const group = (dir, files) => {
  files.forEach(([name, text], n) => {
    write(`${dir}/${name}`, text);
    write(`${dir}/${name}.shelf.json`, JSON.stringify({ group: dir, ...(n === 0 ? { latest: true } : {}) }));
  });
};

test('merged versions: latest by default, a tag picks that file, colliding tags are made unique', () => {
  group('app', [
    ['one.html', '<p>one</p>'],
    ['two.html', '<p>two</p>'],
  ]);
  const item = scanRoot(path.join(tmp, 'app'), cfg).find((i) => i.group === 'app');
  assert.equal(item.versions.length, 2);
  assert.equal(new Set(item.versions.map((v) => safeTag(v.tag))).size, 2, 'tags are unique in host form');
  assert.equal(servedDir(item, cfg).entry, 'one.html');
  const older = item.versions[1];
  assert.equal(servedDir(item, cfg, older.tag).entry, 'two.html');
  assert.throws(() => servedDir(item, cfg, 'nope'), VersionError);
});

test('a built version is served from its output folder, or reports none yet', () => {
  write('built/v1/package.json', JSON.stringify({ scripts: { build: 'x' } }));
  write('built/v1/shelf.json', JSON.stringify({ group: 'built', latest: true }));
  write('built/plain.html', '<p>plain</p>');
  write('built/plain.html.shelf.json', JSON.stringify({ group: 'built' }));
  const item = scanRoot(path.join(tmp, 'built'), cfg).find((i) => i.group === 'built');
  const v1 = item.versions.find((v) => v.build);
  assert.equal(servedDir(item, cfg, v1.tag).dir, null, 'no dist yet');
  write('built/v1/dist/index.html', '<p>built</p>');
  assert.equal(servedDir(item, cfg, v1.tag).dir, path.join(tmp, 'built', 'v1', 'dist'));
});

test('protoOrigin and parseProtoHost are inverses', () => {
  const id = 'a1b2c3d4e5';
  assert.equal(protoOrigin(id, null, 4100), 'http://a1b2c3d4e5.localhost:4100/');
  assert.deepEqual(parseProtoHost('a1b2c3d4e5.localhost:4100'), { id, tag: null });
  for (const tag of ['v1', 'V1.0 Final', 'Release Candidate #2', '…', 'x'.repeat(200)]) {
    const host = new URL(protoOrigin(id, tag, 4100)).host;
    assert.deepEqual(parseProtoHost(host), { id, tag: safeTag(tag) }, tag);
    assert.ok(host.split('.')[0].length <= 63, 'the host label fits in a hostname');
  }
  assert.deepEqual(parseProtoHost('A1B2C3D4E5--V1.localhost:4100'), { id, tag: 'v1' }, 'hosts are case-insensitive');
});

test('parseProtoHost rejects anything that is not a prototype host', () => {
  for (const host of ['localhost:4100', '127.0.0.1:4100', 'a1b2c3d4e5.example.com', 'short.localhost', 'a1b2c3d4e5.localhost:abc', 'zzzzzzzzzz.localhost', 'a1b2c3d4e5--.localhost']) {
    assert.equal(parseProtoHost(host), null, host);
  }
});

test('safeTag is capped without leaving a trailing dash', () => {
  const t = safeTag('a'.repeat(39) + ' b' + 'c'.repeat(20));
  assert.ok(t.length <= 40 && !t.endsWith('-'), t);
  // Two long tags that collapse to the same host form still get distinct tags.
  const taken = new Set();
  const first = claimTag('x'.repeat(60) + '-1', taken);
  const second = claimTag('x'.repeat(60) + '-2', taken);
  assert.notEqual(safeTag(first), safeTag(second));
});
