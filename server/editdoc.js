import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKUPS } from './paths.js';
import { idFor } from './ids.js';
import { patchDocument, EditError } from './patchdoc.js';

export { patchDocument, EditError };

// Script injection and backups for html documents. The pure splicing lives in patchdoc.js.

const KEEP_BACKUPS = 10;

// ---------- scripts added to a page only while Shelf is showing it ----------
const here = path.dirname(fileURLToPath(import.meta.url));
const EDITOR = fs.readFileSync(path.join(here, 'editor-client.js'), 'utf8');
const HIGHLIGHTER = fs.readFileSync(path.join(here, 'highlighter-client.js'), 'utf8');

function inject(html, globalName, config, source) {
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  // Goes right before </body> with no added whitespace, so text positions are unchanged.
  const tag = `<script data-shelf-ui>window.${globalName}=${json}</script><script data-shelf-ui>${source.replace(/<\/script/gi, '<\\/script')}</script>`;
  const at = html.search(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i);
  return at === -1 ? html + tag : html.slice(0, at) + tag + html.slice(at);
}

export const injectEditor = (html, config) => inject(html, '__SHELF_EDIT__', config, EDITOR);
export const injectHighlighter = (html, config) => inject(html, '__SHELF_HL__', config, HIGHLIGHTER);

// ---------- backups: kept in Shelf's data folder, not next to your work ----------
const backupDir = (file) => path.join(BACKUPS, idFor(file));

export function backupFile(file) {
  const dir = backupDir(file);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(file, path.join(dir, `${Date.now()}.html`));
  const all = fs.readdirSync(dir).sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) fs.unlinkSync(path.join(dir, old));
}

export function latestBackup(file) {
  const dir = backupDir(file);
  try {
    const name = fs.readdirSync(dir).filter((n) => n.endsWith('.html')).sort().pop();
    return name ? { path: path.join(dir, name), at: Number(name.replace('.html', '')) } : null;
  } catch {
    return null;
  }
}

export function restoreBackup(file) {
  const b = latestBackup(file);
  if (!b) throw new EditError('There’s nothing to revert.');
  fs.copyFileSync(b.path, file);
  fs.unlinkSync(b.path);
}
