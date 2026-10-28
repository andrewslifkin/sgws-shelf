import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SETTINGS = path.join(os.homedir(), 'Library/Application Support/OneDrive/settings');
const CLOUD = path.join(os.homedir(), 'Library/CloudStorage');

// The OneDrive for Business web address, read from the sync client's own
// settings. Only trusted when there is exactly one business account.
let cached = { at: 0, base: null };
function oneDriveBase() {
  if (Date.now() - cached.at < 60_000) return cached.base;
  const found = new Set();
  try {
    for (const acct of fs.readdirSync(SETTINGS).filter((n) => n.startsWith('Business'))) {
      const dir = path.join(SETTINGS, acct);
      for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.ini'))) {
        const text = fs.readFileSync(path.join(dir, f), 'latin1');
        for (const m of text.matchAll(/"ODB"\s+\d+\s+"(https:\/\/[^"]+)"/g)) found.add(m[1].replace(/\/$/, ''));
      }
    }
  } catch {
    // OneDrive not installed or settings unreadable
  }
  cached = { at: Date.now(), base: found.size === 1 ? [...found][0] : null };
  return cached.base;
}

// The SharePoint URL for a file or folder inside a synced OneDrive for
// Business folder, or null when it isn't in one. `override` is config.shareBase.
export function shareUrl(abs, override) {
  if (!abs) return null;
  const rel = path.relative(CLOUD, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const [mount, ...rest] = rel.split(path.sep);
  if (!mount || !mount.startsWith('OneDrive-') || mount === 'OneDrive-Personal' || !rest.length) return null;
  const base = (override && String(override).replace(/\/$/, '')) || oneDriveBase();
  if (!base) return null;
  return `${base}/Documents/${rest.map(encodeURIComponent).join('/')}`;
}
