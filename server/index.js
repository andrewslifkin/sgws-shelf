import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { listHighlights, changeHighlights } from './highlights.js';
import { loadConfig, getConfig, saveConfig } from './config.js';
import { HOME, tildify, expandHome } from './paths.js';
import { allItems, getItem, setStar, setThumb } from './db.js';
import { readSidecar, sidecarFor, servedDir, idFor } from './scan.js';
import { boot, rescan, rescanAll, startWatching, removeRoot, lastIndexed, onLibraryEvent } from './library.js';
import { enqueue, captureStatus, onCaptureEvent, thumbFile, logFile, shutdownCapture } from './capture.js';
import { sendFile, serveDir } from './serve.js';
import { shareUrl } from './share.js';
import { patchDocument, injectEditor, injectHighlighter, backupFile, latestBackup, restoreBackup, EditError } from './editdoc.js';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(REPO, 'dist');
const EXAMPLES = path.join(REPO, 'examples');
const cfg = loadConfig();
const PORT = cfg.port;

// ---------- live updates (server-sent events) ----------
const clients = new Set();
let pending = null;
function broadcast(evt) {
  // Coalesce bursts (a scan can touch hundreds of items) into one push.
  pending = pending || new Set();
  pending.add(evt.type);
  if (pending.timer) return;
  pending.timer = setTimeout(() => {
    const types = [...pending];
    pending = null;
    const data = `data: ${JSON.stringify({ types })}\n\n`;
    for (const res of clients) res.write(data);
  }, 150);
}
onLibraryEvent(broadcast);
onCaptureEvent(broadcast);

// ---------- helpers ----------
const safeTag = (tag) => String(tag).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
const itemUrl = (id, tag) => `http://${id}${tag ? '--' + safeTag(tag) : ''}.localhost:${PORT}/`;

// The project name to show: the one from shelf.json / the folder, unless renamed here.
function shownProject(project, aliases = getConfig().projectAliases || {}) {
  return project && Object.hasOwn(aliases, project) ? aliases[project] : project;
}

function present(item) {
  const out = {
    ...item,
    project: shownProject(item.project),
    displayPath: tildify(item.path),
    root: tildify(item.root),
    thumbUrl: item.kind !== 'doc' && (item.thumb.status === 'done' || item.kind === 'images') ? `/api/thumbs/${item.id}?v=${item.thumb.at || item.mtime}` : null,
  };
  // The folder the item sits in, relative to the watched folder it came from.
  // `locationDir` is the filter key; `location` is the readable path segments.
  const dir = item.path === item.root ? item.root : path.dirname(item.path);
  const rel = path.relative(item.root, dir);
  out.shareUrl = shareUrl(item.path, getConfig().shareBase);
  out.locationDir = dir;
  out.location = [path.basename(item.root), ...(rel ? rel.split(path.sep) : [])];
  if (item.kind === 'proto') {
    out.url = itemUrl(item.id);
    out.versions = (item.versions || []).map((v, i) => ({
      ...v,
      shareUrl: shareUrl(v.path || v.dir, getConfig().shareBase),
      dir: tildify(v.dir),
      ...(v.path ? { path: tildify(v.path) } : {}),
      url: i === 0 ? itemUrl(item.id) : itemUrl(item.id, v.tag),
    }));
  }
  if (item.kind === 'images') out.imageUrls = item.images.map((_, i) => `/api/media/${item.id}/${i}`);
  if (item.kind === 'video') out.mediaUrl = `/api/media/${item.id}`;
  return out;
}

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function openThing(args) {
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
}

function pickFolder() {
  return new Promise((resolve) => {
    if (process.platform !== 'darwin') return resolve({ error: 'Folder picker is macOS only. Type the path instead.' });
    execFile(
      'osascript',
      ['-e', 'POSIX path of (choose folder with prompt "Choose a folder for Shelf to watch")'],
      (err, stdout) => (err ? resolve({ cancelled: true }) : resolve({ path: stdout.trim().replace(/\/$/, '') }))
    );
  });
}

// The files behind an item as version members: a plain prototype is one, a
// merged item is each of its versions. Folder-style `v1`/`v2` items have none.
function membersOf(item) {
  if (item.kind !== 'proto') return null;
  if (item.group) return item.versions.map((v) => ({ kind: 'proto', path: v.path, single: v.single, mtime: v.mtime, tag: v.tag }));
  if (item.versions && item.versions.length) return null;
  return [{ kind: 'proto', path: item.path, single: !!item.single, mtime: item.mtime }];
}

// The html file a document edit applies to: the version on screen, if merged.
function editTarget(item, tag) {
  if (item.kind !== 'proto' || !item.isDoc || item.build) throw new EditError('Only documents can be edited.');
  const version = tag ? (item.versions || []).find((v) => v.tag === tag) : null;
  const served = servedDir(item, getConfig(), version ? version.tag : undefined);
  if (!served.dir) throw new EditError('This document can’t be found.');
  const file = path.resolve(served.dir, served.entry);
  if (!file.startsWith(path.resolve(served.dir) + path.sep) || !fs.existsSync(file)) throw new EditError('This document can’t be found.');
  return file;
}

function writeSidecar(item, patch) {
  const file = sidecarFor(item.kind, item.path, item.single);
  const current = readSidecar(file);
  const next = { ...current };
  for (const key of ['title', 'project', 'author', 'notes', 'entry', 'version', 'group', 'latest', 'type']) {
    if (key in patch && (key !== 'type' || item.kind === 'proto')) {
      const v = typeof patch[key] === 'string' ? patch[key].trim() : patch[key];
      if (v === '' || v === null || v === false || (key === 'type' && v !== 'document' && v !== 'prototype')) delete next[key];
      else next[key] = v;
    }
  }
  // `tags` replaces the list; `addTags` / `removeTags` change it relative to
  // what each item already has (used by bulk edits).
  const clean = (list) => [...new Set(list.map((t) => String(t).trim()).filter(Boolean))];
  let tags = Array.isArray(patch.tags) ? clean(patch.tags) : Array.isArray(current.tags) ? clean(current.tags) : [];
  if (Array.isArray(patch.addTags)) tags = clean([...tags, ...patch.addTags]);
  if (Array.isArray(patch.removeTags)) {
    const drop = new Set(clean(patch.removeTags));
    tags = tags.filter((t) => !drop.has(t));
  }
  if (Array.isArray(patch.tags) || Array.isArray(patch.addTags) || Array.isArray(patch.removeTags)) {
    if (tags.length) next.tags = tags;
    else delete next.tags;
  }
  // Don't create an empty sidecar just to say "nothing to remember".
  if (!Object.keys(next).length && !fs.existsSync(file)) return;
  fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
}

function status() {
  return { capture: captureStatus(), lastIndexed: lastIndexed() };
}

function presentConfig() {
  const c = getConfig();
  const counts = {};
  for (const it of allItems()) counts[it.root] = (counts[it.root] || 0) + 1;
  return {
    ...c,
    home: tildify(HOME),
    examples: fs.existsSync(EXAMPLES) ? EXAMPLES : null,
    folders: c.folders.map((f) => ({ path: f, display: tildify(f), count: counts[f] || 0, exists: fs.existsSync(f) })),
  };
}

// Only the Shelf UI may call the API. Blocks other web pages (and DNS
// rebinding) from reaching it through your browser.
function allowed(req) {
  const host = (req.headers.host || '').toLowerCase();
  if (host !== `localhost:${PORT}` && host !== `127.0.0.1:${PORT}`) return false;
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origin = req.headers.origin;
  const ok = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, 'http://localhost:5173'];
  if (origin && !ok.includes(origin)) return false;
  return req.headers['x-shelf'] === '1';
}

// ---------- API ----------
async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
  const [a, id, action] = parts;
  const m = req.method;

  if (m === 'GET' && a === 'events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write('retry: 2000\n\n');
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      clients.delete(res);
    });
    return;
  }

  if (m === 'GET' && a === 'state') {
    return json(res, 200, { items: allItems().map(present), config: presentConfig(), status: status() });
  }
  if (m === 'GET' && a === 'status') return json(res, 200, status());

  if (m === 'POST' && a === 'projects' && id === 'rename') {
    const body = await readBody(req);
    const from = String(body.from || '').trim();
    const to = String(body.to || '').trim();
    if (!from || !to) return json(res, 400, { error: 'Both names are required.' });
    // `from` is what the sidebar shows, which may be several underlying names
    // merged by earlier renames. Point every one of them at `to`.
    const aliases = { ...(getConfig().projectAliases || {}) };
    const raws = new Set(allItems().filter((i) => i.project && shownProject(i.project, aliases) === from).map((i) => i.project));
    for (const [raw, shown] of Object.entries(aliases)) if (shown === from) raws.add(raw);
    for (const raw of raws) {
      if (raw === to) delete aliases[raw]; // renamed back to the original
      else aliases[raw] = to;
    }
    saveConfig({ projectAliases: aliases });
    broadcast({ type: 'items' });
    return json(res, 200, { ok: true });
  }

  if (m === 'POST' && a === 'items' && id === 'bulk') {
    const body = await readBody(req);
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))] : [];
    if (ids.length > 5000) return json(res, 400, { error: 'Too many items at once.' });
    const p = body.patch && typeof body.patch === 'object' ? body.patch : {};
    const patch = {};
    if ('project' in p) patch.project = p.project;
    if ('type' in p) patch.type = p.type;
    if (Array.isArray(p.addTags)) patch.addTags = p.addTags;
    if (Array.isArray(p.removeTags)) patch.removeTags = p.removeTags;
    if (!ids.length || !Object.keys(patch).length) return json(res, 400, { error: 'Nothing to update.' });

    const roots = new Set();
    let updated = 0;
    const failed = [];
    for (const itemId of ids) {
      const item = getItem(itemId);
      if (!item) continue;
      try {
        writeSidecar(item, patch);
        roots.add(item.root);
        updated += 1;
      } catch (err) {
        failed.push({ id: itemId, error: String(err.message || err) });
      }
    }
    for (const root of roots) rescan(root); // once per folder, not once per item
    return json(res, 200, { updated, failed });
  }

  if (m === 'POST' && a === 'items' && id === 'merge') {
    const body = await readBody(req);
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))] : [];
    const picked = ids.map(getItem);
    if (picked.length < 2 || picked.some((i) => !i)) return json(res, 400, { error: 'Pick at least two items to merge.' });
    if (picked.some((i) => !membersOf(i))) return json(res, 400, { error: 'Only prototypes can be merged, and not ones already grouped by v1, v2 folders.' });
    if (new Set(picked.map((i) => i.root)).size > 1) return json(res, 400, { error: 'Items must come from the same watched folder.' });
    const members = picked.flatMap(membersOf);
    const group = picked.find((i) => i.group)?.group || crypto.randomBytes(5).toString('hex');
    const newest = members.reduce((a, b) => (b.mtime > a.mtime ? b : a));
    // Pin the newest now so the order doesn't hinge on file times that sync can reset.
    // Keep what you've set on any of them. The pinned file's own values win, then the
    // next newest's; tags from every file are combined.
    const read = (m) => readSidecar(sidecarFor('proto', m.path, m.single));
    const others = members.filter((m) => m !== newest).sort((a, b) => b.mtime - a.mtime);
    const mine = read(newest);
    const keep = {};
    for (const key of ['title', 'project', 'author', 'notes']) {
      if (typeof mine[key] === 'string' && mine[key].trim()) continue;
      const donor = others.map(read).find((sc) => typeof sc[key] === 'string' && sc[key].trim());
      if (donor) keep[key] = donor[key];
    }
    const tags = others.flatMap((m) => (Array.isArray(read(m).tags) ? read(m).tags : []));
    if (tags.length) keep.addTags = tags;
    for (const mem of members) writeSidecar(mem, mem === newest ? { group, latest: true, ...keep } : { group, latest: false });
    rescan(picked[0].root);
    return json(res, 200, { id: idFor(`group:${group}`) });
  }

  if (a === 'items' && id) {
    const item = getItem(id);
    if (!item) return json(res, 404, { error: 'Item not found' });

    if (m === 'GET' && !action) return json(res, 200, present(item));
    if (m === 'GET' && action === 'log') {
      const f = logFile(id);
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end(fs.existsSync(f) ? fs.readFileSync(f) : 'No log yet.');
    }
    if (m === 'PATCH' && !action) {
      const body = await readBody(req);
      writeSidecar(item, body);
      rescan(item.root);
      return json(res, 200, present(getItem(id)));
    }
    if (m === 'POST' && action === 'versions') {
      const body = await readBody(req);
      if (!item.group) return json(res, 400, { error: 'This item isn’t a merged group.' });
      const members = membersOf(item);
      if (body.op === 'unmerge') {
        for (const mem of members) writeSidecar(mem, { group: null, latest: false });
      } else if (body.op === 'pin') {
        const pick = members.find((mem) => mem.tag === body.tag);
        if (!pick) return json(res, 400, { error: 'No such version.' });
        for (const mem of members) writeSidecar(mem, { latest: mem === pick });
      } else {
        return json(res, 400, { error: 'Unknown operation.' });
      }
      rescan(item.root);
      return json(res, 200, { ok: true });
    }
    if (a === 'items' && action === 'edit' && (m === 'GET' || m === 'POST')) {
      try {
        if (m === 'GET') {
          const file = editTarget(item, url.searchParams.get('version'));
          const b = latestBackup(file);
          return json(res, 200, { backup: b ? { at: b.at } : null });
        }
        const body = await readBody(req);
        const file = editTarget(item, body.version);
        if (Math.abs(fs.statSync(file).mtimeMs - Number(body.mtime)) > 1) {
          return json(res, 409, { error: 'This file changed on disk since you started editing (a sync, or another edit). Cancel and start again.' });
        }
        const patched = patchDocument(fs.readFileSync(file, 'utf8'), { edits: body.edits, deletes: body.deletes });
        if (!patched.edits && !patched.removed) return json(res, 200, { edits: 0, removed: 0 });
        backupFile(file);
        fs.writeFileSync(file, patched.html);
        rescan(item.root);
        return json(res, 200, { edits: patched.edits, removed: patched.removed });
      } catch (err) {
        if (err instanceof EditError) return json(res, 400, { error: err.message });
        throw err;
      }
    }
    if (action === 'highlights' && (m === 'GET' || m === 'POST')) {
      try {
        if (m === 'GET') return json(res, 200, { highlights: listHighlights(editTarget(item, url.searchParams.get('version'))) });
        const body = await readBody(req);
        return json(res, 200, { highlights: changeHighlights(editTarget(item, body.version), body) });
      } catch (err) {
        if (err instanceof EditError || err instanceof Error) return json(res, 400, { error: err.message });
        throw err;
      }
    }
    if (m === 'POST' && action === 'revert') {
      try {
        const body = await readBody(req);
        restoreBackup(editTarget(item, body.version));
        rescan(item.root);
        return json(res, 200, { ok: true });
      } catch (err) {
        if (err instanceof EditError) return json(res, 400, { error: err.message });
        throw err;
      }
    }
    if (m === 'POST' && action === 'star') {
      const body = await readBody(req);
      setStar(id, !!body.on);
      broadcast({ type: 'items' });
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' && action === 'open') {
      const body = await readBody(req);
      if (item.kind === 'proto') {
        const v = body.version && item.versions.findIndex((x) => x.tag === body.version);
        openThing([v > 0 ? itemUrl(id, body.version) : itemUrl(id)]);
      } else if (item.kind === 'images') {
        const i = Math.max(0, Math.min(item.images.length - 1, Number(body.index) || 0));
        openThing([path.join(item.path, item.images[i])]);
      } else {
        openThing([item.path]);
      }
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' && action === 'reveal') {
      const body = await readBody(req);
      let target = item.path;
      if (item.kind === 'images' && body.index != null) target = path.join(item.path, item.images[Number(body.index)] || '');
      if (process.platform === 'darwin') openThing(['-R', target]);
      else openThing([path.dirname(target)]);
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' && action === 'recapture') {
      setThumb(id, 'queued');
      enqueue([id]);
      broadcast({ type: 'items' });
      return json(res, 200, { ok: true });
    }
  }

  if (a === 'config') {
    if (m === 'GET') return json(res, 200, presentConfig());
    if (m === 'PUT') {
      const body = await readBody(req);
      delete body.folders;
      delete body.port;
      delete body.projectAliases;
      const before = JSON.stringify({ ignore: getConfig().ignore, versions: getConfig().versions, build: getConfig().build.outDirs });
      saveConfig(body);
      const after = JSON.stringify({ ignore: getConfig().ignore, versions: getConfig().versions, build: getConfig().build.outDirs });
      if (before !== after) {
        rescanAll();
        startWatching();
      }
      return json(res, 200, presentConfig());
    }
  }

  if (a === 'folders') {
    if (m === 'POST' && id === 'pick') return json(res, 200, await pickFolder());
    if (m === 'POST' && !id) {
      const body = await readBody(req);
      const dir = path.resolve(expandHome(String(body.path || '').trim()));
      if (!body.path || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
        return json(res, 400, { error: 'That folder doesn’t exist.' });
      }
      if (getConfig().folders.includes(dir)) return json(res, 200, presentConfig());
      saveConfig({ folders: [...getConfig().folders, dir] });
      rescan(dir);
      startWatching();
      return json(res, 200, presentConfig());
    }
    if (m === 'DELETE' && !id) {
      const body = await readBody(req);
      const dir = path.resolve(expandHome(String(body.path || '')));
      saveConfig({ folders: getConfig().folders.filter((f) => f !== dir) });
      removeRoot(dir);
      startWatching();
      return json(res, 200, presentConfig());
    }
  }

  if (m === 'POST' && a === 'reindex') {
    for (const it of allItems()) setThumb(it.id, 'queued');
    rescanAll();
    enqueue(allItems().map((it) => it.id));
    return json(res, 200, { ok: true });
  }

  if (m === 'GET' && a === 'thumbs' && id) {
    const item = getItem(id);
    if (!item) return json(res, 404, { error: 'Item not found' });
    if (item.kind === 'images') return sendFile(req, res, path.join(item.path, item.images[0]));
    return sendFile(req, res, thumbFile(id), { 'cache-control': 'max-age=31536000, immutable' });
  }

  if (m === 'GET' && a === 'frame' && id) {
    // Used by the capture worker to grab a video frame.
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><body style="margin:0;background:#EFEFEC;display:flex;align-items:center;justify-content:center;height:100vh">
<video id="v" muted playsinline preload="auto" src="/api/media/${id}" style="max-width:100%;max-height:100%"></video></body>`);
  }

  if (m === 'GET' && a === 'media' && id) {
    const item = getItem(id);
    if (!item) return json(res, 404, { error: 'Item not found' });
    if (item.kind === 'video') return sendFile(req, res, item.path);
    if (item.kind === 'images') {
      const name = item.images[Number(action) || 0];
      if (!name) return json(res, 404, { error: 'Image not found' });
      return sendFile(req, res, path.join(item.path, name));
    }
  }

  return json(res, 404, { error: 'Not found' });
}

// ---------- prototypes, each on its own origin ----------
// http://<id>.localhost:4100/ serves one prototype at "/", so absolute asset
// paths from Vite and friends work, and storage stays per prototype.
const PROTO_HOST = /^([a-f0-9]{10})(?:--([a-z0-9-]+))?\.localhost(?::\d+)?$/i;

function servePrototype(req, res, id, tag) {
  const item = getItem(id);
  if (!item || item.kind !== 'proto') {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('No prototype with that id.');
  }
  const version = tag ? (item.versions || []).find((v) => safeTag(v.tag) === tag) : null;
  const served = servedDir(item, getConfig(), version ? version.tag : undefined);
  if (!served.dir) {
    res.writeHead(503, { 'content-type': 'text/plain' });
    return res.end('This prototype hasn’t been built yet.');
  }
  // "Edit text" loads the document with the editor script added, for documents only.
  const reqUrl = new URL(req.url, 'http://x');
  if (reqUrl.searchParams.has('shelf-edit') && reqUrl.pathname === '/' && item.isDoc && !item.build) {
    const file = path.join(served.dir, served.entry);
    const origins = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, 'http://localhost:5173'];
    const html = injectEditor(fs.readFileSync(file, 'utf8'), { origins, mtime: fs.statSync(file).mtimeMs });
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(html);
  }
  // The Viewer shows documents with the highlighter added (?shelf-view=1).
  if (reqUrl.searchParams.has('shelf-view') && reqUrl.pathname === '/' && item.isDoc && !item.build) {
    const file = path.join(served.dir, served.entry);
    const origins = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, 'http://localhost:5173'];
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(injectHighlighter(fs.readFileSync(file, 'utf8'), { origins }));
  }
  serveDir(req, res, served.dir, served.entry, { spaFallback: true });
}

// ---------- server ----------
async function handle(req, res) {
  try {
    const host = (req.headers.host || '').toLowerCase();
    const proto = PROTO_HOST.exec(host);
    if (proto) return servePrototype(req, res, proto[1], proto[2]);

    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname.startsWith('/api/')) {
      if (!allowed(req)) return json(res, 403, { error: 'Forbidden' });
      return await api(req, res, url);
    }
    if (!fs.existsSync(path.join(DIST, 'index.html'))) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      return res.end('UI not built. Run: npm run build');
    }
    return serveDir(req, res, DIST, 'index.html', { spaFallback: true });
  } catch (err) {
    console.error('[shelf]', err);
    if (!res.headersSent) json(res, 500, { error: String(err.message || err) });
    else res.end();
  }
}

const servers = [];
function listen(host) {
  const server = http.createServer(handle);
  server.on('error', (err) => {
    if (host === '::1') return; // IPv6 loopback missing is fine
    console.error(`[shelf] could not listen on ${host}:${PORT}:`, err.message);
    process.exit(1);
  });
  server.listen(PORT, host);
  servers.push(server);
}
// Loopback only: nothing on your network can reach Shelf.
listen('127.0.0.1');
listen('::1');

console.log(`[shelf] http://localhost:${PORT}`);
console.log(`[shelf] data in ${tildify(HOME)}`);
boot();

async function shutdown() {
  await shutdownCapture();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
