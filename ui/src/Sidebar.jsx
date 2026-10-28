import { useState } from 'react';
import { Logo, Grid, Clock, Star, Folder, Plus, Gear, Spinner, Pencil } from './icons.jsx';
import { ago, dotFor, go } from './lib.js';

const navBtn = (on) =>
  `h-8 px-2 rounded-md flex items-center gap-2.5 text-left w-full ${on ? 'bg-hover text-ink font-medium' : 'text-ink-2 hover:bg-hover/60'}`;
const count = 'font-mono text-[11.5px] text-muted';

const TAGS_SHOWN = 12;

// One entry in the Projects list. The pencil swaps the row for a rename field.
function ProjectRow({ name, n, on, names, onOpen, onRename }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [merge, setMerge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const stop = () => {
    setEditing(false);
    setMerge(false);
    setError(null);
  };
  const submit = (e) => {
    e.preventDefault();
    const next = draft.trim();
    if (!next || next === name) return stop();
    if (names.includes(next) && !merge) return setMerge(true);
    setBusy(true);
    onRename(name, next)
      .then(stop)
      .catch((err) => setError(err.message))
      .finally(() => setBusy(false));
  };

  if (editing) {
    return (
      <form
        onSubmit={submit}
        onKeyDown={(e) => e.key === 'Escape' && stop()}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && !busy && stop()}
        className="px-1 py-1 flex flex-col gap-1.5"
      >
        <input
          autoFocus
          onFocus={(e) => e.target.select()}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setMerge(false);
            setError(null);
          }}
          aria-label={`New name for ${name}`}
          className="h-8 w-full min-w-0 px-2 border border-line-2 rounded-md bg-white text-[13px] outline-none focus:border-ink/40"
        />
        <div className="px-1 text-[11.5px] text-muted leading-snug">Only changes the name in Shelf. Your files stay as they are.</div>
        {merge && (
          <div className="px-1 text-[12px] text-ink-2 leading-snug">
            “{draft.trim()}” already exists. Merge {n} {n === 1 ? 'item' : 'items'} into it?
          </div>
        )}
        {error && <div className="px-1 text-[12px] text-warn-ink leading-snug">{error}</div>}
        <div className="flex gap-1.5">
          <button type="submit" disabled={busy} className="h-7 px-2.5 rounded-md bg-ink text-white text-[12px] font-medium disabled:opacity-40">
            {merge ? 'Merge' : 'Rename'}
          </button>
          <button type="button" onClick={stop} className="h-7 px-2 rounded-md text-ink-2 text-[12px] hover:bg-hover/60">
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="group relative">
      <button onClick={onOpen} className={navBtn(on) + ' h-[30px]'}>
        <span className="w-2 h-2 rounded-[2px] mx-1 flex-none" style={{ background: dotFor(name) }} />
        <span className="flex-1 truncate">{name}</span>
        <span className={count + ' group-hover:opacity-0 group-focus-within:opacity-0'}>{n}</span>
      </button>
      <button
        onClick={() => {
          setDraft(name);
          setEditing(true);
        }}
        aria-label={`Rename project ${name}`}
        className="absolute right-1 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-ink-3 hover:bg-hover opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
      >
        <Pencil size={13} />
      </button>
    </div>
  );
}

export default function Sidebar({ items, config, status, scope, project, tag, tags, location, locations, route, onScope, onProject, onTag, onLocation, onRenameProject, onAddFolder }) {
  const [allTags, setAllTags] = useState(false);
  const [allLocations, setAllLocations] = useState(false);
  const inBrowse = route.name === 'browse';
  const recentCount = items.filter((i) => Date.now() - i.mtime < 7 * 86400000).length;
  const starCount = items.filter((i) => i.starred).length;

  const projects = Object.entries(
    items.reduce((acc, i) => {
      if (i.project) acc[i.project] = (acc[i.project] || 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => a[0].localeCompare(b[0]));

  const indexing = status.capture.active;

  const pick = (s) => {
    onScope(s);
    onProject(null);
    onTag(null);
    onLocation(null);
    go('/');
  };

  return (
    <aside className="flex-[1_1_232px] max-w-full lg:max-w-[260px] box-border px-3 pt-3.5 pb-4 border-r border-line flex flex-col gap-[22px] bg-ground">
      <button onClick={() => pick('all')} className="flex items-center gap-2.5 px-2 h-7 text-left" aria-label="Shelf, all items">
        <Logo />
        <span className="font-semibold text-[14px] tracking-[-0.01em]">Shelf</span>
      </button>

      <nav aria-label="Library" className="flex flex-col gap-0.5">
        <button onClick={() => pick('all')} className={navBtn(inBrowse && !project && !tag && !location && scope === 'all')}>
          <Grid />
          <span className="flex-1">All items</span>
          <span className={count}>{items.length}</span>
        </button>
        <button onClick={() => pick('recent')} className={navBtn(inBrowse && !project && !tag && !location && scope === 'recent')}>
          <Clock />
          <span className="flex-1">Recent</span>
          <span className={count}>{recentCount}</span>
        </button>
        <button onClick={() => pick('starred')} className={navBtn(inBrowse && !project && !tag && !location && scope === 'starred')}>
          <Star />
          <span className="flex-1">Starred</span>
          <span className={count}>{starCount}</span>
        </button>
      </nav>

      {projects.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <div className="px-2 pb-1.5 text-[12px] text-muted">Projects</div>
          {projects.map(([name, n]) => (
            <ProjectRow
              key={name}
              name={name}
              n={n}
              on={inBrowse && project === name}
              names={projects.map((p) => p[0])}
              onRename={onRenameProject}
              onOpen={() => {
                onProject(project === name ? null : name);
                onScope('all');
                go('/');
              }}
            />
          ))}
        </div>
      )}

      {tags.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <div className="px-2 pb-1.5 text-[12px] text-muted">Tags</div>
          {(allTags ? tags : tags.slice(0, TAGS_SHOWN)).map(([name, n]) => (
            <button
              key={name}
              onClick={() => {
                onTag(tag === name ? null : name);
                onScope('all');
                go('/');
              }}
              aria-pressed={tag === name}
              className={navBtn(inBrowse && tag === name) + ' h-[30px]'}
            >
              <span className="flex-1 truncate">{name}</span>
              <span className={count}>{n}</span>
            </button>
          ))}
          {tags.length > TAGS_SHOWN && (
            <button onClick={() => setAllTags((v) => !v)} className="h-[30px] px-2 text-left text-[12px] text-muted hover:text-ink">
              {allTags ? 'Show fewer' : `Show all ${tags.length}`}
            </button>
          )}
        </div>
      )}

      {locations.length > 1 && (
        <div className="flex flex-col gap-0.5">
          <div className="px-2 pb-1.5 text-[12px] text-muted">Locations</div>
          {(allLocations ? locations : locations.slice(0, TAGS_SHOWN)).map((l) => (
            <button
              key={l.dir}
              onClick={() => {
                onLocation(location === l.dir ? null : l.dir);
                onScope('all');
                go('/');
              }}
              aria-pressed={location === l.dir}
              title={l.segments.join(' / ')}
              className={navBtn(inBrowse && location === l.dir) + ' h-[30px]'}
              style={{ paddingLeft: 8 + l.level * 12 }}
            >
              <Folder size={14} />
              <span className="flex-1 truncate">{l.label}</span>
              <span className={count}>{l.n}</span>
            </button>
          ))}
          {locations.length > TAGS_SHOWN && (
            <button onClick={() => setAllLocations((v) => !v)} className="h-[30px] px-2 text-left text-[12px] text-muted hover:text-ink">
              {allLocations ? 'Show fewer' : `Show all ${locations.length}`}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-0.5">
        <div className="px-2 pb-1.5 text-[12px] text-muted">Watched folders</div>
        {config.folders.length === 0 && <div className="px-2 text-[12px] text-muted">None yet</div>}
        {config.folders.map((f) => (
          <div key={f.path} className="h-[30px] px-2 flex items-center gap-2.5 text-ink-2" title={f.display}>
            <Folder />
            <span className={`flex-1 truncate ${f.exists ? '' : 'line-through text-muted'}`}>{f.path.split('/').filter(Boolean).pop()}</span>
            <span className={count}>{f.count}</span>
          </div>
        ))}
      </div>

      <div className="flex-grow" />

      <div className="flex flex-col gap-2.5 px-1">
        <button onClick={onAddFolder} className="h-[34px] border border-line-2 rounded-[7px] bg-white font-medium flex items-center justify-center gap-2 hover:bg-panel">
          <Plus size={14} />
          Watch a folder
        </button>
        <div className="flex items-center gap-2 px-1 text-[11.5px] text-muted">
          {indexing ? <Spinner size={11} /> : <span className="w-1.5 h-1.5 rounded-full bg-focus" />}
          <span className="flex-1">
            {indexing ? `Capturing ${status.capture.done + status.capture.failed} of ${status.capture.total}` : status.lastIndexed ? `Indexed ${ago(status.lastIndexed).toLowerCase()}` : 'Not indexed yet'}
          </span>
          <a
            href="#/settings"
            aria-label="Settings"
            className={`w-8 h-8 -my-2 -mr-1.5 rounded-md flex items-center justify-center ${route.name === 'settings' ? 'bg-hover text-ink' : 'text-ink-2 hover:bg-hover/60'}`}
          >
            <Gear />
          </a>
        </div>
      </div>
    </aside>
  );
}
