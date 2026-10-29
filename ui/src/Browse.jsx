import { Search, Grid, List, Star, Alert, Spinner, Play, ChevronDown } from './icons.jsx';
import { api, ago, badge, tintFor, initials, KIND_LABEL } from './lib.js';

const mono = 'font-mono';

export function Thumb({ item, compact = false }) {
  const st = item.thumb.status;
  if (item.kind === 'doc') {
    return <span className={`${mono} absolute inset-0 flex items-center justify-center bg-subtle text-muted ${compact ? 'text-[9px]' : 'text-[13px]'}`}>{item.ext}</span>;
  }
  if (item.thumbUrl) {
    return <img src={item.thumbUrl} alt="" loading="lazy" decoding="async" draggable="false" className="absolute inset-0 w-full h-full object-cover object-top" />;
  }
  if (st === 'failed') {
    if (compact) {
      return (
        <span className="absolute inset-0 flex items-center justify-center bg-warn-bg text-warn-ink">
          <Alert size={12} />
        </span>
      );
    }
    return null; // the card renders the full failure state
  }
  if (st === 'capturing') {
    return (
      <span className="absolute inset-0 flex items-center justify-center bg-subtle overflow-hidden">
        <span className="sweep absolute inset-0" style={{ background: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.7) 50%, rgba(255,255,255,0) 100%)' }} />
        {!compact && (
          <span className="relative flex items-center gap-2 text-ink-2">
            <Spinner />
            Capturing
          </span>
        )}
      </span>
    );
  }
  return <span className="absolute inset-0 flex items-center justify-center bg-subtle text-muted">{compact ? '' : 'Queued'}</span>;
}

function FailedThumb({ item }) {
  return (
    <div className="aspect-[16/10] box-border p-4 rounded-lg bg-warn-bg shadow-[inset_0_0_0_1px_var(--color-warn-line)] flex flex-col justify-center gap-2.5 overflow-hidden">
      <div className="flex items-center gap-2 text-warn-ink font-medium">
        <Alert size={15} />
        Couldn’t capture
      </div>
      <div className="text-warn-text leading-[1.45] line-clamp-3">{item.thumb.error}</div>
      <div className="flex gap-1.5 flex-wrap">
        <button onClick={() => api.recapture(item.id)} className="h-[30px] px-2.5 rounded-md bg-ink text-white text-[12.5px] font-medium">
          Retry
        </button>
        {item.build && (
          <a href={`/api/items/${item.id}/log`} target="_blank" rel="noreferrer" className="h-[30px] px-2.5 rounded-md border border-[#E5CDBC] bg-white text-[12.5px] flex items-center no-underline text-ink">
            Build log
          </a>
        )}
        <a href={`#/item/${item.id}`} className="h-[30px] px-2.5 rounded-md border border-[#E5CDBC] bg-white text-[12.5px] flex items-center no-underline text-ink">
          Details
        </a>
      </div>
    </div>
  );
}

function StarButton({ item, className = '' }) {
  return (
    <button
      onClick={() => api.star(item.id, !item.starred)}
      aria-label={`${item.starred ? 'Unstar' : 'Star'} ${item.title}`}
      aria-pressed={item.starred}
      className={`w-8 h-8 rounded-md flex items-center justify-center flex-none hover:bg-hover/60 ${item.starred ? 'text-ink' : 'text-faint'} ${className}`}
    >
      <Star size={15} filled={item.starred} />
    </button>
  );
}

function Avatar({ name }) {
  if (!name) return null;
  return <span className="w-[18px] h-[18px] rounded-full bg-hover text-ink-2 text-[9px] font-semibold flex items-center justify-center flex-none">{initials(name)}</span>;
}

function Check({ on, label, onToggle, className = '' }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={(e) => onToggle(e.shiftKey)}
      className={`w-[22px] h-[22px] rounded-md flex items-center justify-center flex-none shadow-[inset_0_0_0_1px_rgba(23,23,26,0.25)] ${on ? 'bg-ink text-white shadow-none' : 'bg-white/95 text-transparent hover:text-faint'} ${className}`}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2.5 6.2l2.4 2.4 4.6-5" />
      </svg>
    </button>
  );
}

function Card({ item, picked, anyPicked, onToggle }) {
  const failed = item.thumb.status === 'failed' && !item.thumbUrl;
  const meta = [item.project, item.author, ago(item.mtime)].filter(Boolean);
  return (
    <div className="group flex flex-col gap-2.5 min-w-0">
      <div className={`relative rounded-lg ${picked ? 'shadow-[0_0_0_2px_var(--color-focus)]' : ''}`}>
      <Check
        on={picked}
        label={`Select ${item.title}`}
        onToggle={(range) => onToggle(item.id, range)}
        className={`absolute top-2 right-2 z-10 ${picked || anyPicked ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`}
      />
      {failed ? (
        <FailedThumb item={item} />
      ) : (
        <a
          href={`#/item/${item.id}`}
          aria-label={`Open ${item.title}`}
          className="block relative aspect-[16/10] rounded-lg overflow-hidden shadow-[inset_0_0_0_1px_rgba(23,23,26,0.06)] transition-[box-shadow] hover:shadow-[0_0_0_1px_rgba(23,23,26,0.18),0_6px_20px_rgba(23,23,26,0.08)]"
          style={{ background: tintFor(item.id) }}
        >
          <Thumb item={item} />
          <span className="absolute inset-0 rounded-lg shadow-[inset_0_0_0_1px_rgba(23,23,26,0.06)] pointer-events-none" />
          <span className={`${mono} absolute top-2.5 left-2.5 text-[10.5px] leading-none px-1.5 py-1 rounded bg-white/95 text-ink-2 shadow-[inset_0_0_0_1px_rgba(23,23,26,0.08)]`}>{badge(item)}</span>
          {item.kind === 'video' && item.thumbUrl && (
            <span className="absolute left-1/2 top-1/2 -ml-5 -mt-5 w-10 h-10 rounded-full bg-[rgba(23,23,26,0.78)] text-white flex items-center justify-center">
              <Play size={14} />
            </span>
          )}
        </a>
      )}
      </div>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <a href={`#/item/${item.id}`} className="font-medium text-[13.5px] truncate no-underline text-ink">
            {item.title}
          </a>
          <div className="flex items-center gap-1.5 text-[12px] text-muted min-w-0">
            <Avatar name={item.author} />
            <span className="truncate">{meta.join(' · ')}</span>
          </div>
        </div>
        <StarButton item={item} className="-mt-1.5 -mr-1.5" />
      </div>
    </div>
  );
}

// "Artifacts / edi-dashboard": the folder relative to the watched folder.
// Click to show everything in that folder; the full path is the tooltip.
function Location({ item, onLocation }) {
  const segs = item.location;
  return (
    <button onClick={() => onLocation(item.locationDir)} title={item.displayPath} className="block max-w-[280px] truncate text-left text-ink-2 hover:text-ink hover:underline underline-offset-2">
      {segs.map((s, i) => (
        <span key={i}>
          {i > 0 && <span className="text-faint mx-1">/</span>}
          <span className={i < segs.length - 1 ? 'text-muted' : ''}>{s}</span>
        </span>
      ))}
    </button>
  );
}

function Table({ items, selected, onToggle, onSelectAll, onLocation }) {
  const all = items.length > 0 && items.every((i) => selected.has(i.id));
  const th = 'px-3.5 py-2.5 font-medium';
  const td = 'px-3.5 py-1.5 whitespace-nowrap';
  return (
    <div className="overflow-x-auto border border-line rounded-[10px] bg-white">
      <table className="w-full min-w-[880px] border-collapse text-[13px]">
        <thead>
          <tr className="text-left text-muted text-[12px] border-b border-line">
            <th className={th + ' w-8 pr-0'}>
              <Check on={all} label="Select all" onToggle={() => onSelectAll(!all)} className="shadow-[inset_0_0_0_1px_rgba(23,23,26,0.25)]" />
            </th>
            <th className={th}>Name</th>
            <th className={th}>Project</th>
            <th className={th}>Type</th>
            <th className={th}>Author</th>
            <th className={th}>Modified</th>
            <th className={th}>Location</th>
            <th className={th + ' w-8'}>
              <span className="sr-only">Star</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className={`border-b border-line-3 last:border-b-0 ${selected.has(it.id) ? 'bg-subtle' : 'hover:bg-panel'}`}>
              <td className="pl-3.5 pr-0 py-1.5">
                <Check on={selected.has(it.id)} label={`Select ${it.title}`} onToggle={(range) => onToggle(it.id, range)} />
              </td>
              <td className={td}>
                <a href={`#/item/${it.id}`} className="flex items-center gap-3 no-underline text-ink font-medium">
                  <span className="relative w-11 h-7 rounded overflow-hidden flex-none shadow-[inset_0_0_0_1px_rgba(23,23,26,0.06)]" style={{ background: tintFor(it.id) }}>
                    <Thumb item={it} compact />
                  </span>
                  {it.title}
                </a>
              </td>
              <td className={td + ' text-ink-2'}>{it.project || ''}</td>
              <td className={td}>
                <span className={`${mono} text-[11px] px-1.5 py-[3px] rounded bg-subtle text-ink-2`}>{badge(it)}</span>
              </td>
              <td className={td + ' text-ink-2'}>{it.author || ''}</td>
              <td className={td + ' text-muted'}>{ago(it.mtime)}</td>
              <td className={td}>
                <Location item={it} onLocation={onLocation} />
              </td>
              <td className="px-2 py-0.5">
                <StarButton item={it} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SEG_ON = 'bg-white text-ink shadow-[0_1px_2px_rgba(23,23,26,0.12)]';
const SEG_OFF = 'bg-transparent text-muted hover:text-ink';

export default function Browse({ items, allCount, heading, chips, type, onType, q, onQ, view, onView, sort, onSort, status, density, onClear, onOpenPalette, onLocation, selected, onToggle, onSelectAll }) {
  const cap = status.capture;
  const pct = cap.total ? Math.round(((cap.done + cap.failed) / cap.total) * 100) : 0;
  const minCol = density === 'compact' ? 200 : 248;

  return (
    <main className="flex-[999_1_560px] min-w-0 flex flex-col bg-panel min-h-screen">
      <div className="min-h-14 box-border px-6 py-2.5 border-b border-line flex flex-wrap items-center gap-3 bg-white">
        <label className="flex-[1_1_320px] max-w-[520px] h-[34px] box-border pl-2.5 pr-2 border border-line-2/80 rounded-lg bg-ground flex items-center gap-2 text-muted focus-within:border-ink/40">
          <Search size={15} />
          <input
            type="search"
            value={q}
            onChange={(e) => onQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && onQ('')}
            aria-label="Search"
            placeholder="Search by name, project, tag or person"
            className="flex-1 min-w-0 h-full border-0 outline-none focus-visible:outline-none bg-transparent text-[13px] text-ink"
          />
          <button onClick={onOpenPalette} className={`${mono} text-[11px] text-ink-3 border border-line-2 rounded px-1.5 py-px bg-white`} aria-label="Open quick find">
            ⌘K
          </button>
        </label>
        <div className="flex-1" />
        <label className="h-8 px-2.5 rounded-md flex items-center gap-1.5 text-ink-2 hover:bg-ground relative">
          <span className="text-muted">Sort</span>
          <select value={sort} onChange={(e) => onSort(e.target.value)} className="appearance-none bg-transparent font-medium text-ink pr-4 outline-none cursor-pointer">
            <option value="modified">Modified</option>
            <option value="name">Name</option>
            <option value="project">Project</option>
          </select>
          <ChevronDown size={12} className="absolute right-2.5 pointer-events-none" />
        </label>
        <div role="group" aria-label="View" className="flex p-0.5 gap-0.5 border border-line-2/80 rounded-lg bg-ground">
          <button onClick={() => onView('grid')} aria-label="Grid view" aria-pressed={view === 'grid'} className={`w-[30px] h-7 rounded-md flex items-center justify-center ${view === 'grid' ? SEG_ON : SEG_OFF}`}>
            <Grid size={15} />
          </button>
          <button onClick={() => onView('list')} aria-label="List view" aria-pressed={view === 'list'} className={`w-[30px] h-7 rounded-md flex items-center justify-center ${view === 'list' ? SEG_ON : SEG_OFF}`}>
            <List size={15} />
          </button>
        </div>
      </div>

      {cap.active && cap.total > 0 && (
        <div className="px-6 py-3 border-b border-line bg-white flex flex-col gap-2">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="font-medium">Capturing thumbnails</span>
            <span className={`${mono} text-[12px] text-ink-3`}>
              {cap.done + cap.failed} of {cap.total}
            </span>
            {cap.failed > 0 && <span className="text-[12px] text-warn-ink">{cap.failed} failed</span>}
          </div>
          <div role="progressbar" aria-label="Capture progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-1 rounded-sm bg-line-3 overflow-hidden">
            <div className="h-full bg-ink rounded-sm transition-[width] duration-300" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      <div className="px-6 pt-6 flex flex-col gap-4">
        <div className="flex items-baseline gap-2.5">
          <h1 className="m-0 text-[20px] font-semibold tracking-[-0.015em]">{heading}</h1>
          <span className={`${mono} text-[12px] text-muted`}>{items.length}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.key}
              onClick={() => onType(c.key)}
              aria-pressed={type === c.key}
              className={`h-[30px] px-3 rounded-full border text-[12.5px] font-medium flex items-center gap-[7px] ${type === c.key ? 'bg-ink border-ink text-white' : 'bg-white border-line-2/80 text-ink hover:border-line-2'}`}
            >
              {c.label}
              <span className={`${mono} text-[11px] font-normal ${type === c.key ? 'text-[#C4C3BE]' : 'text-muted'}`}>{c.count}</span>
            </button>
          ))}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="m-6 py-16 px-6 border border-dashed border-line-2 rounded-[10px] flex flex-col items-center gap-2.5 text-center">
          {allCount === 0 ? (
            <>
              <div className="font-medium text-[14px]">No items yet</div>
              <div className="text-muted max-w-[360px]">Shelf picks up folders with an index.html, folders of images, and video files. Add some to a watched folder and they’ll show up here.</div>
            </>
          ) : (
            <>
              <div className="font-medium text-[14px]">Nothing matches</div>
              <div className="text-muted max-w-[320px]">Try a different search, or clear filters to see everything on the shelf.</div>
              <button onClick={onClear} className="mt-1.5 h-8 px-3.5 border border-line-2 rounded-[7px] bg-white font-medium">
                Clear filters
              </button>
            </>
          )}
        </div>
      ) : view === 'grid' ? (
        <div className={`px-6 pt-5 ${selected.size ? 'pb-28' : 'pb-8'} grid gap-x-5 gap-y-6`} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${minCol}px, 100%), 1fr))` }}>
          {items.map((it) => (
            <Card key={it.id} item={it} picked={selected.has(it.id)} anyPicked={selected.size > 0} onToggle={onToggle} />
          ))}
        </div>
      ) : (
        <div className={`px-6 pt-4 ${selected.size ? 'pb-28' : 'pb-8'}`}>
          <Table items={items} onLocation={onLocation} selected={selected} onToggle={onToggle} onSelectAll={onSelectAll} />
        </div>
      )}
    </main>
  );
}

export { KIND_LABEL };
