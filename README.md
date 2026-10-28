# Shelf

A local library for the prototypes, screenshots and recordings you and your team make. It watches folders on your Mac, captures thumbnails in headless Chrome, and gives you a fast grid to browse, search and open them.

Everything stays on your machine. The server only listens on `127.0.0.1`, fonts are bundled, and nothing is sent anywhere.

## Requirements

- macOS (Linux works, minus Reveal in Finder and the folder picker)
- Node 22.13 or newer (`node -v`)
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

## What becomes an item

| On disk | Item |
|---|---|
| A folder with `index.html` | Prototype, served live in the viewer |
| A folder with `package.json` and a `build` script | Prototype, built before capture (see below) |
| An `.html` file in a folder that has no `index.html` | One prototype per file, served from its folder so relative assets load |
| Sibling folders `v1/`, `v2/`… under one parent | One prototype with versions, newest first |
| Images (png, jpg, webp, gif, avif) in one folder | One image set |
| A video (mp4, mov, webm, m4v) | One item per file |

A prototype folder isn't searched any deeper. Ignore patterns (Settings) skip folders and files anywhere.

## shelf.json

Optional. Without one, Shelf uses the folder name as the title and the first folder under the watched folder as the project. Editing details in the app writes this file for you.

```json
{
  "title": "Checkout v3",
  "project": "Storefront",
  "author": "Andrew",
  "tags": ["cart", "mvp"],
  "notes": "New quantity stepper",
  "entry": "prototype.html",
  "version": "v3",
  "capture": { "width": 390, "height": 844, "settle": 1500 }
}
```

- Folder items: `shelf.json` inside the folder.
- Videos and single html files: `<file>.shelf.json` next to the file, e.g. `walkthrough.mp4.shelf.json`.
- `entry` points at an html file other than `index.html`.
- `version` in a version folder's `shelf.json` overrides the folder name.
- `capture` overrides thumbnail settings for that item.

## Organizing

- **One item:** open it and edit Project or Tags in the side panel. Both suggest values already in use.
- **Many items:** tick the checkbox on a card (or row in list view). Shift-click extends from the last one you ticked. A bar appears to set a project, reset it to the folder name, or add or remove a tag on all of them. Esc clears the selection.
- **Filter by tag:** click a tag in the sidebar.
- **Browse by folder:** the sidebar's Locations list shows the real folders your items sit in, with counts. Click one, or click an item's Location in list view. It isn't affected by projects, tags or renames. The full path is the tooltip.
- **Rename a project:** hover it in the sidebar and click the pencil. Renaming to a name that already exists offers to merge. This is an alias kept in `config.json` on your Mac (`projectAliases`), so no files change, new files in the same folder show under the new name, and teammates still see the original. Rename it back to remove the alias.

A project you set overrides the one Shelf derives from the folder name, so you can regroup items without moving files. Everything saves to `shelf.json`, so teammates see it too.

## Build before capture

For a folder with a `package.json` build script, Shelf runs `npm run build` in it, then serves the first of `dist/`, `build/` or `out/` that has an `index.html`. The command, output folders and timeout are in Settings.

It only builds where `node_modules` already exists. Shelf never runs `npm install` for you. Build output and `shelf.json` are left out of change detection, so a build never triggers another capture.

Each prototype is served from its own origin, `http://<id>.localhost:4100/`. Absolute asset paths from Vite and friends work, and localStorage stays separate per prototype. Chrome, Edge and Firefox resolve `*.localhost` on their own. If Safari won't open one, use Chrome.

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

## Security

- The server binds to loopback only (`127.0.0.1` and `::1`).
- API calls must come from the Shelf UI itself. Other websites in your browser can't trigger actions, and DNS rebinding is blocked by a host check.
- Builds run your project's own build script with your user's permissions. Only watch folders whose code you trust.

## Keyboard

| Key | Where | Does |
|---|---|---|
| ⌘K | anywhere | Quick find |
| ↵ / ⌘↵ / ⌘C | quick find | open / open in browser / copy path |
| J / K | viewer | next / previous item |
| ← → | image set | next / previous image |
| Space | video | play / pause |
| Esc | viewer | back to the grid |

## Development

```sh
npm run dev       # server, restarts on changes in server/
npm run dev:ui    # Vite on :5173 with hot reload, proxies /api to :4100
```

```
server/   Node: scanner, SQLite index, watcher, capture queue, API
ui/       React + Tailwind
examples/ Sample prototypes, images and a recording
scripts/  Launch agent installer
```

## Troubleshooting

- **"Could not start Chrome"**: install Google Chrome, or set `chrome.executablePath` in `config.json`.
- **A build fails**: open the build log from the card or the viewer. If it fails because it needs packages, run `npm install` in that folder yourself.
- **Port in use**: set `SHELF_PORT=4200` or change `port` in `config.json`.
- **Something looks out of date**: Settings → Rebuild and re-capture. The index is a cache. Your folders are the source of truth.
