# Glossary

Terms used in Shelf's code and docs. Add to this when a name gets sharpened.

**Item**: one card in the library: a prototype, an image set, a video or a Word file. Ids are the first 10 hex chars of sha1 of the absolute path (a merged item's id comes from its group).

**kind**: the physical format an item was detected as: `proto` (an html page or folder), `images`, `video` or `docx`. Set at scan time; never changes with what the content reads like.

**document** / `isDoc`: the role of an item that is read rather than used. True for every `docx` and for an html page that reads as a document (decided by the type set in Shelf, then `<file>.meta.json` `contentType`, then a text-versus-controls guess). A document is still `kind: 'proto'` when it is html.

**filterType**: the one type chip an item falls under: `doc` (any document), else its `kind`. Computed by the server in `describe()`.

**canEdit**: whether Shelf may edit and highlight an item's text: an html document that isn't built. A `v1`/`v2` folder item takes `isDoc` from its newest version, and that applies to all its versions. One rule, in `server/itemkind.js`; the document session and the UI both read it.

**thumbState**: what an item's thumbnail is: `none` (docx), `ready` (image sets always; others once captured), else the capture's progress `queued` / `capturing` / `failed`. `thumbUrl` is set exactly when it is `ready`.

**describe(item)**: the item kind module's answer for a presented item: `canEdit`, `filterType`, `kindLabel`, `badge`, `typeLine`, `sizeLine`, `thumbState`. The UI reads these fields and never re-derives them.

**version**: one entry in an item's `versions`: a `v1`/`v2` folder, or a member of a merged group. `versions[0]` is the **latest**, served at the bare `<id>.localhost` host; the others are served at `<id>--<tag>.localhost`.

**tag**: a version's name. Unique within an item under `safeTag` (its host form), so an exact match and a host match always agree. An unknown tag is an error, never a fallback to the latest.

**sig**: an item's content signature. `db.syncRoot` compares it to decide whether the thumbnail needs re-capturing, so changing a format re-captures everything. The formats are pinned in `test/scan.test.js`.

**project alias**: a display name for a project, kept in `config.json` (`projectAliases`, raw name to shown name) so renaming never touches `shelf.json`. `item.project` in the UI is already the shown name.
