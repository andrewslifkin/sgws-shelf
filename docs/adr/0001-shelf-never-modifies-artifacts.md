# Shelf never modifies an artifact's own file

Shelf is a viewer for artifacts that live in shared OneDrive folders, so it writes only `shelf.json` sidecars (title, project, type, tags, notes, versions) and never the artifact itself. We removed in-place text editing and its backups and revert, because an edit to a synced file reaches every teammate and can collide with a sync; the app was also guarding against that with an mtime check, per-save backups and a refusal path. Highlights were removed with it, since they only served documents and stayed on one machine.

Considered and rejected: keeping Edit text behind a setting that is off by default. It leaves the same code, the same risk and the same maintenance, for a feature the tool's purpose (find artifacts and assign them to projects) doesn't need. Reintroducing editing later would mean rebuilding it, so this is not a cheap decision to reverse.
