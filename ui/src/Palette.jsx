import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Folder, Gear, Grid } from './icons.jsx';
import { api, go, ago, badge, tintFor, dotFor, copyText } from './lib.js';
import { Thumb } from './Browse.jsx';

function Highlight({ text, q }) {
  if (!q || !text) return text || null;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <strong className="font-semibold text-ink">{text.slice(i, i + q.length)}</strong>
      {text.slice(i + q.length)}
    </>
  );
}

export default function Palette({ items, onClose, onAddFolder, onProject, onView }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const listRef = useRef(null);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const match = (i) => !s || [i.title, i.project, i.author, ...(i.tags || [])].some((f) => f && f.toLowerCase().includes(s));
    const found = items
      .filter(match)
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, s ? 8 : 6)
      .map((it) => ({ kind: 'item', key: it.id, item: it }));
    const projects = [...new Set(items.map((i) => i.project).filter(Boolean))]
      .filter((p) => s && p.toLowerCase().includes(s))
      .slice(0, 3)
      .map((p) => ({ kind: 'project', key: 'p:' + p, name: p, count: items.filter((i) => i.project === p).length }));
    const actions = [
      { kind: 'action', key: 'a:folder', label: 'Watch a folder…', icon: Folder, run: onAddFolder },
      { kind: 'action', key: 'a:grid', label: 'Grid view', icon: Grid, run: () => onView('grid') },
      { kind: 'action', key: 'a:list', label: 'List view', icon: Grid, run: () => onView('list') },
      { kind: 'action', key: 'a:settings', label: 'Settings', icon: Gear, run: () => go('/settings') },
    ].filter((a) => !s || a.label.toLowerCase().includes(s));
    return [...found, ...projects, ...actions];
  }, [q, items, onAddFolder, onView]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('[data-sel="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const run = (row, alt) => {
    if (!row) return;
    onClose();
    if (row.kind === 'item') {
      if (alt && row.item.kind === 'proto') api.open(row.item.id);
      else go(`/item/${row.item.id}`);
    } else if (row.kind === 'project') {
      onProject(row.name);
      go('/');
    } else row.run();
  };

  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((i) => Math.min(rows.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(rows[sel], e.metaKey || e.ctrlKey);
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'c' && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
      const row = rows[sel];
      if (row?.kind === 'item') {
        e.preventDefault();
        copyText(row.item.path);
        onClose();
      }
    }
  };

  const section = (label) => <div className="px-2.5 pt-2.5 pb-1 text-[11.5px] text-muted">{label}</div>;
  let lastKind = null;

  return (
    <div className="fixed inset-0 z-50 bg-[rgba(23,23,26,0.18)] flex justify-center items-start pt-[12vh] px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Quick find" className="w-[600px] max-w-full bg-white rounded-xl shadow-[0_0_0_1px_rgba(23,23,26,0.08),0_24px_64px_rgba(23,23,26,0.18)] overflow-hidden flex flex-col">
        <label className="h-[52px] px-4 border-b border-line-3 flex items-center gap-2.5 text-muted">
          <Search size={16} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            aria-label="Search"
            placeholder="Find an item, project or action"
            className="flex-1 border-0 outline-none focus-visible:outline-none bg-transparent text-[15px] text-ink"
          />
          <span className="font-mono text-[11px] text-ink-3 border border-line-2 rounded px-1.5 py-px">esc</span>
        </label>
        <div ref={listRef} className="p-2 flex flex-col gap-0.5 max-h-[420px] overflow-y-auto" role="listbox" aria-label="Results">
          {rows.length === 0 && <div className="px-2.5 py-6 text-center text-muted">No matches</div>}
          {rows.map((row, i) => {
            const head = row.kind !== lastKind ? section(row.kind === 'item' ? (q ? 'Items' : 'Recent') : row.kind === 'project' ? 'Projects' : 'Actions') : null;
            lastKind = row.kind;
            const active = i === sel;
            const cls = `min-h-10 px-2.5 rounded-[7px] flex items-center gap-3 text-left w-full ${active ? 'bg-subtle' : ''}`;
            return (
              <div key={row.key}>
                {head}
                <button role="option" aria-selected={active} data-sel={active} onMouseMove={() => setSel(i)} onClick={() => run(row)} className={cls}>
                  {row.kind === 'item' && (
                    <>
                      <span className="relative w-10 h-[26px] rounded overflow-hidden flex-none shadow-[inset_0_0_0_1px_rgba(23,23,26,0.06)]" style={{ background: tintFor(row.item.id) }}>
                        <Thumb item={row.item} compact />
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5 py-1">
                        <span className="font-medium truncate">
                          <Highlight text={row.item.title} q={q.trim()} />
                        </span>
                        <span className="text-[12px] text-muted truncate">
                          {row.item.project && (
                            <>
                              <Highlight text={row.item.project} q={q.trim()} /> ·{' '}
                            </>
                          )}
                          {row.item.author ? `${row.item.author} · ` : ''}
                          {ago(row.item.mtime)}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-muted">{active ? '↵ open' : badge(row.item)}</span>
                    </>
                  )}
                  {row.kind === 'project' && (
                    <>
                      <span className="w-10 flex justify-center flex-none">
                        <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: dotFor(row.name) }} />
                      </span>
                      <span className="flex-1">
                        <Highlight text={row.name} q={q.trim()} />
                      </span>
                      <span className="font-mono text-[11px] text-muted">{row.count} items</span>
                    </>
                  )}
                  {row.kind === 'action' && (
                    <>
                      <span className="w-10 flex justify-center flex-none text-ink-3">
                        <row.icon />
                      </span>
                      <span className="flex-1">{row.label}</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
        <div className="h-10 px-4 border-t border-line-3 bg-panel flex items-center gap-[18px] text-[11.5px] text-ink-3 overflow-x-auto whitespace-nowrap">
          <span>
            <span className="font-mono">↑↓</span> move
          </span>
          <span>
            <span className="font-mono">↵</span> open
          </span>
          <span>
            <span className="font-mono">⌘↵</span> open in browser
          </span>
          <span>
            <span className="font-mono">⌘C</span> copy path
          </span>
        </div>
      </div>
    </div>
  );
}
