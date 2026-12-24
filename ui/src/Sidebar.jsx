import { useState } from 'react';
import { Logo, Grid, Clock, Star, Folder, Plus, Gear, Spinner } from './icons.jsx';
import { ago, dotFor, go } from './lib.js';

const navBtn = (on) =>
  `h-7 px-2 rounded-md flex items-center gap-2.5 text-left w-full ${on ? 'bg-hover text-ink' : 'text-ink-2 hover:bg-hover/60'}`;
const count = 'font-mono text-[11.5px] text-muted';

const TAGS_SHOWN = 12;

// One entry in the Projects list.
function ProjectRow({ name, n, on, onOpen }) {
  return (
    <button onClick={onOpen} className={navBtn(on) + ' h-7'}>
      <span className="w-2 h-2 rounded-[2px] mx-1 flex-none" style={{ background: dotFor(name) }} />
      <span className="flex-1 truncate">{name}</span>
      <span className={count}>{n}</span>
    </button>
  );
}

export default function Sidebar({ counts, config, status, scope, project, tag, location, route, onScope, onProject, onTag, onLocation, onAddFolder }) {
  const [allTags, setAllTags] = useState(false);
  const [allLocations, setAllLocations] = useState(false);
  const inBrowse = route.name === 'browse';
  const { projects, tags, locations } = counts;

  const indexing = status.capture.active;

  const pick = (s) => {
    onScope(s);
    onProject(null);
    onTag(null);
    onLocation(null);
    go('/');
  };

  return (
    <aside className="w-[240px] flex-none box-border px-2 pt-3 pb-3 flex flex-col gap-5 bg-ground overflow-y-auto">
      <button onClick={() => pick('all')} className="flex items-center gap-2.5 px-2 h-7 text-left" aria-label="Shelf, all items">
        <Logo />
        <span className="font-semibold text-[14px] tracking-[-0.01em]">Shelf</span>
      </button>

      <nav aria-label="Library" className="flex flex-col gap-0.5">
        <button onClick={() => pick('all')} className={navBtn(inBrowse && !project && !tag && !location && scope === 'all')}>
          <Grid />
          <span className="flex-1">All items</span>
          <span className={count}>{counts.total}</span>
        </button>
        <button onClick={() => pick('recent')} className={navBtn(inBrowse && !project && !tag && !location && scope === 'recent')}>
          <Clock />
          <span className="flex-1">Recent</span>
          <span className={count}>{counts.recent}</span>
        </button>
        <button onClick={() => pick('starred')} className={navBtn(inBrowse && !project && !tag && !location && scope === 'starred')}>
          <Star />
          <span className="flex-1">Starred</span>
          <span className={count}>{counts.starred}</span>
        </button>
      </nav>

      {projects.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <div className="px-2 pb-1 text-[12px] font-medium text-faint">Projects</div>
          {projects.map(([name, n]) => (
            <ProjectRow
              key={name}
              name={name}
              n={n}
              on={inBrowse && project === name}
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
          <div className="px-2 pb-1 text-[12px] font-medium text-faint">Tags</div>
          {(allTags ? tags : tags.slice(0, TAGS_SHOWN)).map(([name, n]) => (
            <button
              key={name}
              onClick={() => {
                onTag(tag === name ? null : name);
                onScope('all');
                go('/');
              }}
              aria-pressed={tag === name}
              className={navBtn(inBrowse && tag === name) + ' h-7'}
            >
              <span className="flex-1 truncate">{name}</span>
              <span className={count}>{n}</span>
            </button>
          ))}
          {tags.length > TAGS_SHOWN && (
            <button onClick={() => setAllTags((v) => !v)} className="h-7 px-2 text-left text-[12px] text-muted hover:text-ink">
              {allTags ? 'Show fewer' : `Show all ${tags.length}`}
            </button>
          )}
        </div>
      )}

      {locations.length > 1 && (
        <div className="flex flex-col gap-0.5">
          <div className="px-2 pb-1 text-[12px] font-medium text-faint">Locations</div>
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
              className={navBtn(inBrowse && location === l.dir) + ' h-7'}
              style={{ paddingLeft: 8 + l.level * 12 }}
            >
              <Folder size={14} />
              <span className="flex-1 truncate">{l.label}</span>
              <span className={count}>{l.n}</span>
            </button>
          ))}
          {locations.length > TAGS_SHOWN && (
            <button onClick={() => setAllLocations((v) => !v)} className="h-7 px-2 text-left text-[12px] text-muted hover:text-ink">
              {allLocations ? 'Show fewer' : `Show all ${locations.length}`}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-0.5">
        <div className="px-2 pb-1 text-[12px] font-medium text-faint">Watched folders</div>
        {config.folders.length === 0 && <div className="px-2 text-[12px] text-muted">None yet</div>}
        {config.folders.map((f) => (
          <div key={f.path} className="h-7 px-2 flex items-center gap-2.5 text-ink-2" title={f.display}>
            <Folder />
            <span className={`flex-1 truncate ${f.exists ? '' : 'line-through text-muted'}`}>{f.path.split('/').filter(Boolean).pop()}</span>
            <span className={count}>{f.count}</span>
          </div>
        ))}
      </div>

      <div className="flex-grow" />

      <div className="flex flex-col gap-2.5 px-1">
        <button onClick={onAddFolder} className="h-[34px] border border-line-2 rounded-md bg-white font-medium flex items-center justify-center gap-2 hover:bg-panel">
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
