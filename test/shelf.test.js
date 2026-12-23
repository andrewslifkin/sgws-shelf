// End-to-end checks against a real server on a throwaway data dir and port.
// Chrome is pointed at a missing path, so thumbnail capture fails quietly and
// the tests don't depend on a browser being installed. Run with `npm test`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let child, port, home, work, base;

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Plain request so we can set Host and Origin freely.
function call(method, url, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request(
      { host: '127.0.0.1', port: u.port, path: u.pathname + u.search, method, headers: { host: u.host, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } },
      (res) => {
        let text = '';
        res.on('data', (c) => (text += c));
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(text); } catch {}
          resolve({ status: res.statusCode, text, json });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const api = (method, p, body) => call(method, `${base}/api/${p}`, { body, headers: { 'x-shelf': '1' } });
// Send a raw body, for bodies `call` would never produce (bad JSON, huge).
function raw(method, p, text) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + p);
    const req = http.request(
      { host: '127.0.0.1', port: u.port, path: u.pathname, method, timeout: 8000, headers: { host: u.host, 'x-shelf': '1', 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, text: body, json: (() => { try { return JSON.parse(body); } catch { return null; } })() }));
      }
    );
    req.on('timeout', () => req.destroy(new Error('request timed out')));
    req.on('error', reject);
    req.write(text);
    req.end();
  });
}
const items = async () => (await call('GET', `${base}/api/state`)).json.items;
const byTitle = async (t) => (await items()).find((i) => i.title === t);
// By file, for tests after the merge one: a merge can hand a title to the other file.
const byRel = async (rel) => (await items()).find((i) => i.rel === rel);
async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await sleep(100);
  }
}

before(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-test-home-'));
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-test-work-'));
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  fs.writeFileSync(path.join(work, 'a.html'), '<html><body><p>Page A</p></body></html>\n');
  fs.writeFileSync(path.join(work, 'b.html'), '<html><body><p>Page B</p></body></html>\n');
  fs.writeFileSync(path.join(work, 'a.html.shelf.json'), JSON.stringify({ title: 'Alpha', project: 'P', tags: ['x'], type: 'prototype' }));
  fs.writeFileSync(path.join(work, 'b.html.shelf.json'), JSON.stringify({ type: 'prototype' }));
  fs.writeFileSync(path.join(work, 'doc.html'), '<html><body>\n<p>Hello world</p>\n<p>Second para</p>\n</body></html>\n');
  fs.writeFileSync(path.join(work, 'doc.html.shelf.json'), JSON.stringify({ title: 'Doc', type: 'document' }));
  fs.mkdirSync(path.join(work, 'memo', 'v1'), { recursive: true });
  fs.mkdirSync(path.join(work, 'memo', 'v2'), { recursive: true });
  fs.writeFileSync(path.join(work, 'memo', 'v1', 'index.html'), '<html><body>\n<p>Memo v1</p>\n</body></html>\n');
  fs.writeFileSync(path.join(work, 'memo', 'v2', 'index.html'), '<html><body>\n<p>Memo v2</p>\n</body></html>\n');
  fs.writeFileSync(path.join(work, 'memo', 'shelf.json'), JSON.stringify({ title: 'Memo', type: 'document' }));
  fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ folders: [work] }));
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(REPO, 'server', 'index.js')], {
    env: { ...process.env, SHELF_HOME: home, SHELF_PORT: String(port), SHELF_CHROME: '/nonexistent/chrome' },
    stdio: 'ignore',
  });
  await until(async () => {
    try {
      const r = await call('GET', `${base}/api/state`);
      return r.status === 200 && r.json.items.length >= 4;
    } catch {
      return false;
    }
  });
});

after(() => {
  child?.kill();
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(work, { recursive: true, force: true });
});

test('serves the UI and lists the scanned items', async () => {
  const ui = await call('GET', `${base}/`);
  assert.equal(ui.status, 200);
  assert.match(ui.text, /<div id="root"/);
  const titles = (await items()).map((i) => i.title).sort();
  assert.deepEqual(titles, ['Alpha', 'Doc', 'B', 'Memo'].sort());
});

test('API refuses a foreign Host, a foreign Origin, and a missing x-shelf header', async () => {
  assert.equal((await call('GET', `${base}/api/state`, { headers: { host: 'evil.example' } })).status, 403);
  assert.equal((await call('POST', `${base}/api/items/bulk`, { body: {}, headers: { 'x-shelf': '1', origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call('POST', `${base}/api/items/bulk`, { body: {} })).status, 403);
  assert.equal((await api('POST', 'items/bulk', {})).status, 400); // allowed, but nothing to do
});

test('unknown item ids are a 404', async () => {
  assert.equal((await api('GET', 'items/nope')).status, 404);
});

test('editing details writes the sidecar and tags add and remove', async () => {
  const a = await byTitle('Alpha');
  const r = await api('PATCH', `items/${a.id}`, { title: 'Alpha 2', addTags: ['y'] });
  assert.equal(r.status, 200);
  const sc = JSON.parse(fs.readFileSync(path.join(work, 'a.html.shelf.json'), 'utf8'));
  assert.equal(sc.title, 'Alpha 2');
  assert.deepEqual(sc.tags, ['x', 'y']);
  assert.equal(a.sidecarName, 'a.html.shelf.json');
  await api('PATCH', `items/${a.id}`, { title: 'Alpha', removeTags: ['y'] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(work, 'a.html.shelf.json'), 'utf8')).tags, ['x']);
});

test('merge, pin and unmerge version groups', async () => {
  const a = await byTitle('Alpha');
  const b = await byTitle('B');
  assert.equal((await api('POST', 'items/merge', { ids: [a.id] })).status, 400);
  const merged = await api('POST', 'items/merge', { ids: [a.id, b.id] });
  assert.equal(merged.status, 200);
  const group = await until(async () => (await items()).find((i) => i.group && i.versions.length === 2));
  assert.equal(group.id, merged.json.id);
  // The pinned (newest) file keeps what was set on either: details and combined tags.
  const sc = (f) => JSON.parse(fs.readFileSync(path.join(work, f), 'utf8'));
  const [aSc, bSc] = [sc('a.html.shelf.json'), sc('b.html.shelf.json')];
  assert.equal(aSc.group, bSc.group);
  const pinned = [aSc, bSc].filter((s) => s.latest);
  assert.equal(pinned.length, 1);
  assert.equal(pinned[0].title, 'Alpha');
  assert.equal(pinned[0].project, 'P');
  assert.deepEqual(pinned[0].tags, ['x']);

  const other = group.versions.find((v) => !v.latest);
  assert.equal((await api('POST', `items/${group.id}/versions`, { op: 'pin', tag: 'nope' })).status, 400);
  assert.equal((await api('POST', `items/${group.id}/versions`, { op: 'zzz' })).status, 400);
  assert.equal((await api('POST', `items/${group.id}/versions`, { op: 'pin', tag: other.tag })).status, 200);
  await until(async () => (await items()).find((i) => i.group && i.versions[0].tag === other.tag));
  assert.equal((await api('POST', `items/${group.id}/versions`, { op: 'unmerge' })).status, 200);
  await until(async () => (await items()).every((i) => !i.group));
  assert.equal(sc('a.html.shelf.json').group, undefined);
  assert.equal(sc('b.html.shelf.json').latest, undefined);
});

test('a document session: injected scripts, edit, stale refusal, revert, highlights', async () => {
  const doc = await byTitle('Doc');
  assert.equal(doc.isDoc, true);
  const page = (q) => call('GET', `http://${doc.id}.localhost:${port}/${q}`);
  assert.doesNotMatch((await page('')).text, /data-shelf-ui/);
  assert.match((await page('?shelf-view=1')).text, /__SHELF_HL__/);
  const edit = (await page('?shelf-edit=1')).text;
  assert.match(edit, /__SHELF_EDIT__/);
  assert.equal(fs.readFileSync(path.join(work, 'doc.html'), 'utf8').includes('data-shelf-ui'), false);
  const mtime = Number(/"mtime":([\d.]+)/.exec(edit)[1]);

  assert.deepEqual((await api('GET', `items/${doc.id}/edit`)).json, { backup: null });
  assert.equal((await api('POST', `items/${doc.id}/edit`, { mtime: 1, edits: [] })).status, 409);
  assert.equal((await api('POST', `items/${doc.id}/edit`, { mtime, edits: [{ index: 1, original: 'nope', text: 'x' }] })).status, 400);

  const before = fs.readFileSync(path.join(work, 'doc.html'), 'utf8');
  const saved = await api('POST', `items/${doc.id}/edit`, { mtime, edits: [{ index: 1, original: 'Hello world', text: 'Hi there' }] });
  assert.deepEqual(saved.json, { edits: 1, removed: 0 });
  assert.equal(fs.readFileSync(path.join(work, 'doc.html'), 'utf8'), before.replace('Hello world', 'Hi there'));
  assert.ok((await api('GET', `items/${doc.id}/edit`)).json.backup);
  assert.equal((await api('POST', `items/${doc.id}/revert`, {})).status, 200);
  assert.equal(fs.readFileSync(path.join(work, 'doc.html'), 'utf8'), before);

  const added = await api('POST', `items/${doc.id}/highlights`, { op: 'add', highlight: { exact: 'Hello', color: 'blue' } });
  assert.equal(added.json.highlights.length, 1);
  assert.equal((await api('GET', `items/${doc.id}/highlights`)).json.highlights[0].exact, 'Hello');
  assert.equal((await api('POST', `items/${doc.id}/highlights`, { op: 'zz' })).status, 400);
  const removed = await api('POST', `items/${doc.id}/highlights`, { op: 'remove', id: added.json.highlights[0].id });
  assert.deepEqual(removed.json.highlights, []);
});

test('each version is served at its own host, and an unknown version is a 404', async () => {
  const memo = await byTitle('Memo');
  assert.deepEqual(memo.versions.map((v) => v.tag), ['v2', 'v1']);
  const get = (host) => call('GET', `http://${host}:${port}/`);
  assert.match((await get(`${memo.id}.localhost`)).text, /Memo v2/);
  assert.match((await get(`${memo.id}--v1.localhost`)).text, /Memo v1/);
  assert.equal((await get(`${memo.id}--v9.localhost`)).status, 404);
});

test('an older folder version can be edited and reverted; an unknown version is refused', async () => {
  const memo = await byTitle('Memo');
  assert.equal(memo.canEdit, true);
  const file = (v) => path.join(work, 'memo', v, 'index.html');
  const v1Before = fs.readFileSync(file('v1'), 'utf8');
  const v2Before = fs.readFileSync(file('v2'), 'utf8');
  const page = await call('GET', `http://${memo.id}--v1.localhost:${port}/?shelf-edit=1`);
  const mtime = Number(/"mtime":([\d.]+)/.exec(page.text)[1]);
  const saved = await api('POST', `items/${memo.id}/edit`, { version: 'v1', mtime, edits: [{ index: 1, original: 'Memo v1', text: 'Memo one' }] });
  assert.deepEqual(saved.json, { edits: 1, removed: 0 });
  assert.equal(fs.readFileSync(file('v1'), 'utf8'), v1Before.replace('Memo v1', 'Memo one'));
  assert.equal(fs.readFileSync(file('v2'), 'utf8'), v2Before, 'the other version is untouched');
  assert.equal((await api('POST', `items/${memo.id}/revert`, { version: 'v1' })).status, 200);
  assert.equal(fs.readFileSync(file('v1'), 'utf8'), v1Before);
  assert.equal((await api('GET', `items/${memo.id}/edit?version=v9`)).status, 404);
  assert.equal((await api('POST', `items/${memo.id}/edit`, { version: 'v9', mtime: 1, edits: [] })).status, 404);
});

test('only documents get edit endpoints', async () => {
  const a = await byTitle('Alpha');
  assert.equal(a.isDoc, false);
  assert.equal((await api('GET', `items/${a.id}/edit`)).status, 400);
  assert.equal((await api('POST', `items/${a.id}/highlights`, { op: 'add', highlight: { exact: 'x' } })).status, 400);
  assert.doesNotMatch((await call('GET', `http://${a.id}.localhost:${port}/?shelf-view=1`)).text, /data-shelf-ui/);
});

test('failed thumbnail capture reports a clear error instead of crashing', async () => {
  const a = await until(async () => {
    const i = await byTitle('Alpha');
    return i && i.thumb.status === 'failed' ? i : null;
  }, 15000);
  assert.match(a.thumb.error, /Could not start Chrome/);
  assert.equal((await call('GET', `${base}/api/state`)).status, 200);
});

test('a body that is not JSON, not an object, or over 1 MB is refused without hanging', async () => {
  const bad = await raw('POST', '/api/items/bulk', '{nope');
  assert.deepEqual([bad.status, bad.json.error], [400, 'Invalid JSON.']);
  assert.equal((await raw('POST', '/api/items/bulk', '[1,2]')).status, 400);
  assert.equal((await raw('POST', '/api/items/bulk', 'null')).status, 400);
  const big = await raw('POST', '/api/items/bulk', JSON.stringify({ ids: [], pad: 'x'.repeat(1_100_000) }));
  assert.equal(big.status, 413);
  assert.equal((await api('GET', 'status')).status, 200, 'the server is still answering');
});

test('a bad settings change saves nothing', async () => {
  const before = (await api('GET', 'config')).json;
  const wrongType = await api('PUT', 'config', { capture: { width: 'wide' } });
  assert.deepEqual([wrongType.status, wrongType.json.error], [400, 'capture.width must be a number above 0.']);
  assert.equal((await api('PUT', 'config', { port: 1 })).status, 400);
  const mixed = await api('PUT', 'config', { capture: { settle: 123 }, ignore: 'oops' });
  assert.equal(mixed.status, 400);
  const after = (await api('GET', 'config')).json;
  assert.deepEqual(after.capture, before.capture, 'the valid part of a refused change is not saved either');
  assert.deepEqual(after.ignore, before.ignore);
});

test('changing ignore rescans: the ignored item disappears and returns', async () => {
  const original = (await api('GET', 'config')).json.ignore;
  assert.equal((await api('PUT', 'config', { ignore: [...original, 'doc.html'] })).status, 200);
  assert.equal(await byTitle('Doc'), undefined);
  assert.equal((await api('PUT', 'config', { ignore: original })).status, 200);
  assert.ok(await until(() => byTitle('Doc')));
});

test('folders: a missing folder is refused; a real one is scanned, then removed', async () => {
  assert.equal((await api('POST', 'folders', { path: path.join(work, 'nope') })).status, 400);
  assert.equal((await api('POST', 'folders', {})).status, 400);
  const extra = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-test-extra-'));
  try {
    const inside = (await api('POST', 'folders', { path: work })).json; // already watched: no-op, not an overlap
    assert.ok(inside.folders.length >= 1);
    assert.match((await api('POST', 'folders', { path: path.dirname(work) })).json.error, /overlaps/, 'a parent of a watched folder is refused');
    fs.mkdirSync(path.join(work, 'nested-dir'), { recursive: true });
    assert.match((await api('POST', 'folders', { path: path.join(work, 'nested-dir') })).json.error, /overlaps/, 'a folder inside a watched one is refused');
    fs.rmSync(path.join(work, 'nested-dir'), { recursive: true, force: true });
    fs.writeFileSync(path.join(extra, 'extra.html'), '<html><body><p>Extra</p></body></html>\n');
    const added = await api('POST', 'folders', { path: extra });
    assert.equal(added.status, 200);
    assert.ok(added.json.folders.some((f) => f.path === path.resolve(extra)));
    assert.ok(await byTitle('Extra'));
    assert.equal((await api('POST', 'folders', { path: extra })).json.folders.length, added.json.folders.length, 'adding it again changes nothing');
    const removed = await api('DELETE', 'folders', { path: extra });
    assert.equal(removed.json.folders.some((f) => f.path === path.resolve(extra)), false);
    assert.equal(await byTitle('Extra'), undefined);
  } finally {
    fs.rmSync(extra, { recursive: true, force: true });
  }
});

test('renaming a project changes what is shown, and renaming back restores it', async () => {
  const a = await byRel('a.html');
  assert.equal(a.project, 'P');
  assert.equal((await api('POST', 'projects/rename', { from: 'P', to: '' })).status, 400);
  assert.equal((await api('POST', 'projects/rename', { from: 'P', to: 'Q' })).status, 200);
  assert.equal((await byRel('a.html')).project, 'Q');
  assert.equal(JSON.parse(fs.readFileSync(path.join(work, 'a.html.shelf.json'), 'utf8')).project, 'P', 'the file is not touched');
  assert.equal((await api('POST', 'projects/rename', { from: 'Q', to: 'P' })).status, 200);
  assert.equal((await byRel('a.html')).project, 'P');
  assert.deepEqual((await api('GET', 'config')).json.projectAliases, {});
});

test('bulk edit writes every sidecar once', async () => {
  const a = await byRel('a.html');
  const b = await byRel('b.html');
  const none = await api('POST', 'items/bulk', { ids: [a.id], patch: { title: 'nope' } });
  assert.equal(none.status, 400, 'only project, type and tags are bulk-editable');
  const r = await api('POST', 'items/bulk', { ids: [a.id, b.id, 'missing'], patch: { addTags: ['bulk'] } });
  assert.deepEqual(r.json, { updated: 2, failed: [] });
  for (const f of ['a.html.shelf.json', 'b.html.shelf.json']) {
    assert.ok(JSON.parse(fs.readFileSync(path.join(work, f), 'utf8')).tags.includes('bulk'));
  }
  await api('POST', 'items/bulk', { ids: [a.id, b.id], patch: { removeTags: ['bulk'] } });
  assert.equal(JSON.parse(fs.readFileSync(path.join(work, 'a.html.shelf.json'), 'utf8')).tags.includes('bulk'), false);
});
