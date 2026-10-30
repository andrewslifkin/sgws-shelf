import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { BACKUPS } from './paths.js';
import { idFor } from './scan.js';

// Text edits and block removals for html documents. The file is never
// re-serialized: each change is spliced into the original source at the
// offsets parse5 reports, so everything else stays byte for byte as it was.

const KEEP_BACKUPS = 10;
const RAW_PARENTS = new Set(['script', 'style', 'noscript', 'textarea', 'title']);
const DELETABLE = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'tr', 'dt', 'dd', 'figure', 'figcaption']);

export class EditError extends Error {}

// Text nodes and elements in document order: the same order the browser's
// tree walker sees, which is how the editor's indexes map back to the source.
function walk(html) {
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const texts = [];
  const elements = [];
  const visit = (node) => {
    if (node.nodeName === '#text') texts.push(node);
    else if (node.tagName) elements.push(node);
    for (const child of node.childNodes || []) visit(child);
  };
  visit(doc);
  return { texts, elements };
}

function textOf(node) {
  let out = '';
  for (const child of node.childNodes || []) out += child.nodeName === '#text' ? child.value : textOf(child);
  return out;
}

const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');

// A removed block that sits on its own lines takes those lines with it.
function wholeLines(html, start, end) {
  let s = start;
  while (s > 0 && (html[s - 1] === ' ' || html[s - 1] === '\t')) s--;
  let e = end;
  while (e < html.length && (html[e] === ' ' || html[e] === '\t')) e++;
  const startsLine = s === 0 || html[s - 1] === '\n';
  const endsLine = e >= html.length || html[e] === '\n' || (html[e] === '\r' && html[e + 1] === '\n');
  if (!startsLine || !endsLine) return [start, end];
  if (html[e] === '\r') e++;
  if (html[e] === '\n') e++;
  return [s, e];
}

// edits:   [{ index, original, text }]  replace one text node's text
// deletes: [{ index, tag, text }]       remove one element and its contents
// Throws EditError rather than guess when anything doesn't line up.
export function patchDocument(html, { edits = [], deletes = [] }) {
  const { texts, elements } = walk(html);
  const ops = [];

  for (const d of deletes) {
    const el = elements[d.index];
    if (!el || el.tagName !== d.tag || !DELETABLE.has(el.tagName)) throw new EditError('A removed block doesn’t match the file. Reload and try again.');
    const loc = el.sourceCodeLocation;
    if (!loc || !loc.endTag) throw new EditError(`Can’t tell where a <${el.tagName}> ends in the file, so it wasn’t removed.`);
    if (textOf(el) !== d.text) throw new EditError('A removed block doesn’t match the file. Reload and try again.');
    ops.push({ start: loc.startOffset, end: loc.endOffset, text: '', remove: true });
  }
  for (const e of edits) {
    const node = texts[e.index];
    if (!node || node.value !== e.original) throw new EditError('Edited text doesn’t match the file. Reload and try again.');
    const parent = node.parentNode && node.parentNode.tagName;
    if (RAW_PARENTS.has(parent)) throw new EditError(`Text inside <${parent}> can’t be edited here.`);
    const loc = node.sourceCodeLocation;
    if (!loc) throw new EditError('Couldn’t find that text in the file.');
    ops.push({ start: loc.startOffset, end: loc.endOffset, text: escapeText(String(e.text)) });
  }

  // Edits inside a removed block are moot, and a removed block inside another is too.
  const live = ops.filter((o, i) => !ops.some((r, j) => j !== i && r.remove && r.start <= o.start && o.end <= r.end && (r.start !== o.start || r.end !== o.end || j < i)));
  live.sort((a, b) => a.start - b.start || a.end - b.end);

  for (const op of live) {
    if (!op.remove) continue;
    const [s, e] = wholeLines(html, op.start, op.end);
    if (!live.some((o) => o !== op && o.start < e && o.end > s && (o.start < op.start || o.end > op.end))) {
      op.start = s;
      op.end = e;
    }
  }
  for (let i = 1; i < live.length; i++) {
    if (live[i].start < live[i - 1].end) throw new EditError('Two changes overlap in the file, so nothing was saved.');
  }

  let out = html;
  for (const op of [...live].sort((a, b) => b.start - a.start)) out = out.slice(0, op.start) + op.text + out.slice(op.end);
  return { html: out, edits: live.filter((o) => !o.remove).length, removed: live.filter((o) => o.remove).length };
}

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
