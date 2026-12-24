// The library view as plain functions: what is on screen for a set of filters,
// and the counts the sidebar shows. No React or DOM in here, so it runs (and is
// tested) on its own. `now` is passed in so "recent" is testable.

const DAY = 86400000;
export const RECENT_DAYS = 7;

export const isRecent = (item, now) => now - item.mtime < RECENT_DAYS * DAY;

// The one search rule, shared by the grid and ⌘K. Always a new array.
export function searchItems(items, q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return items.slice();
  return items.filter((i) => [i.title, i.project, i.author, i.rel, ...(i.tags || [])].some((f) => f && f.toLowerCase().includes(s)));
}

const SORTS = {
  modified: (a, b) => b.mtime - a.mtime,
  name: (a, b) => a.title.localeCompare(b.title),
  // Items with no project go last (the old '~' stand-in sorted them first under localeCompare).
  project: (a, b) => !a.project - !b.project || (a.project || '').localeCompare(b.project || '') || b.mtime - a.mtime,
};

// The types in use as { key, label, n }, most used first. The label is how the
// first artifact with that key spells it.
function typeChips(items) {
  const by = new Map();
  for (const i of items) {
    const t = by.get(i.typeKey) || { key: i.typeKey, label: i.typeLabel, n: 0 };
    t.n += 1;
    by.set(i.typeKey, t);
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}

// Browse: the items to show, in order (the same order drives J/K in the
// viewer), and the type chips with counts. Chip counts reflect every filter
// except the type chip itself.
export function filterLibrary(items, { scope = 'all', project = null, tag = null, location = null, type = 'all', q = '', sort = 'modified' }, now) {
  let pool = items;
  if (scope === 'starred') pool = pool.filter((i) => i.starred);
  if (scope === 'recent') pool = pool.filter((i) => isRecent(i, now));
  if (project) pool = pool.filter((i) => i.project === project);
  if (tag) pool = pool.filter((i) => (i.tags || []).includes(tag));
  if (location) pool = pool.filter((i) => i.locationDir === location);
  pool = searchItems(pool, q).sort(SORTS[sort] || SORTS.modified);
  // One chip per type in the whole library, most used first, so a chip never
  // vanishes because the other filters leave it empty. A saved chip whose type
  // is gone (an older version's "Documents") shows everything.
  const types = typeChips(items);
  const chip = types.some((c) => c.key === type) ? type : 'all';
  return {
    visible: chip === 'all' ? pool : pool.filter((i) => i.typeKey === chip),
    chips: [{ key: 'all', label: 'All', count: pool.length }, ...types.map((c) => ({ key: c.key, label: c.label, count: pool.filter((i) => i.typeKey === c.key).length }))],
  };
}

// Folders sorted by path so each is followed by its subfolders, and labelled
// relative to its nearest listed parent (the full path if it has none). Paths
// split on '/': Shelf is macOS-only.
export function nestLocations(list) {
  const sorted = [...list].sort((a, b) => a.dir.localeCompare(b.dir));
  const out = [];
  for (const l of sorted) {
    const parent = [...out].reverse().find((p) => l.dir.startsWith(p.dir + '/'));
    out.push({ ...l, level: parent ? parent.level + 1 : 0, label: (parent ? l.segments.slice(parent.segments.length) : l.segments).join(' / ') });
  }
  return out;
}

// Everything the sidebar counts, over the whole library.
export function libraryCounts(items, now) {
  const projects = {};
  const tags = {};
  const where = new Map();
  let recent = 0;
  let starred = 0;
  for (const i of items) {
    if (isRecent(i, now)) recent += 1;
    if (i.starred) starred += 1;
    if (i.project) projects[i.project] = (projects[i.project] || 0) + 1;
    for (const t of i.tags || []) tags[t] = (tags[t] || 0) + 1;
    const w = where.get(i.locationDir) || { dir: i.locationDir, segments: i.location, n: 0 };
    w.n += 1;
    where.set(i.locationDir, w);
  }
  return {
    total: items.length,
    recent,
    starred,
    projects: Object.entries(projects).sort((a, b) => a[0].localeCompare(b[0])),
    types: typeChips(items),
    tags: Object.entries(tags).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    locations: nestLocations([...where.values()]),
  };
}

// The ids of every artifact in a project: what a rename writes to.
export const idsInProject = (items, name) => items.filter((i) => i.project === name).map((i) => i.id);

// The title over the grid: the active project / tag / folder, else the scope.
export function libraryHeading(items, { scope = 'all', project = null, tag = null, location = null }) {
  const folder = location && items.find((i) => i.locationDir === location)?.location.join(' / ');
  return [project, tag && `#${tag}`, folder].filter(Boolean).join(' · ') || { all: 'All artifacts', recent: 'Recent', starred: 'Starred' }[scope];
}

// Selection. `order` is the ids on screen, in order. A plain click flips one
// id; a range click (shift) sets every id between `anchor` and `id` to the
// state `id` is about to have. With no usable anchor a range is a single flip.
// Always returns a new Set.
export function toggleSelection(selected, order, anchor, id, range = false) {
  const next = new Set(selected);
  const from = order.indexOf(anchor);
  const to = order.indexOf(id);
  if (range && from !== -1 && to !== -1) {
    const on = !selected.has(id);
    for (const k of order.slice(Math.min(from, to), Math.max(from, to) + 1)) on ? next.add(k) : next.delete(k);
  } else if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

// Selection only holds ids that are on screen. Returns the same Set when
// nothing was dropped, so React sees no change.
export function pruneSelection(selected, order) {
  const visible = new Set(order);
  const next = new Set([...selected].filter((id) => visible.has(id)));
  return next.size === selected.size ? selected : next;
}
