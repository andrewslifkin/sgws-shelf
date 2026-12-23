import fs from 'node:fs';
import path from 'node:path';
import chokidar from 'chokidar';
import { getConfig, saveConfig } from './config.js';
import { expandHome } from './paths.js';
import { validateSettings } from './settings.js';
import { scanRoot, makeIgnore } from './scan.js';
import { syncRoot, forgetRoot, pendingIds } from './db.js';
import { enqueue } from './capture.js';

let watcher = null;
const timers = new Map();
const lastScan = new Map();
let emit = () => {};

export function onLibraryEvent(fn) {
  emit = fn;
}

export function lastIndexed() {
  return Math.max(0, ...lastScan.values());
}

export function rescan(root) {
  const cfg = getConfig();
  const items = scanRoot(root, cfg);
  const changed = syncRoot(root, items);
  lastScan.set(root, Date.now());
  if (changed.length) enqueue(changed);
  emit({ type: 'items' });
  return items;
}

export function rescanAll() {
  for (const root of getConfig().folders) rescan(root);
}

function rootOf(file) {
  return getConfig()
    .folders.filter((r) => file === r || file.startsWith(r + path.sep))
    .sort((a, b) => b.length - a.length)[0];
}

// Waits until a folder has been quiet for `capture.quiet` seconds, so saving
// while you work doesn't trigger a scan and capture on every keystroke.
function schedule(root) {
  clearTimeout(timers.get(root));
  const quiet = Math.max(1, Number(getConfig().capture.quiet) || 5) * 1000;
  timers.set(
    root,
    setTimeout(() => {
      timers.delete(root);
      try {
        rescan(root);
      } catch (err) {
        console.error('[shelf] scan failed', root, err);
      }
    }, quiet)
  );
}

// A problem with what was asked for, with the HTTP status to answer.
export class LibraryError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// The settings that change what a scan finds. Changing one rescans everything.
const scanKey = (c) => JSON.stringify({ ignore: c.ignore, versions: c.versions, outDirs: c.build.outDirs });

// Save a settings change (all of it or none), and rescan and re-watch if it
// changes what a scan would find.
export function applySettings(patch) {
  const problem = validateSettings(patch);
  if (problem) throw new LibraryError(problem);
  const before = scanKey(getConfig());
  saveConfig(patch);
  if (before !== scanKey(getConfig())) {
    rescanAll();
    startWatching();
  }
}

export function addFolder(raw) {
  const dir = path.resolve(expandHome(String(raw || '').trim()));
  if (!raw || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new LibraryError('That folder doesn’t exist.');
  if (getConfig().folders.includes(dir)) return;
  const clash = getConfig().folders.find((f) => dir.startsWith(f + path.sep) || f.startsWith(dir + path.sep));
  if (clash) throw new LibraryError(`That folder overlaps ${clash}, which Shelf already watches. Watch one or the other.`);
  saveConfig({ folders: [...getConfig().folders, dir] });
  rescan(dir);
  startWatching();
}

export function removeFolder(raw) {
  const dir = path.resolve(expandHome(String(raw || '')));
  saveConfig({ folders: getConfig().folders.filter((f) => f !== dir) });
  removeRoot(dir);
  startWatching();
}

export function startWatching() {
  const cfg = getConfig();
  if (watcher) watcher.close();
  watcher = null;
  const roots = cfg.folders.filter((f) => fs.existsSync(f));
  if (!roots.length) return;
  const ignored = makeIgnore(cfg.ignore);
  watcher = chokidar.watch(roots, {
    ignoreInitial: true,
    ignored: (p, stats) => {
      const base = path.basename(p);
      if (base === 'node_modules' || base === '.git' || base === '.DS_Store') return true;
      const root = rootOf(p);
      if (!root || p === root) return false;
      return ignored(path.relative(root, p), stats ? stats.isDirectory() : false);
    },
  });
  watcher.on('all', (_event, file) => {
    const root = rootOf(file);
    if (root) schedule(root);
  });
  watcher.on('error', (err) => console.error('[shelf] watcher', err));
}

export function boot() {
  rescanAll();
  // Anything left half-captured from a previous run goes back in the queue.
  enqueue(pendingIds());
  startWatching();
}

export function removeRoot(root) {
  forgetRoot(root);
  lastScan.delete(root);
  emit({ type: 'items' });
}
