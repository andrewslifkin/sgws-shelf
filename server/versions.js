// Which version of an item? Folder items (v1, v2, ...) and merged groups both
// carry `versions`, and `versions[0]` is the latest: the one the bare
// `<id>.localhost` host serves. Every caller that needs "this item at this
// tag" (serving, open, the document session, capture, presenting urls) asks
// here, so the rules live in one place:
//
//   - no tag means the latest version
//   - an unknown tag is an error, never a silent fallback to the latest
//   - tags are unique under `safeTag` (the form used in a host name), so an
//     exact match and a host match always agree
import fs from 'node:fs';
import path from 'node:path';

export class VersionError extends Error {
  constructor(message) {
    super(message);
    this.status = 404;
  }
}

// The tag as it appears in `<id>--<tag>.localhost`. Capped so the whole host
// label (10-char id, `--`, tag) stays under the 63 characters a hostname allows.
const MAX_TAG = 40;
export const safeTag = (tag) =>
  String(tag).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '').slice(0, MAX_TAG).replace(/-+$/, '') || 'version';

// Each prototype is served from its own origin. The bare host is the latest
// version; `--<tag>` picks another. `protoOrigin` builds the URL and
// `parseProtoHost` reads a Host header back; they are inverses.
export const protoOrigin = (id, tag, port) => `http://${id}${tag ? '--' + safeTag(tag) : ''}.localhost:${port}/`;

const PROTO_HOST = /^([a-f0-9]{10})(?:--([a-z0-9-]+))?\.localhost(?::\d+)?$/i;
export function parseProtoHost(host) {
  const m = PROTO_HOST.exec(String(host).toLowerCase());
  return m ? { id: m[1], tag: m[2] || null } : null;
}

// Hand out `tag`, or `tag-2`, `tag-3`... if another version already took its
// safe form. `taken` holds the safe forms handed out so far for one item.
export function claimTag(tag, taken) {
  let t = tag;
  // The base is shortened so the suffix survives safeTag's length cap.
  const base = String(tag).slice(0, MAX_TAG - 5);
  for (let n = 2; taken.has(safeTag(t)); n++) t = `${base}-${n}`;
  taken.add(safeTag(t));
  return t;
}

export const latestOf = (item) => (item.versions || [])[0] || null;

// The version `tag` names, or the latest when there is no tag. Null for an
// item with no versions and no tag. Throws for a tag nothing has.
export function versionOf(item, tag) {
  if (tag == null || tag === '') return latestOf(item);
  const v = (item.versions || []).find((x) => x.tag === tag);
  if (!v) throw new VersionError(`No version “${tag}”.`);
  return v;
}

// The version a host name's tag (already in safe form) points at, or null.
export const versionByHost = (item, hostTag) => (item.versions || []).find((v) => safeTag(v.tag) === hostTag) || null;

// The folder a prototype version is served from (its own folder, or the build
// output) and its entry file. `dir` is null when a build has no output yet.
export function servedDir(item, cfg, tag) {
  let dir = item.single ? path.dirname(item.path) : item.path;
  let build = item.build;
  let entry = item.entry;
  const v = versionOf(item, tag);
  if (v) {
    dir = v.dir;
    build = v.build;
    entry = v.entry || entry;
  }
  if (!build) return { dir, entry };
  for (const out of cfg.build.outDirs) {
    const candidate = path.join(dir, out);
    if (fs.existsSync(path.join(candidate, 'index.html'))) return { dir: candidate, entry: 'index.html' };
  }
  return { dir: null, entry };
}
