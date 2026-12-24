# Glossary

Terms used in Shelf's code and docs. Add to this when a name gets sharpened.

**Artifact** (`item` in code): one card in the library: an html page or folder, an image set, a video or a Word file. Ids are the first 10 hex chars of sha1 of the absolute path (a merged artifact's id comes from its group). _Avoid_: "Item" in the UI and docs. Every html page is an artifact; only some are prototypes.

**kind**: the physical format an artifact was detected as: `proto` (an html page or folder), `images`, `video` or `docx`. Set at scan time; never changes with what the content reads like.

**type**: what the artifact's author calls it: prototype, dashboard, report, deck, or any other word. Free text set in Shelf and saved in `shelf.json`; never guessed from the content. An artifact with no type shows as "Artifact" (or its format, for images, video and Word files). Types match without regard to case. Not the same as **kind**.

**project**: the group an artifact belongs to: the `project` in its `shelf.json`, else the first folder under its watched folder. Renaming a project changes it for everyone, because it is written to every member's `shelf.json`.

**thumbState**: what an artifact's thumbnail is: `none` (docx), `ready` (image sets always; others once captured), else the capture's progress `queued` / `capturing` / `failed`. `thumbUrl` is set exactly when it is `ready`.

**describe(item)**: the item kind module's answer for a presented artifact: `typeKey`, `typeLabel`, `kindLabel`, `badge`, `typeLine`, `sizeLine`, `thumbState`. The UI reads these fields and never re-derives them.

**version**: one entry in an artifact's `versions`: a member of a merged group, or one of several html files in one folder that share a base name with a version suffix (`name-v1.html`, `name-v2.html`, `name-2.html`). `versions[0]` is the **latest**, served at the bare `<id>.localhost` host; the others are served at `<id>--<tag>.localhost`.

**version tag** (`tag` in code): a version's name. Unique within an artifact under `safeTag` (its host form), so an exact match and a host match always agree. An unknown tag is an error, never a fallback to the latest. _Avoid_: confusing it with the labels a user puts on an artifact, which are also called tags in the UI.

**sig**: an artifact's content signature. `db.syncRoot` compares it to decide whether the thumbnail needs re-capturing, so changing a format re-captures everything. The formats are pinned in `test/scan.test.js`.
