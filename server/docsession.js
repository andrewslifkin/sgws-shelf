// A document session: everything Shelf does to an html document while it is
// being viewed. That covers the pages it serves with a script added (reading
// with highlights, "Edit text"), the file edits and their backups, revert, and
// the per-machine highlights. A merged item's session targets one version's
// file, picked by tag. Callers pass the item and the version tag; nothing here
// knows about HTTP, and nothing outside needs to know which file is edited.
import fs from 'node:fs';
import path from 'node:path';
import { servedDir } from './scan.js';
import { listHighlights, changeHighlights } from './highlights.js';
import { patchDocument, injectEditor, injectHighlighter, backupFile, latestBackup, restoreBackup, EditError } from './editdoc.js';

// An EditError that carries the HTTP status to answer with.
export class SessionError extends EditError {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// The pages allowed to talk to the injected scripts (and to call the API):
// the Shelf UI itself, or the Vite dev server.
export const uiOrigins = (port) => [`http://localhost:${port}`, `http://127.0.0.1:${port}`, 'http://localhost:5173'];

const isDocument = (item) => item.kind === 'proto' && item.isDoc && !item.build;

// The html file a session applies to: the version on screen, if merged.
function targetFile(item, tag, cfg) {
  if (!isDocument(item)) throw new SessionError('Only documents can be edited.');
  const version = tag ? (item.versions || []).find((v) => v.tag === tag) : null;
  const served = servedDir(item, cfg, version ? version.tag : undefined);
  if (!served.dir) throw new SessionError('This document can’t be found.');
  const file = path.resolve(served.dir, served.entry);
  if (!file.startsWith(path.resolve(served.dir) + path.sep) || !fs.existsSync(file)) throw new SessionError('This document can’t be found.');
  return file;
}

// The document's index page with the session script added, for the root page
// of a document asked for with `?shelf-edit` or `?shelf-view`. Returns null
// when this request isn't one, and the caller serves the file as usual.
// Nothing is written to the file.
export function sessionPage(item, served, url, port) {
  if (url.pathname !== '/' || !isDocument(item)) return null;
  const mode = url.searchParams.has('shelf-edit') ? 'edit' : url.searchParams.has('shelf-view') ? 'view' : null;
  if (!mode) return null;
  const file = path.join(served.dir, served.entry);
  const origins = uiOrigins(port);
  const html = fs.readFileSync(file, 'utf8');
  return mode === 'edit' ? injectEditor(html, { origins, mtime: fs.statSync(file).mtimeMs }) : injectHighlighter(html, { origins });
}

export function editInfo(item, tag, cfg) {
  const b = latestBackup(targetFile(item, tag, cfg));
  return { backup: b ? { at: b.at } : null };
}

// Splice the edits into the file (after backing it up). Refuses if the file's
// mtime moved since the page loaded. Returns the counts; when either is
// non-zero the file changed and the caller should rescan.
export function saveEdits(item, body, cfg) {
  const file = targetFile(item, body.version, cfg);
  if (Math.abs(fs.statSync(file).mtimeMs - Number(body.mtime)) > 1) {
    throw new SessionError('This file changed on disk since you started editing (a sync, or another edit). Cancel and start again.', 409);
  }
  const patched = patchDocument(fs.readFileSync(file, 'utf8'), { edits: body.edits, deletes: body.deletes });
  if (!patched.edits && !patched.removed) return { edits: 0, removed: 0 };
  backupFile(file);
  fs.writeFileSync(file, patched.html);
  return { edits: patched.edits, removed: patched.removed };
}

export function revertEdit(item, tag, cfg) {
  restoreBackup(targetFile(item, tag, cfg));
}

export function documentHighlights(item, tag, cfg) {
  return listHighlights(targetFile(item, tag, cfg));
}

// body: { version, op: add | update | remove, ... }. Returns the full list.
export function changeDocumentHighlights(item, body, cfg) {
  const file = targetFile(item, body.version, cfg);
  try {
    return changeHighlights(file, body);
  } catch (err) {
    throw err instanceof EditError ? err : new SessionError(err.message);
  }
}
