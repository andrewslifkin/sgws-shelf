// What kind of thing an artifact is, and what follows from that. One module
// owns the rules so the server and the UI can't disagree:
//
//   kind    the physical format: proto (html page or folder), images, video, docx
//
// `describe` runs when an artifact is presented and returns everything derived
// from its kind (labels, badge, size, thumbnail state), so the UI reads fields
// and never re-derives them. What an artifact is called by its author
// (prototype, dashboard...) is its `type`: free text from shelf.json, never
// guessed from content. `describe` turns it into `typeKey` (what a filter
// matches) and `typeLabel` (what is shown).

const KIND_LABEL = { proto: 'HTML', images: 'Image set', video: 'Video', docx: 'Word file' };

// The type chip an artifact falls under: the type its author set, else a
// default by kind (an unset html page is just an "Artifact"). The key is
// case-insensitive so "Dashboard" and "dashboard" are one chip.
function typeOf(item) {
  const set = typeof item.type === 'string' ? item.type.trim() : '';
  const label = set ? set[0].toUpperCase() + set.slice(1) : item.kind === 'proto' ? 'Artifact' : KIND_LABEL[item.kind];
  return { typeKey: label.toLowerCase(), typeLabel: label };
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
  if (item.kind === 'proto') return item.build ? 'Built HTML project' : 'HTML page';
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
    ...typeOf(item),
    kindLabel: KIND_LABEL[item.kind],
    badge: badge(item),
    typeLine: typeLine(item),
    sizeLine: sizeLine(item),
    thumbState: thumbState(item),
  };
}
