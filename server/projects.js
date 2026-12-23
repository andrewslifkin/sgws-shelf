// Project names. A project's name comes from shelf.json or its folder; renaming
// one in Shelf is an alias in config.json (raw name -> shown name), so no file
// is touched.

// The name to show for a raw project name.
export function shownProject(project, aliases = {}) {
  return project && Object.hasOwn(aliases, project) ? aliases[project] : project;
}

// The alias map after renaming the shown project `from` to `to`. `from` is
// what the sidebar shows, which may be several raw names merged by earlier
// renames, so every one of them is pointed at `to`. Renaming a raw name back
// to itself drops its alias. `rawNames` are the project names items carry.
export function renameProject(rawNames, aliases, from, to) {
  from = String(from).trim();
  to = String(to).trim();
  const out = { ...aliases };
  const raws = new Set(rawNames.filter((raw) => raw && shownProject(raw, aliases) === from));
  for (const [raw, shown] of Object.entries(aliases)) if (shown === from) raws.add(raw);
  for (const raw of raws) {
    if (raw === to) delete out[raw];
    else out[raw] = to;
  }
  return out;
}
