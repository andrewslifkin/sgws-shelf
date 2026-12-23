import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, useLibrary, useRoute, usePref, go } from './lib.js';
import Sidebar from './Sidebar.jsx';
import Browse from './Browse.jsx';
import Viewer from './Viewer.jsx';
import Palette from './Palette.jsx';
import Settings from './Settings.jsx';
import BulkBar from './BulkBar.jsx';
import FirstRun from './FirstRun.jsx';

function AddFolder({ onClose, onAdded }) {
  const [path, setPath] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const add = (p = path) => {
    if (!p.trim()) return;
    setBusy(true);
    api
      .addFolder(p.trim())
      .then(() => {
        onAdded();
        onClose();
      })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  };
  const browse = () =>
    api.pickFolder().then((r) => {
      if (r.path) {
        setPath(r.path);
        add(r.path);
      } else if (r.error) setError(r.error);
    });

  return (
    <div className="fixed inset-0 z-50 bg-[rgba(23,23,26,0.18)] flex justify-center items-start pt-[16vh] px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        role="dialog"
        aria-label="Watch a folder"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        className="w-[520px] max-w-full bg-white rounded-xl shadow-[0_0_0_1px_rgba(23,23,26,0.08),0_24px_64px_rgba(23,23,26,0.18)] p-5 flex flex-col gap-3.5"
      >
        <div className="flex flex-col gap-1">
          <div className="text-[15px] font-semibold">Watch a folder</div>
          <div className="text-muted">Paste a path, or browse. Subfolders are included.</div>
        </div>
        <div className="flex gap-2">
          <input
            autoFocus
            value={path}
            onChange={(e) => {
              setPath(e.target.value);
              setError(null);
            }}
            aria-label="Folder path"
            placeholder="~/Library/CloudStorage/OneDrive-…/Prototypes"
            className="flex-1 min-w-0 h-9 px-3 border border-line-2 rounded-lg font-mono text-[12.5px] outline-none focus:border-ink/40"
          />
          <button type="button" onClick={browse} className="h-9 px-3 border border-line-2 rounded-lg bg-white font-medium hover:bg-panel">
            Browse…
          </button>
        </div>
        {error && <div className="text-warn-ink">{error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 px-3.5 rounded-lg text-ink-2 hover:bg-ground">
            Cancel
          </button>
          <button type="submit" disabled={busy || !path.trim()} className="h-9 px-4 rounded-lg bg-ink text-white font-medium disabled:opacity-40">
            Watch folder
          </button>
        </div>
      </form>
    </div>
  );
}

// Sorts folders by path so each is followed by its subfolders, and labels each
// one relative to its nearest listed parent (the full path if it has none).
function nestLocations(list) {
  const sorted = [...list].sort((a, b) => a.dir.localeCompare(b.dir));
  const out = [];
  for (const l of sorted) {
    const parent = [...out].reverse().find((p) => l.dir.startsWith(p.dir + '/'));
    out.push({ ...l, level: parent ? parent.level + 1 : 0, label: (parent ? l.segments.slice(parent.segments.length) : l.segments).join(' / ') });
  }
  return out;
}

export default function App() {
  const { state, error, refresh } = useLibrary();
  const route = useRoute();
  const [scope, setScope] = usePref('scope', 'all');
  const [project, setProject] = usePref('project', null);
  const [tag, setTag] = usePref('tag', null);
  const [location, setLocation] = usePref('location', null);
  const [type, setType] = usePref('type', 'all');
  const [view, setView] = usePref('view', 'grid');
  const [sort, setSort] = usePref('sort', 'modified');
  const [density] = usePref('density', 'comfortable');
  const [q, setQ] = useState('');
  const [palette, setPalette] = useState(false);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const lastPicked = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const items = state ? state.items : [];

  // Browse filtering. The same order drives J/K in the viewer.
  const { visible, chips, heading } = useMemo(() => {
    let pool = items;
    if (scope === 'starred') pool = pool.filter((i) => i.starred);
    if (scope === 'recent') pool = pool.filter((i) => Date.now() - i.mtime < 7 * 86400000);
    if (project) pool = pool.filter((i) => i.project === project);
    if (tag) pool = pool.filter((i) => (i.tags || []).includes(tag));
    if (location) pool = pool.filter((i) => i.locationDir === location);
    const s = q.trim().toLowerCase();
    if (s) pool = pool.filter((i) => [i.title, i.project, i.author, i.rel, ...(i.tags || [])].some((f) => f && f.toLowerCase().includes(s)));
    const by = {
      modified: (a, b) => b.mtime - a.mtime,
      name: (a, b) => a.title.localeCompare(b.title),
      project: (a, b) => (a.project || '~').localeCompare(b.project || '~') || b.mtime - a.mtime,
    }[sort];
    pool = [...pool].sort(by);
    const n = (k) => (k === 'all' ? pool.length : pool.filter((i) => i.filterType === k).length);
    return {
      visible: type === 'all' ? pool : pool.filter((i) => i.filterType === type),
      chips: [
        { key: 'all', label: 'All', count: n('all') },
        { key: 'doc', label: 'Documents', count: n('doc') },
        { key: 'proto', label: 'Prototypes', count: n('proto') },
        { key: 'images', label: 'Images', count: n('images') },
        { key: 'video', label: 'Video', count: n('video') },
      ],
      heading:
        [project, tag && `#${tag}`, location && items.find((i) => i.locationDir === location)?.location.join(' / ')].filter(Boolean).join(' · ') ||
        { all: 'All items', recent: 'Recent', starred: 'Starred' }[scope],
    };
  }, [items, scope, project, tag, location, q, type, sort]);

  const clear = useCallback(() => {
    setQ('');
    setType('all');
    setProject(null);
    setTag(null);
    setLocation(null);
    setScope('all');
  }, [setType, setProject, setTag, setLocation, setScope]);

  // Names for the project / tag pickers, and tag counts for the sidebar.
  const { projectNames, tagCounts, locations } = useMemo(() => {
    const counts = {};
    const where = new Map();
    for (const i of items) {
      for (const t of i.tags || []) counts[t] = (counts[t] || 0) + 1;
      const w = where.get(i.locationDir) || { dir: i.locationDir, segments: i.location, n: 0 };
      w.n += 1;
      where.set(i.locationDir, w);
    }
    return {
      locations: nestLocations([...where.values()]),
      projectNames: [...new Set(items.map((i) => i.project).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
      tagCounts: Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    };
  }, [items]);

  // Renaming a project only changes how it's shown (an alias kept in Shelf's
  // own config), so no files are touched. Renaming onto an existing name merges.
  const renameProject = (from, to) =>
    api.renameProject(from, to).then(() => {
      refresh();
      if (project === from) setProject(to);
    });

  // Selection only ever holds items that are on screen.
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(visible.map((i) => i.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [visible]);

  // Click toggles one card; shift-click extends from the last one clicked.
  const toggle = (id, range = false) => {
    const anchor = lastPicked.current; // read now: the updater below runs after we overwrite it
    setSelected((prev) => {
      const next = new Set(prev);
      const order = visible.map((i) => i.id);
      const from = order.indexOf(anchor);
      const to = order.indexOf(id);
      if (range && from !== -1 && to !== -1) {
        const on = !prev.has(id);
        for (const k of order.slice(Math.min(from, to), Math.max(from, to) + 1)) on ? next.add(k) : next.delete(k);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastPicked.current = id;
  };
  const selectAll = (on = true) => setSelected(on ? new Set(visible.map((i) => i.id)) : new Set());

  if (!state) {
    return <div className="min-h-screen flex items-center justify-center text-muted">{error ? `Can’t reach the Shelf server. ${error}` : 'Loading…'}</div>;
  }

  const overlays = (
    <>
      <datalist id="shelf-projects">
        {projectNames.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <datalist id="shelf-tags">
        {tagCounts.map(([t]) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {palette && (
        <Palette
          items={items}
          onClose={() => setPalette(false)}
          onAddFolder={() => setAdding(true)}
          onProject={(p) => {
            setProject(p);
            setScope('all');
          }}
          onView={(v) => {
            setView(v);
            go('/');
          }}
        />
      )}
      {adding && <AddFolder onClose={() => setAdding(false)} onAdded={refresh} />}
    </>
  );

  if (route.name === 'item') {
    const item = items.find((i) => i.id === route.id);
    if (!item) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-muted">
          This item is no longer on the shelf.
          <a href="#/" className="text-ink">
            Back to all items
          </a>
        </div>
      );
    }
    const order = visible.some((i) => i.id === item.id) ? visible.map((i) => i.id) : items.map((i) => i.id);
    return (
      <>
        <Viewer item={item} order={order} />
        {overlays}
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-wrap bg-ground">
      <Sidebar
        items={items}
        config={state.config}
        status={state.status}
        scope={scope}
        project={project}
        tag={tag}
        tags={tagCounts}
        location={location}
        locations={locations}
        onLocation={setLocation}
        route={route}
        onScope={setScope}
        onProject={setProject}
        onTag={setTag}
        onRenameProject={renameProject}
        onAddFolder={() => setAdding(true)}
      />
      {route.name === 'settings' ? (
        <Settings config={state.config} status={state.status} onAddFolder={() => setAdding(true)} refresh={refresh} />
      ) : state.config.folders.length === 0 ? (
        <FirstRun config={state.config} onAddFolder={() => setAdding(true)} refresh={refresh} />
      ) : (
        <Browse
          items={visible}
          allCount={items.length}
          heading={heading}
          chips={chips}
          type={type}
          onType={setType}
          q={q}
          onQ={setQ}
          view={view}
          onView={setView}
          sort={sort}
          onSort={setSort}
          status={state.status}
          density={density}
          onClear={clear}
          onOpenPalette={() => setPalette(true)}
          onLocation={(dir) => {
            setLocation(dir);
            setScope('all');
          }}
          selected={selected}
          onToggle={toggle}
          onSelectAll={selectAll}
        />
      )}
      {selected.size > 0 && route.name === 'browse' && (
        <BulkBar ids={[...selected]} total={visible.length} onSelectAll={() => selectAll(true)} onClear={() => selectAll(false)} onChanged={refresh} />
      )}
      {overlays}
    </div>
  );
}
