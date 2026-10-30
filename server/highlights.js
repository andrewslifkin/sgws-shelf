import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HIGHLIGHTS } from './paths.js';
import { idFor } from './scan.js';

// Highlights are private to this machine, like stars. Each is stored as the
// quoted text plus a little text either side, never as a position, so it
// still finds its place after the document is edited.
export const COLORS = ['yellow', 'green', 'blue', 'pink'];

const fileFor = (docFile) => path.join(HIGHLIGHTS, idFor(docFile) + '.json');
const clip = (v, n) => String(v ?? '').slice(0, n);

export function listHighlights(docFile) {
  try {
    const data = JSON.parse(fs.readFileSync(fileFor(docFile), 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function save(docFile, list) {
  const f = fileFor(docFile);
  if (!list.length) return fs.rmSync(f, { force: true });
  fs.writeFileSync(f, JSON.stringify(list, null, 2) + '\n');
}

// op: add | update | remove. Returns the document's full list afterwards.
export function changeHighlights(docFile, body) {
  const list = listHighlights(docFile);
  if (body.op === 'add') {
    const h = body.highlight || {};
    const exact = clip(h.exact, 2000).trim();
    if (!exact) throw new Error('Nothing to highlight.');
    list.push({
      id: crypto.randomBytes(4).toString('hex'),
      exact,
      prefix: clip(h.prefix, 80),
      suffix: clip(h.suffix, 80),
      color: COLORS.includes(h.color) ? h.color : 'yellow',
      note: clip(h.note, 2000).trim(),
      at: Date.now(),
    });
  } else if (body.op === 'update') {
    const h = list.find((x) => x.id === body.id);
    if (!h) throw new Error('That highlight no longer exists.');
    if (COLORS.includes(body.color)) h.color = body.color;
    if (typeof body.note === 'string') h.note = clip(body.note, 2000).trim();
  } else if (body.op === 'remove') {
    const i = list.findIndex((x) => x.id === body.id);
    if (i !== -1) list.splice(i, 1);
  } else {
    throw new Error('Unknown operation.');
  }
  save(docFile, list);
  return list;
}
