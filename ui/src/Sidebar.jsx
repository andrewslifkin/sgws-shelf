import { useState } from 'react';
import { Logo, Grid, Clock, Star, Folder, Plus, Gear, Spinner } from './icons.jsx';
import { ago, dotFor, go } from './lib.js';

const navBtn = (on) =>
  `h-8 px-2 rounded-md flex items-center gap-2.5 text-left w-full ${on ? 'bg-hover text-ink font-medium' : 'text-ink-2 hover:bg-hover/60'}`;
const count = 'font-mono text-[11.5px] text-muted';

const TAGS_SHOWN = 12;

export default function Sidebar({ items, config, status, scope, project, tag, tags, route, onScope, onProject, onTag, onAddFolder }) {
  const [allTags, setAllTags] = useState(false);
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
    go('/');
  };

  return (
    <aside className="flex-[1_1_232px] max-w-full lg:max-w-[260px] box-border px-3 pt-3.5 pb-4 border-r border-line flex flex-col gap-[22px] bg-ground">
      <button onClick={() => pick('all')} className="flex items-center gap-2.5 px-2 h-7 text-left" aria-label="Shelf, all items">
        <Logo />
        <span className="font-semibold text-[14px] tracking-[-0.01em]">Shelf</span>
      </button>

      <nav aria-label="Library" className="flex flex-col gap-0.5">
        <button onClick={() => pick('all')} className={navBtn(inBrowse && !project && !tag && scope === 'all')}>
          <Grid />
          <span className="flex-1">All items</span>
          <span className={count}>{items.length}</span>
        </button>
        <button onClick={() => pick('recent')} className={navBtn(inBrowse && !project && !tag && scope === 'recent')}>
          <Clock />
          <span className="flex-1">Recent</span>
          <span className={count}>{recentCount}</span>
        </button>
        <button onClick={() => pick('starred')} className={navBtn(inBrowse && !project && !tag && scope === 'starred')}>
          <Star />
          <span className="flex-1">Starred</span>
          <span className={count}>{starCount}</span>
        </button>
      </nav>

      {projects.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <div className="px-2 pb-1.5 text-[12px] text-muted">Projects</div>
          {projects.map(([name, n]) => (
            <button
              key={name}
              onClick={() => {
                onProject(project === name ? null : name);
                onScope('all');
                go('/');
              }}
              className={navBtn(inBrowse && project === name) + ' h-[30px]'}
            >
              <span className="w-2 h-2 rounded-[2px] mx-1 flex-none" style={{ background: dotFor(name) }} />
              <span className="flex-1 truncate">{name}</span>
              <span className={count}>{n}</span>
            </button>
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
