import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, PanelRight, External, Reload, Star, Play, Pause, Loop, X, Alert, Spinner } from './icons.jsx';
import { api, go, usePref, stamp, bytes, clock, initials, copyText, copyImageOf, useToast, isTyping, kindLabel } from './lib.js';

const SEG_ON = 'bg-white text-ink shadow-[0_1px_2px_rgba(23,23,26,0.12)]';
const SEG_OFF = 'bg-transparent text-ink-3 hover:text-ink';
const mono = 'font-mono';

function Segmented({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex p-0.5 gap-0.5 border border-line-2/80 rounded-lg bg-ground">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`h-7 px-2.5 rounded-md text-[12.5px] font-medium flex items-center gap-1.5 ${value === o.value ? SEG_ON : SEG_OFF}`}
        >
          {o.label}
          {o.hint && <span className={`${mono} text-[11px] font-normal text-muted`}>{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------- stages ----------
const VIEWPORTS = [
  { value: 'desktop', label: 'Desktop', hint: '100%', width: '100%' },
  { value: 'tablet', label: 'Tablet', hint: '834', width: '834px' },
  { value: 'phone', label: 'Phone', hint: '390', width: '390px' },
];

function ProtoStage({ item, viewport, version, edit, frameRef }) {
  const [key, setKey] = useState(0);
  const v = (item.versions || []).find((x) => x.tag === version);
  const url = v ? v.url : item.url;
  const width = VIEWPORTS.find((x) => x.value === viewport).width;
  const notBuilt = item.build && item.thumb.status !== 'done' && !item.thumbUrl;
  return (
    <section aria-label="Preview" className="stage-dots flex-[999_1_560px] min-w-0 box-border px-8 pt-5 pb-8 flex flex-col items-center gap-3">
      <div className="max-w-full flex items-center gap-2 text-ink-3" style={{ width }}>
        <span className="w-1.5 h-1.5 rounded-full bg-focus flex-none" />
        <span className={`${mono} text-[11.5px] truncate`}>{url.replace(/^http:\/\//, '')}</span>
        <div className="flex-1" />
        {edit.can && !edit.editing && (
          <>
            {edit.backup && (
              <button onClick={edit.onRevert} title="Put back the file as it was before your last edit" className="h-7 px-2 text-[12px] text-ink-2 underline underline-offset-2">
                Revert last edit
              </button>
            )}
            <button onClick={edit.onStart} className="h-7 px-2.5 rounded-md border border-line-2 bg-white text-[12.5px] font-medium text-ink hover:bg-panel">
              Edit text
            </button>
          </>
        )}
        {edit.editing && (
          <>
            <span className="text-[12px] text-ink-2 truncate">{edit.dirty ? 'Unsaved changes' : 'Click into the text to edit. Hover a block to remove it.'}</span>
            <button onClick={edit.onCancel} disabled={edit.saving} className="h-7 px-2.5 rounded-md text-[12.5px] text-ink-2 hover:bg-black/5">
              Cancel
            </button>
            <button onClick={edit.onSave} disabled={edit.saving || !edit.dirty} className="h-7 px-2.5 rounded-md bg-ink text-white text-[12.5px] font-medium disabled:opacity-40">
              {edit.saving ? 'Saving…' : 'Save'}
            </button>
          </>
        )}
        <button onClick={() => setKey((k) => k + 1)} aria-label="Reload preview" className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5">
          <Reload size={14} />
        </button>
      </div>
      <div className="max-w-full flex-1 min-h-[600px] bg-white rounded-[10px] shadow-[0_0_0_1px_rgba(23,23,26,0.07),0_12px_40px_rgba(23,23,26,0.10)] overflow-hidden relative" style={{ width }}>
        {notBuilt && item.thumb.status === 'failed' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-8 text-ink-3">
            <Alert size={18} />
            <div className="font-medium text-ink">Not built yet</div>
            <div className="max-w-[360px]">{item.thumb.error}</div>
          </div>
        ) : (
          <iframe
            key={`${key}${url}${edit.editing}${edit.rev}`}
            ref={frameRef}
            src={edit.editing ? `${url}?shelf-edit=1` : edit.can ? `${url}?shelf-view=1` : url}
            onLoad={edit.editing ? edit.onFrameLoad : edit.can ? edit.onViewLoad : undefined}
            title={item.title}
            className="absolute inset-0 w-full h-full border-0"
          />
        )}
      </div>
    </section>
  );
}

function ImagesStage({ item, index, onIndex, zoom, mediaRef }) {
  const name = item.images[index];
  return (
    <section aria-label="Image" className="stage-dots flex-[999_1_560px] min-w-0 box-border px-8 pt-5 pb-6 flex flex-col items-center gap-3">
      <div className="w-full max-w-[1100px] flex items-center gap-2.5 text-ink-3">
        <span className={`${mono} text-[11.5px] text-ink`}>{name}</span>
        <span className={`${mono} text-[11.5px]`}>
          {index + 1} / {item.images.length}
        </span>
        <div className="flex-1" />
        <span className={`${mono} text-[11.5px]`}>← → images</span>
      </div>
      <div className={`w-full max-w-[1100px] flex-1 min-h-[520px] rounded-[10px] bg-white/60 shadow-[0_0_0_1px_rgba(23,23,26,0.07)] relative ${zoom === 'full' ? 'overflow-auto' : 'overflow-hidden'}`}>
        <img
          ref={mediaRef}
          src={item.imageUrls[index]}
          alt={name}
          className={zoom === 'full' ? 'block max-w-none m-auto' : 'absolute inset-0 w-full h-full object-contain p-4 box-border'}
        />
      </div>
      {item.images.length > 1 && (
        <div className="w-full max-w-[1100px] overflow-x-auto">
          <div role="listbox" aria-label="Images" className="flex gap-2.5 px-0.5 py-1">
            {item.images.map((n, i) => (
              <button key={n} role="option" aria-selected={i === index} onClick={() => onIndex(i)} className="flex-none w-32 p-0 border-0 bg-transparent flex flex-col gap-1.5 text-left">
                <span
                  className="block w-32 h-20 rounded-md overflow-hidden bg-white"
                  style={{ boxShadow: i === index ? '0 0 0 2px #17171A' : 'inset 0 0 0 1px rgba(23,23,26,0.08)' }}
                >
                  <img src={item.imageUrls[i]} alt="" loading="lazy" className="w-full h-full object-cover object-top" />
                </span>
                <span className={`${mono} text-[11px] truncate ${i === index ? 'text-ink' : 'text-muted'}`}>{n}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

const SPEEDS = [0.5, 1, 1.5, 2];

function DocStage({ item }) {
  return (
    <section aria-label="Document" className="stage-dots flex-[999_1_560px] min-w-0 box-border px-8 py-6 flex items-center justify-center">
      <div className="max-w-[420px] text-center flex flex-col items-center gap-3 text-ink-3">
        <span className={`${mono} px-2 py-1 rounded bg-white text-ink-2 shadow-[inset_0_0_0_1px_rgba(23,23,26,0.08)]`}>{item.ext}</span>
        <div className="text-ink font-medium">No preview for Word documents</div>
        <div>Open it in your default app, or copy its link to share it.</div>
      </div>
    </section>
  );
}

function VideoStage({ item, mediaRef }) {
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(item.meta?.duration || 0);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(true);
  const v = () => mediaRef.current;

  useEffect(() => {
    const el = v();
    if (el) {
      el.playbackRate = speed;
      el.loop = loop;
    }
  }, [speed, loop]);

  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey) return;
      if (e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggle = () => {
    const el = v();
    if (!el) return;
    if (el.paused) el.play();
    else el.pause();
  };

  const portrait = item.meta?.height > item.meta?.width;
  return (
    <section aria-label="Video" className="stage-dots flex-[999_1_560px] min-w-0 box-border px-8 py-6 flex flex-col items-center gap-4">
      <div className={`relative rounded-[14px] overflow-hidden bg-[#111] shadow-[0_0_0_1px_rgba(23,23,26,0.07),0_16px_48px_rgba(23,23,26,0.14)] flex items-center justify-center ${portrait ? 'h-[680px] max-h-[70vh] aspect-[9/19.5]' : 'w-full max-w-[1100px] aspect-video'}`}>
        <video
          ref={mediaRef}
          src={item.mediaUrl}
          className="w-full h-full object-contain"
          playsInline
          preload="metadata"
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)}
          onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)}
        />
        {!playing && (
          <button onClick={toggle} aria-label="Play" className="absolute inset-0 flex items-center justify-center bg-black/10">
            <span className="w-14 h-14 rounded-full bg-[rgba(23,23,26,0.78)] text-white flex items-center justify-center">
              <Play size={18} />
            </span>
          </button>
        )}
      </div>
      <div className="w-[560px] max-w-full box-border px-2.5 py-2 rounded-[10px] bg-white shadow-[0_0_0_1px_rgba(23,23,26,0.07)] flex items-center gap-2.5">
        <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="w-8 h-8 rounded-[7px] bg-ink text-white flex items-center justify-center flex-none">
          {playing ? <Pause /> : <Play />}
        </button>
        <span className={`${mono} text-[11.5px] w-9 text-right`}>{clock(t)}</span>
        <input
          type="range"
          min="0"
          max={dur || 0}
          step="0.05"
          value={Math.min(t, dur || 0)}
          onChange={(e) => {
            const el = v();
            if (el) el.currentTime = Number(e.target.value);
            setT(Number(e.target.value));
          }}
          aria-label="Seek"
          className="flex-1 min-w-0 m-0"
        />
        <span className={`${mono} text-[11.5px] text-muted w-9`}>{clock(dur)}</span>
        <button onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} aria-label="Playback speed" className={`h-8 min-w-11 px-2 border border-line-2/80 rounded-[7px] bg-white ${mono} text-[11.5px]`}>
          {speed}×
        </button>
        <button onClick={() => setLoop(!loop)} aria-label="Loop" aria-pressed={loop} className={`w-8 h-8 rounded-[7px] border flex items-center justify-center ${loop ? 'bg-ink border-ink text-white' : 'bg-white border-line-2/80 text-ink'}`}>
          <Loop size={14} />
        </button>
      </div>
    </section>
  );
}

// ---------- details panel ----------
function Field({ value, onSave, placeholder, className = '', label, list }) {
  const [v, setV] = useState(value || '');
  useEffect(() => setV(value || ''), [value]);
  const commit = () => {
    if ((v || '') !== (value || '')) onSave(v);
  };
  return (
    <input
      aria-label={label}
      list={list}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setV(value || '');
          e.currentTarget.blur();
        }
      }}
      className={`min-w-0 w-full bg-transparent border border-transparent rounded-md -mx-1.5 px-1.5 hover:border-line focus:border-line-2 focus:bg-white outline-none ${className}`}
    />
  );
}

function Tags({ tags, onSave }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const add = () => {
    const t = draft.trim();
    if (t && !tags.includes(t)) onSave([...tags, t]);
    setDraft('');
    setAdding(false);
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((t) => (
        <span key={t} className="h-[26px] pl-2.5 pr-1 rounded-full bg-[#F4F3F0] flex items-center gap-1 text-[12px]">
          {t}
          <button onClick={() => onSave(tags.filter((x) => x !== t))} aria-label={`Remove tag ${t}`} className="w-5 h-5 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-hover">
            <X size={10} />
          </button>
        </span>
      ))}
      {adding ? (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
            if (e.key === 'Escape') {
              setDraft('');
              setAdding(false);
            }
          }}
          aria-label="New tag"
          list="shelf-tags"
          className="h-[26px] w-28 px-2.5 rounded-full border border-line-2 text-[12px] outline-none"
        />
      ) : (
        <button onClick={() => setAdding(true)} className="h-[26px] px-2.5 border border-dashed border-[#CFCEC9] rounded-full bg-transparent text-ink-3 text-[12px]">
          Add tag
        </button>
      )}
    </div>
  );
}

function Notes({ value, onSave }) {
  const [v, setV] = useState(value || '');
  useEffect(() => setV(value || ''), [value]);
  return (
    <textarea
      id="notes"
      rows={4}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== (value || '') && onSave(v)}
      placeholder="What changed, what to test, open questions"
      className="resize-y box-border w-full px-3 py-2.5 border border-line-2/80 rounded-lg bg-panel text-[13px] leading-[1.45] text-ink outline-none focus:border-line-2 focus:bg-white"
    />
  );
}

const HL_DOT = { yellow: '#f5c400', green: '#3fbf5f', blue: '#4b9bff', pink: '#f0609f' };

const secondaryBtn = 'flex-1 min-w-0 h-9 px-2 border border-line-2 rounded-lg bg-white font-medium whitespace-nowrap hover:bg-panel';

// Whether an html file counts as a document or a prototype. Auto lets Shelf
// guess; the guess is shown as the current answer so you can see what it chose.
function TypeChoice({ item, onPick }) {
  const opts = [
    { value: '', label: 'Auto' },
    { value: 'document', label: 'Document' },
    { value: 'prototype', label: 'Prototype' },
  ];
  const cur = item.type || '';
  return (
    <div className="flex flex-col gap-1">
      <Segmented label="Treat as" options={opts} value={cur} onChange={onPick} />
      {!cur && <span className="text-[11.5px] text-muted">Shelf guesses: {item.isDoc ? 'document' : 'prototype'}</span>}
    </div>
  );
}

function Panel({ item, version, onVersion, hl, onPrimary, primaryLabel, toast }) {
  const save = (patch) => api.updateItem(item.id, patch).then(() => toast('Saved to shelf.json'), (e) => toast(e.message));
  // The link follows the version on screen, falling back to the item itself.
  const shareUrl = (item.versions || []).find((v) => v.tag === version)?.shareUrl || item.shareUrl;
  const typeLine =
    item.kind === 'proto'
      ? item.build
        ? 'Prototype, built'
        : 'HTML prototype'
      : item.kind === 'images'
        ? `Image set · ${item.images.length} ${item.images[0].split('.').pop().toUpperCase()}`
        : item.kind === 'doc'
          ? `Word document · ${item.ext}`
          : `Video · ${item.ext}`;
  const sizeLine = item.kind === 'video' && item.meta?.width ? `${item.meta.width}×${item.meta.height} · ${bytes(item.size)}` : `${bytes(item.size)}${item.files > 1 ? ` · ${item.files} files` : ''}`;

  return (
    <aside className="flex-[1_1_320px] max-w-full lg:max-w-[360px] box-border p-5 border-l border-line bg-white flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-start gap-2">
          <Field label="Title" value={item.title} onSave={(title) => save({ title })} className="text-[17px] font-semibold tracking-[-0.01em] h-8" />
          <button
            onClick={() => api.star(item.id, !item.starred)}
            aria-label={item.starred ? 'Unstar' : 'Star'}
            aria-pressed={item.starred}
            className={`w-8 h-8 -mr-1.5 rounded-md flex items-center justify-center flex-none hover:bg-hover/60 ${item.starred ? 'text-ink' : 'text-faint'}`}
          >
            <Star size={16} filled={item.starred} />
          </button>
        </div>
        <div className="text-muted">{[item.project, kindLabel(item)].filter(Boolean).join(' · ')}</div>
      </div>

      <div className="flex flex-col gap-2">
        <button onClick={onPrimary} className="w-full h-9 px-3 rounded-lg bg-ink text-white font-medium flex items-center justify-center gap-2 whitespace-nowrap hover:bg-black">
          {primaryLabel}
          {item.kind === 'proto' && <External size={13} />}
        </button>
        <div className="flex gap-2">
          <button onClick={() => api.reveal(item.id)} className={secondaryBtn}>
            Reveal
          </button>
          {shareUrl && (
            <button
              onClick={() => copyText(shareUrl).then((ok) => toast(ok ? 'Link copied' : 'Couldn’t copy'))}
              title="Copy the SharePoint link to this file"
              className={secondaryBtn}
            >
              Copy link
            </button>
          )}
          <button onClick={() => copyText(item.path).then((ok) => toast(ok ? 'Path copied' : 'Couldn’t copy'))} className={secondaryBtn}>
            Copy path
          </button>
        </div>
      </div>

      <dl className="m-0 grid grid-cols-[84px_minmax(0,1fr)] gap-y-2.5 gap-x-3 items-baseline">
        <dt className="text-muted">Type</dt>
        <dd className="m-0">{typeLine}</dd>
        {item.kind === 'proto' && (
          <>
            <dt className="text-muted">Treat as</dt>
            <dd className="m-0">
              <TypeChoice item={item} onPick={(type) => save({ type })} />
            </dd>
          </>
        )}
        {item.kind === 'proto' && (
          <>
            <dt className="text-muted">Entry</dt>
            <dd className={`m-0 ${mono} text-[12px]`}>{item.build ? 'npm run build' : item.entry}</dd>
          </>
        )}
        <dt className="text-muted">Path</dt>
        <dd className={`m-0 ${mono} text-[12px] break-all`}>{item.displayPath}</dd>
        <dt className="text-muted">Modified</dt>
        <dd className="m-0">{stamp(item.mtime)}</dd>
        <dt className="text-muted">Size</dt>
        <dd className="m-0">{sizeLine}</dd>
        <dt className="text-muted">Project</dt>
        <dd className="m-0">
          <Field label="Project" list="shelf-projects" value={item.project} placeholder="Add project" onSave={(project) => save({ project })} className="h-6" />
        </dd>
        <dt className="text-muted">Author</dt>
        <dd className="m-0 flex items-center gap-1.5">
          {item.author && <span className="w-[18px] h-[18px] rounded-full bg-hover text-ink-2 text-[9px] font-semibold flex items-center justify-center flex-none">{initials(item.author)}</span>}
          <Field label="Author" value={item.author} placeholder="Add author" onSave={(author) => save({ author })} className="h-6" />
        </dd>
      </dl>

      {(item.kind === 'proto' || item.kind === 'video') && (
        <div className="flex items-center gap-2 text-[12px] text-muted">
          {item.thumb.status === 'capturing' || item.thumb.status === 'queued' ? (
            <>
              <Spinner size={11} />
              <span className="flex-1">Capturing thumbnail</span>
            </>
          ) : item.thumb.status === 'failed' ? (
            <span className="flex-1 text-warn-ink">Thumbnail failed: {item.thumb.error}</span>
          ) : (
            <span className="flex-1">Thumbnail captured {item.thumb.at ? stamp(item.thumb.at).toLowerCase() : ''}</span>
          )}
          {item.build && (
            <a href={`/api/items/${item.id}/log`} target="_blank" rel="noreferrer" className="text-ink-2 underline underline-offset-2">
              Build log
            </a>
          )}
          <button onClick={() => api.recapture(item.id)} className="text-ink-2 underline underline-offset-2">
            Re-capture
          </button>
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        <div className="text-[12px] text-muted">Tags</div>
        <Tags tags={item.tags} onSave={(tags) => save({ tags })} />
      </div>

      {item.kind === 'proto' && item.versions.length > 1 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center pb-1">
            <div className="flex-1 text-[12px] text-muted">Versions</div>
            {item.group && (
              <button
                onClick={() => api.versionOp(item.id, { op: 'unmerge' }).then(() => toast('Unmerged'), (e) => toast(e.message))}
                className="text-[12px] text-ink-2 underline underline-offset-2"
              >
                Unmerge
              </button>
            )}
          </div>
          {item.versions.map((v) => (
            <div key={v.tag} className={`rounded-[7px] flex items-center ${version === v.tag ? 'bg-subtle' : 'hover:bg-panel'}`}>
              <button onClick={() => onVersion(v.tag)} aria-pressed={version === v.tag} className="h-10 px-2.5 min-w-0 flex-1 flex items-center gap-2.5 text-left">
                {item.group ? (
                  <>
                    <span className="min-w-0 flex-1 flex flex-col">
                      <span className="text-[12.5px] font-medium whitespace-nowrap">{stamp(v.mtime)}</span>
                      <span className="text-muted text-[11.5px] truncate">{v.note}</span>
                    </span>
                    {v.latest && <span className="text-[11px] font-medium text-ink-2 border border-line-2 rounded px-1.5">Latest</span>}
                  </>
                ) : (
                  <>
                    <span className={`${mono} text-[12px] font-medium min-w-[22px]`}>{v.tag}</span>
                    <span className="flex-1 text-ink-2 truncate">{v.note}</span>
                    <span className="text-muted text-[12px] whitespace-nowrap">{stamp(v.mtime).split(',')[0]}</span>
                  </>
                )}
              </button>
              {item.group && !v.latest && (
                <button
                  onClick={() => api.versionOp(item.id, { op: 'pin', tag: v.tag }).then(() => toast('Pinned as latest'), (e) => toast(e.message))}
                  className="h-10 px-2.5 text-[12px] text-ink-2 underline underline-offset-2 whitespace-nowrap"
                >
                  Pin as latest
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {hl && hl.list.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center pb-1">
            <div className="flex-1 text-[12px] text-muted">Highlights · {hl.list.length}</div>
            <button onClick={hl.onCopy} className="text-[12px] text-ink-2 underline underline-offset-2">
              Copy highlights
            </button>
          </div>
          {hl.list.map((h) => {
            const lost = hl.placed && !hl.placed.has(h.id);
            return (
              <div key={h.id} className="group flex items-start gap-2 rounded-[7px] px-2 py-1.5 hover:bg-panel">
                <span className="mt-1.5 w-2.5 h-2.5 rounded-full flex-none" style={{ background: HL_DOT[h.color] }} />
                <button onClick={() => hl.onGo(h.id)} disabled={lost} className={`min-w-0 flex-1 text-left ${lost ? 'text-muted' : ''}`}>
                  <span className="block line-clamp-2">“{h.exact}”</span>
                  {h.note && <span className="block text-[12px] text-ink-2 mt-0.5">{h.note}</span>}
                  {lost && <span className="block text-[11.5px] text-muted">Not found in the text anymore</span>}
                </button>
                <button onClick={() => hl.onRemove(h.id)} aria-label="Remove highlight" className="w-6 h-6 rounded-md flex items-center justify-center text-ink-3 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-hover/60">
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor="notes" className="text-[12px] text-muted">
          Notes
        </label>
        <Notes value={item.notes} onSave={(notes) => save({ notes })} />
      </div>

      <div className="mt-auto text-[11.5px] text-muted leading-relaxed">
        Details save to <span className={mono}>{item.kind === 'video' || item.kind === 'doc' || item.single ? item.displayPath.split('/').pop() + '.shelf.json' : 'shelf.json'}</span> next to the item, so they travel with it.
      </div>
    </aside>
  );
}

// ---------- shell ----------
export default function Viewer({ item, order }) {
  const [viewport, setViewport] = useState('desktop');
  // Focus mode hides the details panel so the item gets the whole width.
  const [focus, setFocus] = usePref('focus', false);
  const [version, setVersion] = useState(item.versions?.[0]?.tag);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState('fit');
  const [msg, toast] = useToast();
  const mediaRef = useRef(null);
  const frameRef = useRef(null);
  const pending = useRef(null);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [backup, setBackup] = useState(null);
  const [rev, setRev] = useState(0);
  const canEdit = item.kind === 'proto' && item.isDoc && !item.build;
  const [highlights, setHighlights] = useState([]);
  const [placed, setPlaced] = useState(null);
  const hlRef = useRef([]);
  hlRef.current = highlights;
  const hlVersion = item.group ? version : undefined;
  const frameOrigin = () => {
    const v = (item.versions || []).find((x) => x.tag === version);
    return new URL(v ? v.url : item.url).origin;
  };

  useEffect(() => {
    setVersion(item.versions?.[0]?.tag);
    setIndex(0);
    setEditing(false);
    setDirty(false);
  }, [item.id]);

  const loadBackup = () => {
    if (!canEdit) return setBackup(null);
    api.editInfo(item.id, item.group ? version : undefined).then((r) => setBackup(r.backup), () => setBackup(null));
  };
  useEffect(loadBackup, [item.id, version, canEdit, rev]);

  useEffect(() => {
    setHighlights([]);
    setPlaced(null);
    if (!canEdit) return;
    api.highlights(item.id, hlVersion).then((r) => setHighlights(r.highlights), () => {});
  }, [item.id, version, canEdit]);

  // Each send is numbered so a "found / not found" answer is only trusted for the list it was computed from.
  const seq = useRef(0);
  const sendHighlights = () => {
    seq.current += 1;
    setPlaced(null);
    frameRef.current?.contentWindow?.postMessage({ type: 'shelf-hl:set', highlights: hlRef.current, seq: seq.current }, frameOrigin());
  };
  useEffect(() => {
    if (!editing) sendHighlights();
  }, [highlights]);

  const changeHighlight = (body) =>
    api.highlightOp(item.id, { version: hlVersion, ...body }).then(
      (r) => setHighlights(r.highlights),
      (e) => toast(e.message)
    );

  // Messages from the highlighter running inside the document while reading.
  useEffect(() => {
    if (editing || !canEdit) return;
    const onMessage = (e) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow || e.origin !== frameOrigin()) return;
      const m = e.data || {};
      if (m.type === 'shelf-hl:create') changeHighlight({ op: 'add', highlight: m.highlight });
      else if (m.type === 'shelf-hl:update') changeHighlight({ op: 'update', id: m.id, color: m.color, note: m.note });
      else if (m.type === 'shelf-hl:remove') changeHighlight({ op: 'remove', id: m.id });
      else if (m.type === 'shelf-hl:copy') copyText(m.text).then((ok) => toast(ok ? 'Copied' : 'Couldn’t copy'));
      else if (m.type === 'shelf-hl:placed' && m.seq === seq.current) setPlaced(new Set(m.ids));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  });

  const goToHighlight = (id) => frameRef.current?.contentWindow?.postMessage({ type: 'shelf-hl:goto', id }, frameOrigin());
  const copyHighlights = () => {
    const lines = highlights.map((h) => `- “${h.exact}”${h.note ? ` — ${h.note}` : ''}`);
    copyText(`${item.title}\n${lines.join('\n')}`).then((ok) => toast(ok ? 'Highlights copied' : 'Couldn’t copy'));
  };

  // Messages from the editor script running inside the document.
  useEffect(() => {
    if (!editing) return;
    const onMessage = (e) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow || e.origin !== frameOrigin()) return;
      const m = e.data || {};
      if (m.type === 'shelf-edit:changed') setDirty(true);
      else if (m.type === 'shelf-edit:save-request') save();
      else if (m.type === 'shelf-edit:result' && pending.current) pending.current(m);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  });

  const collect = () =>
    new Promise((resolve) => {
      pending.current = resolve;
      frameRef.current.contentWindow.postMessage({ type: 'shelf-edit:collect' }, frameOrigin());
      setTimeout(() => resolve({ ok: false, error: 'The document didn’t respond.' }), 5000);
    });

  const save = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    try {
      const r = await collect();
      if (!r.ok) return toast(r.error);
      const out = await api.editDoc(item.id, { version: item.group ? version : undefined, mtime: r.mtime, edits: r.edits, deletes: r.deletes });
      const parts = [out.edits && `${out.edits} edit${out.edits > 1 ? 's' : ''}`, out.removed && `${out.removed} removed`].filter(Boolean);
      toast(parts.length ? `Saved · ${parts.join(', ')}` : 'No changes');
      setEditing(false);
      setDirty(false);
      setRev((n) => n + 1);
    } catch (e) {
      toast(e.message);
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    if (dirty && !window.confirm('Discard your unsaved edits?')) return;
    setEditing(false);
    setDirty(false);
  };

  const revert = () => {
    if (!window.confirm('Put the file back as it was before your last edit?')) return;
    api.revertEdit(item.id, item.group ? version : undefined).then(
      () => {
        toast('Reverted');
        setRev((n) => n + 1);
      },
      (e) => toast(e.message)
    );
  };

  const edit = {
    can: canEdit,
    editing,
    dirty,
    saving,
    backup,
    rev,
    onStart: () => setEditing(true),
    onCancel: cancel,
    onSave: save,
    onRevert: revert,
    onViewLoad: () => sendHighlights(),
    onFrameLoad: () => frameRef.current?.contentWindow?.postMessage({ type: 'shelf-edit:start' }, frameOrigin()),
  };

  const pos = order.indexOf(item.id);
  const prev = pos > 0 ? order[pos - 1] : null;
  const next = pos >= 0 && pos < order.length - 1 ? order[pos + 1] : null;

  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') go('/');
      else if (e.key === 'f' || e.key === 'F') setFocus((v) => !v);
      else if ((e.key === 'j' || e.key === 'J') && next) go(`/item/${next}`);
      else if ((e.key === 'k' || e.key === 'K') && prev) go(`/item/${prev}`);
      else if (item.kind === 'images' && e.key === 'ArrowRight') setIndex((i) => Math.min(item.images.length - 1, i + 1));
      else if (item.kind === 'images' && e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, next, prev]);

  const primary =
    item.kind === 'proto'
      ? { label: 'Open in browser', run: () => api.open(item.id, { version }) }
      : item.kind === 'doc'
        ? { label: 'Open', run: () => api.open(item.id) }
      : item.kind === 'images'
        ? { label: 'Copy image', run: () => copyImageOf(mediaRef.current).then((ok) => toast(ok ? 'Image copied' : 'Couldn’t copy image')) }
        : { label: 'Copy current frame', run: () => copyImageOf(mediaRef.current).then((ok) => toast(ok ? 'Frame copied' : 'Couldn’t copy frame')) };

  return (
    <div className="min-h-screen bg-ground flex flex-col">
      <header className="min-h-14 box-border px-5 py-2.5 border-b border-line bg-white flex flex-wrap items-center gap-3">
        <a href="#/" className="h-8 pl-1.5 pr-2.5 rounded-md flex items-center gap-1.5 no-underline text-ink-2 hover:bg-ground">
          <ChevronLeft />
          All items
        </a>
        <span className="w-px h-5 bg-line" />
        <div className="flex items-center gap-2 min-w-0">
          {item.project && <span className="text-muted whitespace-nowrap">{item.project}</span>}
          {item.project && (
            <span className="text-[#A9A8A3]" aria-hidden="true">
              /
            </span>
          )}
          <span className="font-medium truncate">{item.title}</span>
        </div>
        <div className="flex-1" />
        {item.kind === 'proto' && <Segmented label="Viewport" options={VIEWPORTS} value={viewport} onChange={setViewport} />}
        {item.kind === 'images' && (
          <Segmented
            label="Zoom"
            options={[
              { value: 'fit', label: 'Fit' },
              { value: 'full', label: '100%' },
            ]}
            value={zoom}
            onChange={setZoom}
          />
        )}
        <div className="flex-1" />
        <button
          onClick={() => setFocus((v) => !v)}
          aria-pressed={focus}
          aria-label="Focus mode (F)"
          title={focus ? 'Show details (F)' : 'Focus mode: hide details (F)'}
          className={`w-8 h-8 border rounded-[7px] flex items-center justify-center ${focus ? 'border-ink bg-ink text-white' : 'border-line-2/80 bg-white text-ink hover:bg-panel'}`}
        >
          <PanelRight size={14} />
        </button>
        <div className="flex items-center gap-1">
          {pos >= 0 && (
            <span className={`${mono} text-[11.5px] text-muted pr-1.5`}>
              {pos + 1} / {order.length}
            </span>
          )}
          <button onClick={() => prev && go(`/item/${prev}`)} disabled={!prev} aria-label="Previous item (K)" className="w-8 h-8 border border-line-2/80 rounded-[7px] bg-white flex items-center justify-center text-ink disabled:text-[#C9C8C3]">
            <ChevronLeft size={14} />
          </button>
          <button onClick={() => next && go(`/item/${next}`)} disabled={!next} aria-label="Next item (J)" className="w-8 h-8 border border-line-2/80 rounded-[7px] bg-white flex items-center justify-center text-ink disabled:text-[#C9C8C3]">
            <ChevronRight size={14} />
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-wrap">
        {item.kind === 'proto' && <ProtoStage item={item} viewport={viewport} version={version} edit={edit} frameRef={frameRef} />}
        {item.kind === 'images' && <ImagesStage item={item} index={index} onIndex={setIndex} zoom={zoom} mediaRef={mediaRef} />}
        {item.kind === 'doc' && <DocStage item={item} />}
        {item.kind === 'video' && <VideoStage key={item.id} item={item} mediaRef={mediaRef} />}
        {!focus && <Panel item={item} version={version} onVersion={setVersion} hl={canEdit && { list: highlights, placed, onGo: goToHighlight, onRemove: (id) => changeHighlight({ op: 'remove', id }), onCopy: copyHighlights }} onPrimary={primary.run} primaryLabel={primary.label} toast={toast} />}
      </div>

      {msg && (
        <div role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 px-3.5 py-2 rounded-lg bg-ink text-white text-[12.5px] shadow-lg">
          {msg}
        </div>
      )}
    </div>
  );
}
