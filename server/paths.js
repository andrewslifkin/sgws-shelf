import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

// Everything Shelf writes (config, index, thumbnails, build logs) lives here.
// Keep it out of OneDrive / iCloud: thumbnails are copies of your work.
function defaultHome() {
  if (process.env.SHELF_HOME) return path.resolve(process.env.SHELF_HOME);
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Shelf');
  }
  return path.join(os.homedir(), '.local', 'share', 'shelf');
}

export const HOME = defaultHome();
export const THUMBS = path.join(HOME, 'thumbs');
export const LOGS = path.join(HOME, 'logs');
export const BACKUPS = path.join(HOME, 'backups');
export const HIGHLIGHTS = path.join(HOME, 'highlights');
export const CONFIG_FILE = path.join(HOME, 'config.json');
export const DB_FILE = path.join(HOME, 'index.db');

for (const dir of [HOME, THUMBS, LOGS, BACKUPS, HIGHLIGHTS]) fs.mkdirSync(dir, { recursive: true });

export function expandHome(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

export function tildify(p) {
  const home = os.homedir();
  return p && p.startsWith(home) ? '~' + p.slice(home.length) : p;
}
