# Shelf

A local library for the artifacts you and your team make: HTML prototypes, dashboards and reports, plus screenshots and recordings. It watches folders on your Mac, captures thumbnails in headless Chrome, and gives you a fast grid to browse, search and open them.

Everything stays on your machine. The server only listens on `127.0.0.1`, fonts are bundled, and nothing is sent anywhere.

> **Internal tool for SGWS teams.** No license is granted for use outside SGWS.

## Requirements

- macOS (Linux works, minus Reveal in Finder and the folder picker). Windows isn't supported.
- Node 22.13 or newer (`node -v`). Shelf uses Node's built-in SQLite, so older versions can't run it, and `npm install` stops with a clear message if yours is too old.
- Google Chrome, installed normally. Shelf drives it headless for thumbnails, so there's no separate browser download.

## Setup

```sh
git clone https://github.com/andrewslifkin/sgws-shelf.git
cd sgws-shelf
npm install
npm start
```

Open http://localhost:4100. Click **Try the examples** to see it working, or **Choose folder…** to add your own.

`npm install` only pulls packages from the npm registry. Nothing in it compiles native code or downloads binaries from GitHub.

### Updating

```sh
git pull
npm install
npm run build
npm run agent:install     # only if you use the launch agent; it restarts Shelf on the new code
```

Your folders, stars and thumbnails are untouched by an update.

### Keep it running

```sh
npm run build
npm run agent:install     # starts at login, restarts if it crashes
npm run agent:uninstall   # removes it
```

This writes a per-user launch agent to `~/Library/LaunchAgents/local.shelf.plist`. No admin rights needed. Logs go to `~/Library/Logs/Shelf.log`.

If your MDM blocks launch agents, run `npm run serve` in a terminal tab instead.

## Adding folders

Use **Watch a folder** in the sidebar. Paste a path or click Browse… for the macOS picker. Subfolders are scanned too.

**OneDrive and SharePoint.** Synced folders live under `~/Library/CloudStorage/`, for example:

```
~/Library/CloudStorage/OneDrive-YourCompany/Design/Prototypes
~/Library/CloudStorage/OneDrive-SharedLibraries-YourCompany/Design - Prototypes
```

Two things to know:

- Set the watched folder to **Always keep on this device** in Finder. Online-only files get downloaded as Shelf reads them, which makes the first scan slow.
- Changes teammates make arrive when OneDrive syncs them. If something looks stale, use **Rebuild and re-capture** in Settings.

Each teammate runs their own Shelf against the same synced folder. `shelf.json` files sync with the work, so titles, tags and notes match for everyone. Stars and thumbnails stay per machine.

## What becomes an artifact

| On disk | Artifact |
|---|---|
| A folder with `index.html` | HTML artifact, served live in the viewer |
| A folder with `package.json` and a `build` script | HTML artifact, built before capture if you turn building on (see below) |
| An `.html` file in a folder that has no `index.html` | One HTML artifact per file, served from its folder so relative assets load |
| Files named `name.html`, `name-v2.html`, `name-2.html` (or `name-v1.html` with `name-v2.html`) in one folder | One artifact with versions, newest number first (see Versions) |
| Images (png, jpg, webp, gif, avif) in one folder | One image set |
| A video (mp4, mov, webm, m4v) | One artifact per file |
| A Word file (`.docx`) | One Word artifact. There's no preview; open it or copy its link |

An HTML folder isn't searched any deeper. Folders named `v1/`, `v2/`… are separate artifacts; merge them yourself (see Versions). Ignore patterns (Settings) skip folders and files anywhere.

Shelf never changes an artifact. The only files it writes are `shelf.json` details next to your work.

## shelf.json

Optional. Without one, Shelf uses the folder name as the title and the first folder under the watched folder as the project. Editing details in the app writes this file for you.

```json
{
  "title": "Checkout v3",
  "project": "Storefront",
  "type": "prototype",
  "author": "Sam",
  "tags": ["cart", "mvp"],
  "notes": "New quantity stepper",
  "entry": "prototype.html",
  "capture": { "width": 390, "height": 844, "settle": 1500 }
}
```

- Folders: `shelf.json` inside the folder.
- Videos and single html files: `<file>.shelf.json` next to the file, e.g. `walkthrough.mp4.shelf.json`.
- `type` is what the artifact is: prototype, dashboard, report, deck, or any word you like.
- `entry` points at an html file other than `index.html`.
- `capture` overrides thumbnail settings for that item.

## Organizing

- **One artifact:** open it and edit Type, Project or Tags in the side panel. Each suggests values already in use.
- **Many artifacts:** tick the checkbox on a card (or row in list view). Shift-click extends from the last one you ticked. A bar appears to set a type or a project, reset a project to the folder name, or add or remove a tag on all of them. Esc clears the selection.
- **Filter by type:** the chips above the grid list the types in use, with counts. An HTML artifact with no type shows as "Artifact", and image sets, videos and Word files show as their format until you give them a type.
- **Filter by tag:** click a tag in the sidebar.
- **Rename a project:** hover it in the sidebar and click the pencil. The new name is written into `shelf.json` for every artifact in the project, so it changes for everyone on the shared folder, and a `shelf.json` is created where there wasn't one. Renaming to a name that already exists offers to merge.
- **Browse by folder:** the sidebar's Locations list shows the real folders your artifacts sit in, with counts. Click one, or click an artifact's Location in list view. It isn't affected by projects or tags. The full path is the tooltip.

A project you set overrides the one Shelf derives from the folder name, so you can regroup artifacts without moving files. To change a project for everyone, tick its artifacts and set a new project. Everything saves to `shelf.json`, so teammates see it too.

## Versions of the same work

Tick two or more HTML artifacts and use **Merge as versions** to fold them into one. The newest becomes the latest. Open the artifact to switch between versions, **Pin as latest** on another, or **Unmerge**. Details you'd set on any of the files are kept, and tags are combined. Merging writes a `group` id into each file's `shelf.json`, so teammates see the same grouping. Files must be in the same watched folder.

Files named like versions of each other group on their own: `deck.html` with `deck-2.html` and `deck-v3.html`, or `plan-v1.html` with `plan-v2.html`. The highest number is the latest, and the group is titled by the shared name. A bare number (`q3-2.html`) groups only when `q3.html` exists, and a lone `name-v2.html` stays on its own. **Unmerge** keeps the files apart afterwards by writing `"ungrouped": true` into their `shelf.json`; merging them again clears it.

## Build before capture

Off by default, because it runs code from your watched folders. Turn it on in Settings.

For a folder with a `package.json` build script, Shelf then runs `npm run build` in it, and serves the first of `dist/`, `build/` or `out/` that has an `index.html`. The command, output folders and timeout are in `config.json` (`build.command`, `build.outDirs`, `build.timeout`).

It only builds where `node_modules` already exists. Shelf never runs `npm install` for you. Build output and `shelf.json` are left out of change detection, so a build never triggers another capture.

Each HTML artifact is served from its own origin, `http://<id>.localhost:4100/`. Absolute asset paths from Vite and friends work, and localStorage stays separate per artifact. Chrome, Edge and Firefox resolve `*.localhost` on their own. If Safari won't open one, use Chrome.

## Where data lives

```
~/Library/Application Support/Shelf/
  config.json   watched folders and settings
  index.db      SQLite cache, safe to delete
  thumbs/       captured thumbnails
  logs/         build logs, one per item
```

Keep this out of OneDrive or iCloud. Thumbnails are copies of your work. Set `SHELF_HOME` to move it.

## Settings without the UI

`config.json` is plain JSON. A few things are only there:

- `port`, default 4100. `SHELF_PORT` also works.
- `chrome.executablePath` points at a specific Chrome or Chromium. `SHELF_CHROME` also works.
- `capture.scale`, default 1. 2 is sharper but makes files 4x bigger.
- `capture.width`, `capture.height`, `capture.settle` (ms to wait after the page goes quiet), `capture.quiet` (seconds a folder must stop changing before a re-capture) and `capture.timeout`. A single artifact can override these with `capture` in its `shelf.json`.

## Security

- The server binds to loopback only (`127.0.0.1` and `::1`).
- API calls must come from the Shelf UI itself. Other websites in your browser can't trigger actions, and DNS rebinding is blocked by a host check.
- Shelf never modifies an artifact; it only writes `shelf.json` details.
- Building is off until you turn it on. When it's on, it runs your project's own build script with your user's permissions, so only watch folders whose code you trust.

## Keyboard

| Key | Where | Does |
|---|---|---|
| ⌘K | anywhere | Quick find |
| ↵ / ⌘↵ / ⌘C | quick find | open / open in browser / copy path |
| J / K | viewer | next / previous artifact |
| ← → | image set | next / previous image |
| Space | video | play / pause |
| Esc | viewer | back to the grid |

## Development

```sh
npm run dev       # server, restarts on changes in server/
npm run dev:ui    # Vite on :5173 with hot reload, proxies /api to :4100
```

```sh
npm test          # starts a throwaway server and checks the API end to end; needs no Chrome
```

```
server/   Node: scanner, SQLite index, watcher, capture queue, API
ui/       React + Tailwind
test/     End-to-end checks (node:test)
examples/ Sample prototypes, images and a recording
scripts/  Launch agent installer
```

## Troubleshooting

- **"Could not start Chrome"**: install Google Chrome, or set `chrome.executablePath` in `config.json`.
- **A built project shows "building is turned off"**: turn on Build before capture in Settings.
- **A build fails**: open the build log from the card or the viewer. If it fails because it needs packages, run `npm install` in that folder yourself.
- **Port in use**: set `SHELF_PORT=4200` or change `port` in `config.json`.
- **Thumbnails say "Could not start Chrome"**: everything else still works. Install Chrome or set the path, then use Settings → Rebuild and re-capture.
- **`npm install` complains about the Node version**: update Node to 22.13 or newer.
- **Something looks out of date**: Settings → Rebuild and re-capture. The index is a cache. Your folders are the source of truth.
