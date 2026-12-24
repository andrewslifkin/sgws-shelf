# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Shelf is a local-only library app for browsing artifacts (HTML prototypes, dashboards and reports, screenshots, recordings) from watched folders. "Artifact" is the word in the UI and docs; the code says `item` (see `GLOSSARY.md`). A Node server (no framework, plain `node:http`) scans folders, indexes them in SQLite, captures thumbnails in headless Chrome, and serves a React UI. See `README.md` for user-facing behavior (artifact detection rules, `shelf.json` schema, OneDrive notes).

## Commands

Requires Node >= 22.13 (uses built-in `node:sqlite`) and a normal Google Chrome install (Playwright drives it via `playwright-core`; no browser download).

```sh
npm install
npm start          # vite build + serve on http://localhost:4100
npm run serve      # serve only (needs dist/ already built)
npm run dev        # server with restart on changes in server/
npm run dev:ui     # Vite on :5173 with HMR, proxies /api to :4100 (run `dev` alongside it)
npm run build      # UI -> dist/
npm run agent:install / agent:uninstall   # macOS launch agent
```

`npm test` runs `test/shelf.test.js` (node:test) against a real server on a throwaway `SHELF_HOME` and port, with Chrome pointed at a missing path so it needs no browser. There is no linter or formatter. Set `SHELF_HOME` to a temp dir to run against throwaway state instead of `~/Library/Application Support/Shelf`; `SHELF_PORT` and `SHELF_CHROME` override port and Chrome path.

## Architecture

**Data flow:** watched folders → `scan.js` (pure scan into item objects) → `db.js` (`syncRoot` diffs by a content signature) → changed ids go to `capture.js` queue → Playwright thumbnail → `index.js` API → UI. The SQLite `index.db` is a disposable cache; folders and `shelf.json` sidecars are the source of truth. Only stars and thumbnails are per-machine state.

- `server/index.js` — HTTP server, API routes, SSE broadcast (coalesced 150ms), and the loopback/host/origin guard (`allowed()`). Requires header `x-shelf: 1` on non-GET API calls; the UI's `request()` in `ui/src/lib.js` sets it. API handlers are one big `api()` function dispatching on `method` + path parts.
- `server/settings.js` — `validateSettings(patch)`: the settings a PUT may contain and their types. `library.applySettings` runs it, saves all-or-nothing, and rescans + re-watches only when `ignore` or `build.outDirs` changed. `addFolder` / `removeFolder` do the same for watched folders. Problems are `LibraryError` (carries the status; `index.js`'s `readBody` throws a `BodyError` subclass: 400 invalid JSON, 413 over 1 MB).
- `server/db.js` — the SQLite index. `syncRoot(root, items)` diffs by `sig` and returns the ids needing a new thumbnail; an id belongs to the first root that indexed it (overlapping roots leave it alone, so nothing is re-captured on every scan), and `addFolder` refuses a folder that contains or sits inside a watched one. Tested in `test/db.test.js` (sets `SHELF_HOME` before importing).
- `server/library.js` — orchestrates scan + chokidar watcher. Watch events are debounced per root (`capture.quiet` seconds) before `rescan`.
- `server/itemkind.js` — what kind of item this is and what follows from it (see `GLOSSARY.md`). Nothing is guessed from an html page's content. `type` is free text from `shelf.json`; `describe(item)` turns it (or a default by kind: "Artifact" for html) into `typeKey` (lowercase, what the chips filter on) and `typeLabel`. `describe(item)` is spread onto the item in `present()` (`typeKey`, `typeLabel`, `kindLabel`, `badge`, `typeLine`, `sizeLine`, `thumbState`; `present()` sets `thumbUrl` only when it is `ready`). The UI reads these and never re-derives them; the type chips are built from the types in use (`typeChips` in `view.js`).
- `server/versions.js` — which version of an item: `versionOf(item, tag)` (no tag = latest, unknown tag throws `VersionError`, answered as 404), `versionByHost` (the `<id>--<tag>` host form), `latestOf` (`versions[0]`, served at the bare host) and `servedDir(item, cfg, tag)` (what directory gets served: build output vs source). `protoOrigin(id, tag, port)` / `parseProtoHost(host)` build and read the per-prototype origin (inverses; `safeTag` is capped at 40 chars so the host label stays a valid hostname). `claimTag` keeps tags unique under `safeTag` where versions are made (`scanRoot`, `collapseGroups`; a group found by file name is `auto:<folder>/<name>`). Serving, `/open`, capture and `present()` all go through it; the UI's counterpart is `versionFor` in `lib.js`.
- `server/ids.js` — `idFor(path)` and `groupIdFor(group)`, the only places item ids are derived (the scanner and the merge route both use `groupIdFor`).
- `server/scan.js` — item detection (proto / images / video / docx; sibling `v1/`, `v2/` folders are separate items), ignore patterns (picomatch), each item's `sig` (the contract with `db.syncRoot`: a changed sig re-captures the thumbnail, so its formats are pinned in `test/scan.test.js`; a merged group's sig covers every member), and `fingerprint()`, which excludes `shelf.json` and build-output dirs so edits to details or builds never re-trigger capture. `autoGroup` (before `collapseGroups`) gives single html files named like versions of one another (`name`, `name-v2`, `name-2`, `name-v1`+`name-v2`) a shared `auto:` group id; `ungrouped: true` in a sidecar opts a file out. A loose `.html` in a folder with no `index.html` becomes its own `proto` item with `single: true`: `path` is the file itself, it is served from the parent folder, and its sidecar is `<file>.shelf.json` (`sidecarFor(kind, abs, single)`), so code that treats `item.path` as a directory must check `item.single`.
- `server/sidecar.js` — owns the sidecar format: where the file sits per kind (`sidecarFor`), tolerant read, `parseSidecar` (what scan uses), `writeSidecar` (patch + tag semantics), and the version-group rules (`mergeItems`, `changeVersions`; pinned file keeps details, tags combine). Throws `SidecarError` (answered as 400). `present()` adds `sidecarName` so the UI never derives the filename.
- `server/build.js` — `runBuild(dir, {command, timeout}, logPath)`: runs a project's build in its own process group (a timeout kills the whole tree, not just the shell), refuses a folder without `node_modules`, and rejects with user-facing messages. Config-free, tested with `node -e` in `test/build.test.js`.
- `server/capture.js` — serial capture queue; calls `runBuild` (never installs), then screenshots via headless Chrome. Per-item build logs go to `logs/`.
- `server/serve.js` — static file serving with range support, used for both the UI (`dist/`) and prototypes.
- `server/config.js` / `paths.js` — `config.json` and data-dir locations.

**Per-prototype origins:** each prototype is served at `http://<id>.localhost:<port>/` (versions: `<id>--<tag>.localhost`), matched by `PROTO_HOST` in `index.js` *before* API/UI routing. This is what makes absolute asset paths and per-prototype localStorage work. Item ids are the first 10 hex chars of sha1 of the absolute path, so moving a folder changes its id (and loses its star).

**Merged versions:** prototypes whose sidecars share a `group` id collapse in `collapseGroups` (`scan.js`) into one item, id derived from the group so its star survives. `versions` are the member files (pinned `latest: true` first, then newest-first); each carries `path`/`single`/`entry`, and `servedDir` serves from the version's own entry. `POST /api/items/merge` writes `group` + `latest` to every member's sidecar (pinning the newest), and `POST /api/items/:id/versions` pins or unmerges. Groups are per watched root.

**Editing metadata** writes `shelf.json` (or `<file>.shelf.json` for videos) via `writeSidecar` in `sidecar.js`, then rescans the root; the index is never the write target for titles/tags/notes. `POST /api/items/bulk` applies `project` / `type` / `addTags` / `removeTags` to many items through the same `writeSidecar`, rescanning each root once; the UI side is `BulkBar.jsx` plus selection state in `App.jsx`. Renaming a project is that same bulk write of `project` over `idsInProject` (`view.js`), so it lands in every artifact's `shelf.json`; a project's name comes only from `shelf.json` or the folder, with no per-machine alias. Pinning a version of an `auto:` group saves the group id into the members' sidecars, and unmerging writes `ungrouped: true` so they aren't regrouped. `present()` also adds `locationDir` (the item's parent folder, the filter key) and `location` (root name plus folders below it, for display); the Locations filter and sidebar nesting live in `App.jsx` (`nestLocations`).

**UI (`ui/`)** — React 19 + Tailwind v4 via Vite (`root: 'ui'`, output `../dist`). `lib.js` holds the `api` client, `useLibrary` (fetches `/api/state` once, refetches on SSE events), hash routing, and prefs. `view.js` is the library view as pure functions (`filterLibrary`, `searchItems`, `libraryCounts`, `nestLocations`, `libraryHeading`, and the selection rules `toggleSelection` / `pruneSelection`; `now` is passed in), used by `App`, `Sidebar` and `Palette` so the grid and ⌘K share one search rule, and tested in `test/view.test.js`. Views: `Browse` (grid), `Viewer`, `Palette` (⌘K), `Settings`, `FirstRun`, `Sidebar`. Fonts are bundled in `ui/fonts` (nothing loads from the network).

## Constraints to preserve

- Shelf never modifies an artifact's own file: it writes only `shelf.json` sidecars and never injects scripts into served pages. See `docs/adr/0001-shelf-never-modifies-artifacts.md` before adding anything that edits or annotates artifact content.
- Server binds only to `127.0.0.1` / `::1`; the host and origin checks in `allowed()` exist to block DNS rebinding and cross-site calls. Don't loosen them.
- Shelf must never run `npm install` in a user's folder.
- Packages are plain ESM (`"type": "module"`); server code uses no TypeScript or build step.
