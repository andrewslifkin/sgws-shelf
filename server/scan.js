import fs from 'node:fs';
import path from 'node:path';
import picomatch from 'picomatch';
import { readSidecar, sidecarFor, parseSidecar } from './sidecar.js';
import { claimTag } from './versions.js';
import { idFor, groupIdFor } from './ids.js';

export const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);
export const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.m4v']);
const HTML_EXT = new Set(['.html', '.htm']);
export const DOC_EXT = new Set(['.docx']);
const VERSION_DIR = /^v(\d+)$/i;
const ALWAYS_SKIP = new Set(['node_modules', '.git', '.shelf', '.DS_Store']);
const MAX_FILES = 5000;

const toPosix = (p) => p.split(path.sep).join('/');

// A file's rounded mtime and size; zeros if it vanished mid-scan.
function statOf(abs) {
  try {
    const st = fs.statSync(abs);
    return { mtime: Math.round(st.mtimeMs), size: st.size };
  } catch {
    return { mtime: 0, size: 0 };
  }
}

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
    const sc = parseSidecar(readSidecar(sidecar));
    return {
      id: idFor(abs),
      kind,
      root,
      path: abs,
      rel: toPosix(rel || path.basename(abs)),
      title: sc.title || titleFrom(name),
      project: sc.project || (segs.length > 1 ? pretty(segs[0]) : null),
      author: sc.author,
      tags: sc.tags,
      notes: sc.notes,
      capture: sc.capture,
      hasSidecar: fs.existsSync(sidecar),
      titled: sc.titled,
      type: sc.type,
      group: sc.group,
      latest: sc.latest,
      ungrouped: sc.ungrouped,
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
      const v = { entry: found.entry, build: found.build, ...fingerprint(dir, found.build ? outDirs : new Set(), ignored, root) };
      const title = VERSION_DIR.test(name) ? `${pretty(path.basename(path.dirname(dir)))} ${name}` : name;
      const item0 = base('proto', dir, title);
      items.push({
        ...item0,
        entry: v.entry,
        build: v.build,
        versions: [],
        mtime: v.mtime,
        size: v.size,
        files: v.files,
        sig: `${v.mtime}:${v.files}:${v.size}:${v.entry}`,
      });
      return;
    }

    const subdirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !ALWAYS_SKIP.has(e.name));

    const files = entries.filter((e) => e.isFile() && !ignored(path.join(rel, e.name), false));
    const images = files.filter((e) => IMAGE_EXT.has(path.extname(e.name).toLowerCase())).map((e) => e.name).sort();
    if (images.length) {
      let mtime = 0;
      let size = 0;
      for (const f of images) {
        const st = statOf(path.join(dir, f));
        mtime = Math.max(mtime, st.mtime);
        size += st.size;
      }
      items.push({
        ...base('images', dir, name),
        images,
        mtime,
        size,
        files: images.length,
        sig: `${images.join('|')}:${mtime}`,
      });
    }

    for (const e of files) {
      if (!VIDEO_EXT.has(path.extname(e.name).toLowerCase())) continue;
      const abs = path.join(dir, e.name);
      const st = statOf(abs);
      items.push({
        ...base('video', abs, e.name),
        ext: path.extname(e.name).slice(1).toUpperCase(),
        mtime: st.mtime,
        size: st.size,
        files: 1,
        sig: `${st.mtime}:${st.size}`,
      });
    }

    for (const e of files) {
      if (!DOC_EXT.has(path.extname(e.name).toLowerCase()) || e.name.startsWith('~$')) continue;
      const abs = path.join(dir, e.name);
      const st = statOf(abs);
      items.push({
        ...base('docx', abs, e.name),
        ext: path.extname(e.name).slice(1).toUpperCase(),
        mtime: st.mtime,
        size: st.size,
        files: 1,
        sig: `${st.mtime}:${st.size}`,
      });
    }

    // A folder with no index.html is a bag of files: each html file in it is
    // its own prototype, served from the folder so relative assets still load.
    for (const e of files) {
      if (!HTML_EXT.has(path.extname(e.name).toLowerCase())) continue;
      const abs = path.join(dir, e.name);
      const st = statOf(abs);
      const item0 = base('proto', abs, e.name, true);
      items.push({
        ...item0,
        single: true,
        entry: e.name,
        build: false,
        versions: [],
        mtime: st.mtime,
        size: st.size,
        files: 1,
        sig: `${st.mtime}:${st.size}:${e.name}`,
      });
    }

    for (const d of subdirs) walk(path.join(dir, d.name));
  };

  if (fs.existsSync(root)) walk(root);
  return collapseGroups(autoGroup(items, root));
}

// Versions of one file, found by name. In one folder, `name.html` and
// `name-v2.html` / `name-2.html` are versions of the same work, and so are
// `name-v1.html` and `name-v2.html` with no plain `name.html`. A bare number
// (`name-2`) counts only when `name.html` exists too: `q3-2.html` alone is
// just a file, and `report-2025.html` is a year, not a version. Only single
// html files group, and a lone `name-v2.html` stays on its own.
//
// Each group gets the id `auto:<folder>/<name>` as its `group`, so the
// existing collapse does the rest. A file that already has a `group` in its
// sidecar is left alone (a pinned or merged group wins), unless that group is
// this very id, in which case a new version joins it. `ungrouped: true` in a
// sidecar opts that file out.
const V_SUFFIX = /^(.+?)[-_ ]+v(\d{1,3})$/i;
const N_SUFFIX = /^(.+?)[-_ ]+(\d{1,2})$/;

function autoGroup(items, root) {
  const folders = new Map();
  for (const it of items) {
    if (it.kind !== 'proto' || !it.single || it.ungrouped) continue;
    const stem = path.basename(it.path).replace(/\.[^.]+$/, '');
    const v = V_SUFFIX.exec(stem);
    const n = v ? null : N_SUFFIX.exec(stem);
    const dir = path.dirname(it.path);
    const entry = v ? { base: v[1], n: Number(v[2]), kind: 'v' } : n ? { base: n[1], n: Number(n[2]), kind: 'n' } : { base: stem, n: 0, kind: 'plain' };
    const key = `${dir}\0${entry.base.toLowerCase()}`;
    if (!folders.has(key)) folders.set(key, { dir, base: entry.base, plain: null, v: [], n: [] });
    const g = folders.get(key);
    if (entry.kind === 'plain') g.plain = { it, n: 0 };
    else g[entry.kind].push({ it, n: entry.n });
  }
  for (const g of folders.values()) {
    const members = [...(g.plain ? [g.plain] : []), ...g.v, ...(g.plain ? g.n : [])];
    if (members.length < 2) continue;
    const group = `auto:${toPosix(path.relative(root, g.dir))}/${g.base.toLowerCase()}`;
    const joined = members.filter((m) => !m.it.group || m.it.group === group);
    if (joined.length < 2) continue;
    for (const m of joined) m.it.group = group;
    // The highest number is the latest, unless one was pinned in a sidecar.
    if (!joined.some((m) => m.it.latest)) {
      const top = joined.reduce((a, b) => (b.n > a.n || (b.n === a.n && b.it.mtime > a.it.mtime) ? b : a));
      top.it.latest = true;
    }
    for (const m of joined) {
      m.it.autoTitle = titleFrom(g.base);
      m.it.autoN = m.n;
    }
  }
  return items;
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
    // Files grouped by name go by their version number; otherwise newest first.
    members.sort((a, b) => (a.autoN !== undefined && b.autoN !== undefined ? b.autoN - a.autoN : 0) || b.mtime - a.mtime || a.path.localeCompare(b.path));
    const primary = members.find((m) => m.latest) || members[0];
    const ordered = [primary, ...members.filter((m) => m !== primary)];
    const tags = new Set();
    const versions = ordered.map((m) => {
      const file = path.basename(m.path);
      const base = (m.single ? file.replace(/\.[^.]+$/, '') : file) || 'version';
      const tag = claimTag(base, tags);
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
      // A group found by file name is titled by the name they share, unless you titled the latest.
      ...(primary.autoTitle && !primary.titled ? { title: primary.autoTitle } : {}),
      id: groupIdFor(group),
      group,
      versions,
      sig: `group:${ordered.map((m) => `${m.id}:${m.sig}`).join('|')}`,
    });
  }
  return out;
}
