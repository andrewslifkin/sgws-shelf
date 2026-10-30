import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import picomatch from 'picomatch';

export const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);
export const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.m4v']);
const HTML_EXT = new Set(['.html', '.htm']);
export const DOC_EXT = new Set(['.docx']);
const VERSION_DIR = /^v(\d+)$/i;
const ALWAYS_SKIP = new Set(['node_modules', '.git', '.shelf', '.DS_Store']);
const MAX_FILES = 5000;

const toPosix = (p) => p.split(path.sep).join('/');
export const idFor = (abs) => crypto.createHash('sha1').update(abs).digest('hex').slice(0, 10);

// Ignore patterns: "name/" matches a folder anywhere, "*.psd" matches a file
// anywhere, patterns with a slash match the path relative to the watched folder.
export function makeIgnore(patterns = []) {
  const rules = patterns
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const dirOnly = p.endsWith('/');
      const glob = dirOnly ? p.slice(0, -1) : p;
      return { dirOnly, test: picomatch(glob, { dot: true, basename: !glob.includes('/') }) };
    });
  return (rel, isDir) => {
    const r = toPosix(rel);
    return rules.some((rule) => (!rule.dirOnly || isDir) && (rule.test(r) || rule.test(r + '/')));
  };
}

export function readSidecar(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

// Videos, documents and single html files are files, so their sidecar sits next to them.
export function sidecarFor(kind, abs, single = false) {
  return kind === 'video' || kind === 'doc' || single ? abs + '.shelf.json' : path.join(abs, 'shelf.json');
}

function pretty(name) {
  const base = name.replace(/\.[^.]+$/, '');
  if (/\s/.test(base) || /[A-Z]/.test(base)) return base;
  const words = base.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// "2026-07-20_order-builder.html" -> "Order builder". The UI already shows a
// date, so a leading YYYY-MM-DD in the name is dropped from the default title.
const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}[\s_-]+/;
function titleFrom(name) {
  const rest = name.replace(DATE_PREFIX, '');
  return pretty(rest.replace(/\.[^.]+$/, '') ? rest : name);
}

// Is this html a written document rather than a prototype? Order: the type
// set in Shelf, then the `contentType` in a neighbouring <file>.meta.json, then
// a guess: few buttons and inputs, and no more script than text.
const CONTROLS = /<(button|input|select|textarea)\b|\sonclick=/gi;
function looksLikeDocument(file) {
  let html;
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(1_000_000);
    html = buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, 0));
    fs.closeSync(fd);
  } catch {
    return false;
  }
  let scripts = 0;
  const body = html
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (_, attrs, code) => {
      scripts += code.length + (/\ssrc=/i.test(attrs) ? 5000 : 0);
      return ' ';
    })
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const controls = (body.match(CONTROLS) || []).length;
  const text = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').length;
  return controls < 5 && scripts <= text;
}

function isDocument(type, file, metaFile) {
  if (type === 'document') return true;
  if (type === 'prototype') return false;
  const meta = readSidecar(metaFile);
  if (typeof meta.contentType === 'string') return meta.contentType === 'document';
  return looksLikeDocument(file);
}

function readDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

// Detects a prototype folder: an entry html file, or a package.json with a
// build script (built before capture).
export function protoAt(dir, names) {
  const sc = names.has('shelf.json') ? readSidecar(path.join(dir, 'shelf.json')) : {};
  if (sc.entry && fs.existsSync(path.join(dir, sc.entry))) return { entry: sc.entry, build: false };
  if (names.has('index.html')) return { entry: 'index.html', build: false };
  if (names.has('package.json')) {
    const pkg = readSidecar(path.join(dir, 'package.json'));
    if (pkg.scripts && pkg.scripts.build) return { entry: 'index.html', build: true };
  }
  return null;
}

// Newest mtime, file count and size under a folder. shelf.json and build
// output are left out so editing details or building never re-triggers capture.
function fingerprint(dir, skipDirs, ignored, root) {
  let mtime = 0;
  let files = 0;
  let size = 0;
  const stack = [dir];
  while (stack.length && files < MAX_FILES) {
    const cur = stack.pop();
    for (const e of readDir(cur)) {
      if (ALWAYS_SKIP.has(e.name) || e.isSymbolicLink()) continue;
      const abs = path.join(cur, e.name);
      if (cur === dir && (e.name === 'shelf.json' || skipDirs.has(e.name))) continue;
      if (ignored(path.relative(root, abs), e.isDirectory())) continue;
      if (e.isDirectory()) {
        stack.push(abs);
      } else if (e.isFile()) {
        try {
          const st = fs.statSync(abs);
          mtime = Math.max(mtime, st.mtimeMs);
          size += st.size;
          files += 1;
        } catch {
          // file vanished mid-scan
        }
      }
    }
  }
  return { mtime: Math.round(mtime), files, size };
}

export function scanRoot(root, cfg) {
  const ignored = makeIgnore(cfg.ignore);
  const outDirs = new Set(cfg.build.outDirs || []);
  const items = [];

  const base = (kind, abs, name, single = false) => {
    const rel = path.relative(root, abs);
    const segs = rel ? rel.split(path.sep) : [];
    const sidecar = sidecarFor(kind, abs, single);
    const sc = readSidecar(sidecar);
    return {
      id: idFor(abs),
      kind,
      root,
      path: abs,
      rel: toPosix(rel || path.basename(abs)),
      title: sc.title || titleFrom(name),
      project: sc.project || (segs.length > 1 ? pretty(segs[0]) : null),
      author: sc.author || null,
      tags: Array.isArray(sc.tags) ? sc.tags.map(String) : [],
      notes: typeof sc.notes === 'string' ? sc.notes : '',
      capture: sc.capture && typeof sc.capture === 'object' ? sc.capture : {},
      hasSidecar: fs.existsSync(sidecar),
      titled: typeof sc.title === 'string' && sc.title.trim() !== '',
      type: sc.type === 'document' || sc.type === 'prototype' ? sc.type : null,
      isDoc: kind === 'doc',
      group: typeof sc.group === 'string' && sc.group ? sc.group : null,
      latest: sc.latest === true,
    };
  };

  const protoVersion = (dir, name, found) => {
    const fp = fingerprint(dir, found.build ? outDirs : new Set(), ignored, root);
    const sc = readSidecar(path.join(dir, 'shelf.json'));
    return {
      tag: String(sc.version || name),
      dir,
      entry: found.entry,
      build: found.build,
      note: typeof sc.notes === 'string' ? sc.notes : '',
      ...fp,
    };
  };

  const walk = (dir) => {
    const rel = path.relative(root, dir);
    if (rel && ignored(rel, true)) return;
    const entries = readDir(dir);
    const names = new Set(entries.map((e) => e.name));
    const name = path.basename(dir);

    const found = protoAt(dir, names);
    if (found) {
      const v = protoVersion(dir, name, found);
      const title = VERSION_DIR.test(name) ? `${pretty(path.basename(path.dirname(dir)))} ${name}` : name;
      const item0 = base('proto', dir, title);
      items.push({
        ...item0,
        entry: v.entry,
        build: v.build,
        isDoc: !v.build && isDocument(item0.type, path.join(dir, v.entry), null),
        versions: [],
        mtime: v.mtime,
        size: v.size,
        files: v.files,
        sig: `${v.mtime}:${v.files}:${v.size}:${v.entry}`,
      });
      return;
    }

    const subdirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !ALWAYS_SKIP.has(e.name));
    const versionDirs = [];
    if (cfg.versions.group) {
      for (const d of subdirs) {
        if (!VERSION_DIR.test(d.name)) continue;
        const abs = path.join(dir, d.name);
        if (ignored(path.relative(root, abs), true)) continue;
        const f = protoAt(abs, new Set(readDir(abs).map((e) => e.name)));
        if (f) versionDirs.push(protoVersion(abs, d.name, f));
      }
    }
    if (versionDirs.length) {
      const num = (v) => Number((v.tag.match(/\d+/) || [0])[0]);
      versionDirs.sort((a, b) => num(b) - num(a) || b.mtime - a.mtime);
      const cur = versionDirs[0];
      items.push({
        ...base('proto', dir, name),
        entry: cur.entry,
        build: cur.build,
        versions: versionDirs.map(({ tag, dir: d, entry, note, mtime, build }) => ({ tag, dir: d, entry, note, mtime, build })),
        mtime: cur.mtime,
        size: cur.size,
        files: cur.files,
        sig: `${cur.tag}:${cur.mtime}:${cur.files}:${cur.size}:${versionDirs.length}`,
      });
    }

    const files = entries.filter((e) => e.isFile() && !ignored(path.join(rel, e.name), false));
    const images = files.filter((e) => IMAGE_EXT.has(path.extname(e.name).toLowerCase())).map((e) => e.name).sort();
    if (images.length) {
      let mtime = 0;
      let size = 0;
      for (const f of images) {
        try {
          const st = fs.statSync(path.join(dir, f));
          mtime = Math.max(mtime, st.mtimeMs);
          size += st.size;
        } catch {}
      }
      items.push({
        ...base('images', dir, name),
        images,
        mtime: Math.round(mtime),
        size,
        files: images.length,
        sig: `${images.join('|')}:${Math.round(mtime)}`,
      });
    }

    for (const e of files) {
      if (!VIDEO_EXT.has(path.extname(e.name).toLowerCase())) continue;
      const abs = path.join(dir, e.name);
      let st = { mtimeMs: 0, size: 0 };
      try {
        st = fs.statSync(abs);
      } catch {}
      items.push({
        ...base('video', abs, e.name),
        ext: path.extname(e.name).slice(1).toUpperCase(),
        mtime: Math.round(st.mtimeMs),
        size: st.size,
        files: 1,
        sig: `${Math.round(st.mtimeMs)}:${st.size}`,
      });
    }

    for (const e of files) {
      if (!DOC_EXT.has(path.extname(e.name).toLowerCase()) || e.name.startsWith('~$')) continue;
      const abs = path.join(dir, e.name);
      let st = { mtimeMs: 0, size: 0 };
      try {
        st = fs.statSync(abs);
      } catch {}
      items.push({
        ...base('doc', abs, e.name),
        ext: path.extname(e.name).slice(1).toUpperCase(),
        mtime: Math.round(st.mtimeMs),
        size: st.size,
        files: 1,
        sig: `${Math.round(st.mtimeMs)}:${st.size}`,
      });
    }

    // A folder with no index.html is a bag of files: each html file in it is
    // its own prototype, served from the folder so relative assets still load.
    for (const e of files) {
      if (!HTML_EXT.has(path.extname(e.name).toLowerCase())) continue;
      const abs = path.join(dir, e.name);
      let st = { mtimeMs: 0, size: 0 };
      try {
        st = fs.statSync(abs);
      } catch {}
      const item0 = base('proto', abs, e.name, true);
      items.push({
        ...item0,
        isDoc: isDocument(item0.type, abs, abs + '.meta.json'),
        single: true,
        entry: e.name,
        build: false,
        versions: [],
        mtime: Math.round(st.mtimeMs),
        size: st.size,
        files: 1,
        sig: `${Math.round(st.mtimeMs)}:${st.size}:${e.name}`,
      });
    }

    const consumed = new Set(versionDirs.map((v) => path.basename(v.dir)));
    for (const d of subdirs) if (!consumed.has(d.name)) walk(path.join(dir, d.name));
  };

  if (fs.existsSync(root)) walk(root);
  return collapseGroups(items);
}

// Prototypes whose sidecars share a `group` id are revisions of one piece of
// work. They fold into a single item whose `versions` are the members: the one
// marked `latest` (else the newest) first, then the rest newest-first. The id
// comes from the group, so a star survives when the latest version changes.
function collapseGroups(items) {
  const groups = new Map();
  const out = [];
  for (const it of items) {
    if (it.kind === 'proto' && it.group && !it.versions.length) {
      if (!groups.has(it.group)) groups.set(it.group, []);
      groups.get(it.group).push(it);
    } else {
      out.push(it);
    }
  }
  for (const [group, members] of groups) {
    if (members.length < 2) {
      out.push(...members);
      continue;
    }
    members.sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path));
    const primary = members.find((m) => m.latest) || members[0];
    const ordered = [primary, ...members.filter((m) => m !== primary)];
    const tags = new Set();
    const versions = ordered.map((m) => {
      const file = path.basename(m.path);
      const base = (m.single ? file.replace(/\.[^.]+$/, '') : file) || 'version';
      let tag = base;
      for (let n = 2; tags.has(tag); n++) tag = `${base}-${n}`;
      tags.add(tag);
      return {
        tag,
        dir: m.single ? path.dirname(m.path) : m.path,
        entry: m.entry,
        build: m.build,
        note: m.titled ? m.title : file, // a title you set, else the file name
        mtime: m.mtime,
        path: m.path,
        single: !!m.single,
        latest: m === primary,
      };
    });
    out.push({
      ...primary,
      id: idFor(`group:${group}`),
      group,
      versions,
      sig: `group:${ordered.map((m) => `${m.id}:${m.sig}`).join('|')}`,
    });
  }
  return out;
}

// The folder a prototype is served from: its own folder, or the build output.
export function servedDir(item, cfg, versionTag) {
  let dir = item.single ? path.dirname(item.path) : item.path;
  let build = item.build;
  let entry = item.entry;
  if (item.versions && item.versions.length) {
    const v = item.versions.find((x) => x.tag === versionTag) || item.versions[0];
    dir = v.dir;
    build = v.build;
    entry = v.entry || entry;
  }
  if (!build) return { dir, entry };
  for (const out of cfg.build.outDirs) {
    const candidate = path.join(dir, out);
    if (fs.existsSync(path.join(candidate, 'index.html'))) return { dir: candidate, entry: 'index.html' };
  }
  return { dir: null, entry };
}
