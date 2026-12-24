import { useState } from 'react';
import { api } from './lib.js';
import { X } from './icons.jsx';

const input = 'h-8 w-36 min-w-0 px-2.5 border border-line-2 rounded-md bg-white text-[12.5px] outline-none focus:border-ink/40';
const btn = 'h-8 px-2.5 rounded-md border border-line-2 bg-white text-[12.5px] font-medium hover:bg-panel disabled:opacity-40 disabled:hover:bg-white';

// Floats above the grid while items are selected. Writes each item's
// shelf.json through one request, then clears the selection.
export default function BulkBar({ ids, total, onSelectAll, onClear, onChanged }) {
  const [project, setProject] = useState('');
  const [type, setType] = useState('');
  const [tag, setTag] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const run = (patch) => {
    setBusy(true);
    setMsg(null);
    api
      .bulkUpdate(ids, patch)
      .then((r) => {
        onChanged();
        if (r.failed.length) {
          setMsg(`Updated ${r.updated}. ${r.failed.length} couldn’t be saved: ${r.failed[0].error}`);
        } else {
          setProject('');
          setType('');
          setTag('');
          onClear();
        }
      })
      .catch((e) => setMsg(e.message))
      .finally(() => setBusy(false));
  };

  const merge = () => {
    setBusy(true);
    setMsg(null);
    api
      .merge(ids)
      .then(() => {
        onChanged();
        onClear();
      })
      .catch((e) => setMsg(e.message))
      .finally(() => setBusy(false));
  };

  const ty = type.trim();
  const t = tag.trim();
  const p = project.trim();

  return (
    <div
      role="region"
      aria-label="Edit selected artifacts"
      onKeyDown={(e) => e.key === 'Escape' && onClear()}
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-32px)] px-3 py-2.5 rounded-xl bg-white flex flex-wrap items-center gap-x-4 gap-y-2 shadow-[0_0_0_1px_rgba(23,23,26,0.08),0_12px_40px_rgba(23,23,26,0.18)]"
    >
      <div className="flex items-center gap-2.5">
        <span className="font-medium">{ids.length} selected</span>
        {ids.length < total && (
          <button onClick={onSelectAll} className="text-ink-2 underline underline-offset-2">
            Select all {total}
          </button>
        )}
      </div>

      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (p) run({ project: p });
        }}
      >
        <input value={project} onChange={(e) => setProject(e.target.value)} list="shelf-projects" aria-label="Project" placeholder="Project" className={input} />
        <button type="submit" disabled={busy || !p} className={btn}>
          Set project
        </button>
        <button type="button" disabled={busy} onClick={() => run({ project: '' })} title="Clear the project and use the folder name again" className={btn}>
          Reset
        </button>
      </form>

      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (ty) run({ type: ty });
        }}
      >
        <input value={type} onChange={(e) => setType(e.target.value)} list="shelf-types" aria-label="Type" placeholder="Type" className={input} />
        <button type="submit" disabled={busy || !ty} className={btn}>
          Set type
        </button>
        <button type="button" disabled={busy} onClick={() => run({ type: '' })} title="Clear the type" className={btn}>
          Clear
        </button>
      </form>

      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (t) run({ addTags: [t] });
        }}
      >
        <input value={tag} onChange={(e) => setTag(e.target.value)} list="shelf-tags" aria-label="Tag" placeholder="Tag" className={input} />
        <button type="submit" disabled={busy || !t} className={btn}>
          Add tag
        </button>
        <button type="button" disabled={busy || !t} onClick={() => run({ removeTags: [t] })} className={btn}>
          Remove tag
        </button>
      </form>

      <button
        type="button"
        disabled={busy || ids.length < 2}
        onClick={merge}
        title="Combine the selected HTML artifacts into one with a version history"
        className={btn}
      >
        Merge as versions
      </button>

      {msg && <span className="text-warn-ink max-w-[320px]">{msg}</span>}

      <button onClick={onClear} aria-label="Clear selection" className="w-8 h-8 -mr-1 rounded-md flex items-center justify-center text-ink-3 hover:bg-hover/60">
        <X size={12} />
      </button>
    </div>
  );
}
