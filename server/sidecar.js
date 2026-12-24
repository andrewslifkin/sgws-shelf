// The sidecar: the shelf.json (or <file>.shelf.json) next to an item. It is the
// source of truth for titles, tags, notes, and version groups, so everything
// about its format lives here: where it sits, how it is read and normalized,
// how a patch is applied, and the merge / pin / unmerge rules for version groups.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class SidecarError extends Error {}

const MAX_TYPE = 40;

// Tolerant JSON read: a missing or broken file is "nothing set". Also used for
// other small metadata files (package.json, .meta.json).
export function readSidecar(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

// Videos, documents and single html files are files, so their sidecar sits next to them.
export function sidecarFor(kind, abs, single = false) {
  return kind === 'video' || kind === 'docx' || single ? abs + '.shelf.json' : path.join(abs, 'shelf.json');
}

// The file name shown to the user ("Details save to ...").
export function sidecarName(item) {
  return path.basename(sidecarFor(item.kind, item.path, item.single));
}

// The fields of a sidecar as the scan uses them. Defaults (a title from the
// file name, a project from the folder) are the scan's business, so unset
// fields come back null here.
export function parseSidecar(sc) {
  return {
    title: sc.title || null,
    project: sc.project || null,
    author: sc.author || null,
    tags: Array.isArray(sc.tags) ? sc.tags.map(String) : [],
    notes: typeof sc.notes === 'string' ? sc.notes : '',
    capture: sc.capture && typeof sc.capture === 'object' ? sc.capture : {},
    titled: typeof sc.title === 'string' && sc.title.trim() !== '',
    type: typeof sc.type === 'string' && sc.type.trim() ? sc.type.trim() : null,
    group: typeof sc.group === 'string' && sc.group ? sc.group : null,
    latest: sc.latest === true,
    ungrouped: sc.ungrouped === true,
  };
}

// Apply a patch and write it back. `tags` replaces the list; `addTags` /
// `removeTags` change it relative to what the item already has (bulk edits).
export function writeSidecar(item, patch) {
  const file = sidecarFor(item.kind, item.path, item.single);
  const current = readSidecar(file);
  const next = { ...current };
  if ('type' in patch && typeof patch.type === 'string' && patch.type.trim().length > MAX_TYPE) {
    throw new SidecarError(`A type can be at most ${MAX_TYPE} characters.`);
  }
  for (const key of ['title', 'project', 'author', 'notes', 'entry', 'version', 'group', 'latest', 'ungrouped', 'type']) {
    if (key in patch) {
      const v = typeof patch[key] === 'string' ? patch[key].trim() : patch[key];
      if (v === '' || v === null || v === false) delete next[key];
      else next[key] = v;
    }
  }
  const clean = (list) => [...new Set(list.map((t) => String(t).trim()).filter(Boolean))];
  let tags = Array.isArray(patch.tags) ? clean(patch.tags) : Array.isArray(current.tags) ? clean(current.tags) : [];
  if (Array.isArray(patch.addTags)) tags = clean([...tags, ...patch.addTags]);
  if (Array.isArray(patch.removeTags)) {
    const drop = new Set(clean(patch.removeTags));
    tags = tags.filter((t) => !drop.has(t));
  }
  if (Array.isArray(patch.tags) || Array.isArray(patch.addTags) || Array.isArray(patch.removeTags)) {
    if (tags.length) next.tags = tags;
    else delete next.tags;
  }
  // Don't create an empty sidecar just to say "nothing to remember".
  if (!Object.keys(next).length && !fs.existsSync(file)) return;
  fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
}

// The files behind an item as version members: a plain prototype is one, a
// merged item is each of its versions.
function membersOf(item) {
  if (item.kind !== 'proto') return null;
  if (item.group) return item.versions.map((v) => ({ kind: 'proto', path: v.path, single: v.single, mtime: v.mtime, tag: v.tag }));
  return [{ kind: 'proto', path: item.path, single: !!item.single, mtime: item.mtime }];
}

// Merge prototypes into one version group (joining an existing group if one of
// them is already in it). Returns the group id; the caller rescans the root.
export function mergeItems(picked) {
  if (picked.length < 2 || picked.some((i) => !i)) throw new SidecarError('Pick at least two artifacts to merge.');
  if (picked.some((i) => !membersOf(i))) throw new SidecarError('Only prototypes can be merged.');
  if (new Set(picked.map((i) => i.root)).size > 1) throw new SidecarError('Artifacts must come from the same watched folder.');
  const members = picked.flatMap(membersOf);
  const group = picked.find((i) => i.group)?.group || crypto.randomBytes(5).toString('hex');
  const newest = members.reduce((a, b) => (b.mtime > a.mtime ? b : a));
  // Pin the newest now so the order doesn't hinge on file times that sync can reset.
  // Keep what you've set on any of them. The pinned file's own values win, then the
  // next newest's; tags from every file are combined.
  const read = (m) => readSidecar(sidecarFor('proto', m.path, m.single));
  const others = members.filter((m) => m !== newest).sort((a, b) => b.mtime - a.mtime);
  const mine = read(newest);
  const keep = {};
  for (const key of ['title', 'project', 'author', 'notes']) {
    if (typeof mine[key] === 'string' && mine[key].trim()) continue;
    const donor = others.map(read).find((sc) => typeof sc[key] === 'string' && sc[key].trim());
    if (donor) keep[key] = donor[key];
  }
  const tags = others.flatMap((m) => (Array.isArray(read(m).tags) ? read(m).tags : []));
  if (tags.length) keep.addTags = tags;
  for (const mem of members) writeSidecar(mem, mem === newest ? { group, latest: true, ungrouped: false, ...keep } : { group, latest: false, ungrouped: false });
  return group;
}

// Change a merged item's versions: `unmerge` ungroups every member, `pin` makes
// the version with the given tag the latest. The caller rescans the root.
export function changeVersions(item, op, tag) {
  if (!item.group) throw new SidecarError('This artifact isn’t a merged group.');
  const members = membersOf(item);
  if (op === 'unmerge') {
    // `ungrouped` keeps files named like versions of one another (name.html,
    // name-v2.html) from being grouped again on the next scan.
    for (const mem of members) writeSidecar(mem, { group: null, latest: false, ungrouped: true });
  } else if (op === 'pin') {
    const pick = members.find((mem) => mem.tag === tag);
    if (!pick) throw new SidecarError('No such version.');
    // Writing the group id too turns a group found by file name into a saved
    // one; its id (and star) are unchanged because the id comes from the group.
    for (const mem of members) writeSidecar(mem, { group: item.group, latest: mem === pick });
  } else {
    throw new SidecarError('Unknown operation.');
  }
}
