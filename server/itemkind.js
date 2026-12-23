// What kind of thing an item is, and what follows from that. One module owns
// the rules so the server and the UI can't disagree:
//
//   kind    the physical format: proto (html page or folder), images, video, docx
//   isDoc   the role: an html page read as a document, or any .docx
//
// `isDocument` runs at scan time and decides `isDoc` for html. `describe` runs
// when an item is presented and returns everything derived from it (labels,
// whether it can be edited, which type filter it falls under), so the UI reads
// fields and never re-derives them. `canEdit` is also what the document
// session checks before it touches a file.
import fs from 'node:fs';
import { readSidecar } from './sidecar.js';

// Is this html a written document rather than a prototype? Order: the type
// set in Shelf, then the `contentType` in a neighbouring <file>.meta.json, then
// a guess: few buttons and inputs, and no more script than text.
const CONTROLS = /<(button|input|select|textarea)\b|\sonclick=/gi;

export function looksLikeDocument(file) {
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

// `type` is the sidecar's `type` ('document' | 'prototype' | undefined);
// `file` is the html file itself.
export function isDocument(type, file) {
  if (type === 'document') return true;
  if (type === 'prototype') return false;
  const meta = readSidecar(file + '.meta.json');
  if (typeof meta.contentType === 'string') return meta.contentType === 'document';
  return looksLikeDocument(file);
}

const KIND_LABEL = { proto: 'Prototype', images: 'Image set', video: 'Video', docx: 'Document' };

// Only an html document can be edited or highlighted, and not a built
// prototype (it has no source to edit). A folder item (v1, v2, ...) takes its
// classification from its newest version, and that applies to every version.
export function canEdit(item) {
  return item.kind === 'proto' && !!item.isDoc && !item.build;
}

// The type chips are single-select: documents (html and docx) cut across kinds,
// prototypes are html that isn't one.
function filterType(item) {
  if (item.isDoc) return 'doc';
  return item.kind;
}

function bytes(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

function clock(s) {
  if (!Number.isFinite(s)) return '0:00';
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function badge(item) {
  if (item.kind === 'docx') return item.ext;
  if (item.kind === 'proto') return item.build ? 'BUILD' : 'HTML';
  if (item.kind === 'images') return `${(item.images[0] || '').split('.').pop().toUpperCase()} · ${item.images.length}`;
  const d = item.meta && item.meta.duration;
  return d ? `${item.ext} · ${clock(d)}` : item.ext;
}

function typeLine(item) {
  if (item.kind === 'proto') return item.build ? 'Prototype, built' : 'HTML prototype';
  if (item.kind === 'images') return `Image set · ${item.images.length} ${item.images[0].split('.').pop().toUpperCase()}`;
  if (item.kind === 'docx') return `Word document · ${item.ext}`;
  return `Video · ${item.ext}`;
}

function sizeLine(item) {
  if (item.kind === 'video' && item.meta?.width) return `${item.meta.width}×${item.meta.height} · ${bytes(item.size)}`;
  return `${bytes(item.size)}${item.files > 1 ? ` · ${item.files} files` : ''}`;
}

// What the item's thumbnail is: none (docx has nothing to render), ready (an
// image set shows its first image; others once captured), or the capture's
// progress: queued, capturing, failed.
function thumbState(item) {
  if (item.kind === 'docx') return 'none';
  if (item.kind === 'images') return 'ready';
  const s = item.thumb && item.thumb.status;
  return s === 'done' ? 'ready' : s || 'queued';
}

// Everything derived from an item's kind, to be spread onto the presented item.
export function describe(item) {
  return {
    canEdit: canEdit(item),
    filterType: filterType(item),
    kindLabel: item.isDoc ? 'Document' : KIND_LABEL[item.kind],
    badge: badge(item),
    typeLine: typeLine(item),
    sizeLine: sizeLine(item),
    thumbState: thumbState(item),
  };
}
