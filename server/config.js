import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_FILE, expandHome } from './paths.js';

export const DEFAULTS = {
  port: 4100,
  folders: [],
  capture: {
    width: 1440,
    height: 900,
    scale: 1, // device scale factor for thumbnails; 2 is sharper but 4x the file size
    settle: 800, // ms to wait after network idle
    quiet: 5, // seconds a folder must stop changing before re-capture
    timeout: 15000, // ms to wait for a page to load
  },
  build: {
    enabled: true,
    command: 'npm run build',
    outDirs: ['dist', 'build', 'out'],
    timeout: 120,
  },
  versions: { group: true },
  // Display names for projects: { "Name from shelf.json or folder": "Name shown in Shelf" }.
  // Lives here, not in shelf.json, so renaming never touches the files.
  projectAliases: {},
  ignore: ['node_modules/', '.git/', '**/_archive/', '*.psd', '*.fig', '*.sketch'],
  // Shelf drives the Chrome you already have installed. Set executablePath to
  // use a different Chromium build instead.
  chrome: { channel: 'chrome', executablePath: null },
};

function merge(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = merge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

let current = null;

export function loadConfig() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    // first run
  }
  current = merge(DEFAULTS, saved);
  if (process.env.SHELF_PORT) current.port = Number(process.env.SHELF_PORT);
  if (process.env.SHELF_CHROME) current.chrome.executablePath = process.env.SHELF_CHROME;
  current.folders = current.folders.map((f) => path.resolve(expandHome(f)));
  return current;
}

export function getConfig() {
  return current || loadConfig();
}

export function saveConfig(patch) {
  const next = merge(getConfig(), patch);
  if (patch && Array.isArray(patch.folders)) next.folders = patch.folders;
  if (patch && Array.isArray(patch.ignore)) next.ignore = patch.ignore;
  if (patch && patch.projectAliases) next.projectAliases = patch.projectAliases; // replace, so entries can be removed
  if (patch && patch.build && Array.isArray(patch.build.outDirs)) next.build.outDirs = patch.build.outDirs;
  next.folders = [...new Set(next.folders.map((f) => path.resolve(expandHome(f))))];
  current = next;
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2));
  return current;
}
