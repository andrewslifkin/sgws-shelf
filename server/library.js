import fs from 'node:fs';
import path from 'node:path';
import chokidar from 'chokidar';
import { getConfig } from './config.js';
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
