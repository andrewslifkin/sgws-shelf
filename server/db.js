import { DatabaseSync } from 'node:sqlite';
import { DB_FILE } from './paths.js';

// The index is a cache. Folders and shelf.json files are the source of truth,
// so deleting index.db is always safe: the next scan rebuilds it.
const db = new DatabaseSync(DB_FILE);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    root TEXT NOT NULL,
    sig TEXT NOT NULL,
    data TEXT NOT NULL,
    thumb_status TEXT NOT NULL DEFAULT 'queued',
    thumb_error TEXT,
    thumb_at INTEGER,
    meta TEXT
  );
  CREATE TABLE IF NOT EXISTS stars (id TEXT PRIMARY KEY, at INTEGER);
`);

const q = {
  all: db.prepare('SELECT * FROM items'),
  byRoot: db.prepare('SELECT id, sig FROM items WHERE root = ?'),
  get: db.prepare('SELECT * FROM items WHERE id = ?'),
  insert: db.prepare(`INSERT INTO items (id, root, sig, data, thumb_status) VALUES (?, ?, ?, ?, 'queued')`),
  updateData: db.prepare('UPDATE items SET root = ?, data = ? WHERE id = ?'),
  updateChanged: db.prepare(`UPDATE items SET root = ?, sig = ?, data = ?, thumb_status = 'queued', thumb_error = NULL WHERE id = ?`),
  remove: db.prepare('DELETE FROM items WHERE id = ?'),
  removeRoot: db.prepare('DELETE FROM items WHERE root = ?'),
  thumb: db.prepare('UPDATE items SET thumb_status = ?, thumb_error = ?, thumb_at = ? WHERE id = ?'),
  meta: db.prepare('UPDATE items SET meta = ? WHERE id = ?'),
  stars: db.prepare('SELECT id FROM stars'),
  isStarred: db.prepare('SELECT 1 FROM stars WHERE id = ?'),
  star: db.prepare('INSERT OR IGNORE INTO stars (id, at) VALUES (?, ?)'),
  unstar: db.prepare('DELETE FROM stars WHERE id = ?'),
  pending: db.prepare(`SELECT id FROM items WHERE thumb_status IN ('queued', 'capturing')`),
};

function row(r) {
  if (!r) return null;
  return {
    ...JSON.parse(r.data),
    thumb: { status: r.thumb_status, error: r.thumb_error, at: r.thumb_at },
    meta: r.meta ? JSON.parse(r.meta) : {},
  };
}

export function allItems() {
  const stars = new Set(q.stars.all().map((s) => s.id));
  return q.all.all().map((r) => ({ ...row(r), starred: stars.has(r.id) }));
}

export function getItem(id) {
  const item = row(q.get.get(id));
  if (!item) return null;
  item.starred = !!q.isStarred.get(id);
  return item;
}

// Replace everything indexed under one watched folder. Returns ids whose
// content changed (or are new) and need a fresh thumbnail. An id belongs to the
// first root that indexed it: when two watched folders overlap, the other root
// leaves it alone instead of taking it back and re-capturing it on every scan.
export function syncRoot(root, items) {
  const existing = new Map(q.byRoot.all(root).map((r) => [r.id, r.sig]));
  const changed = [];
  db.exec('BEGIN');
  try {
    for (const item of items) {
      const data = JSON.stringify(item);
      if (!existing.has(item.id)) {
        if (q.get.get(item.id)) continue; // another root owns it
        q.insert.run(item.id, root, item.sig, data);
        changed.push(item.id);
      } else if (existing.get(item.id) !== item.sig) {
        q.updateChanged.run(root, item.sig, data, item.id);
        changed.push(item.id);
      } else {
        q.updateData.run(root, data, item.id);
      }
      existing.delete(item.id);
    }
    for (const id of existing.keys()) q.remove.run(id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return changed;
}

export function forgetRoot(root) {
  q.removeRoot.run(root);
}

export function setThumb(id, status, error = null) {
  q.thumb.run(status, error, status === 'done' ? Date.now() : null, id);
}

export function setMeta(id, meta) {
  q.meta.run(JSON.stringify(meta), id);
}

export function setStar(id, on) {
  if (on) q.star.run(id, Date.now());
  else q.unstar.run(id);
}

export function pendingIds() {
  return q.pending.all().map((r) => r.id);
}
