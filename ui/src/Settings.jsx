import { useEffect, useState } from 'react';
import { Plus } from './icons.jsx';
import { api, ago } from './lib.js';

const mono = 'font-mono';
const SEG_ON = 'bg-white text-ink shadow-[0_1px_2px_rgba(23,23,26,0.12)]';
const SEG_OFF = 'bg-transparent text-ink-3 hover:text-ink';
const inputCls = `h-8 box-border px-2.5 border border-line-2 rounded-[7px] bg-white ${mono} text-[12.5px] outline-none focus:border-ink/40`;

function Row({ title, hint, htmlFor, children }) {
  return (
    <div className="py-3.5 border-t border-line-3 flex flex-wrap items-center gap-x-6 gap-y-2.5">
      <div className="flex-[1_1_280px] flex flex-col gap-[3px]">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="font-medium">
            {title}
          </label>
        ) : (
          <span className="font-medium">{title}</span>
        )}
        {hint && <span className="text-muted leading-[1.5]">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Switch({ on, onChange, label }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`w-10 h-6 flex-none p-0.5 rounded-full flex transition-colors ${on ? 'bg-ink justify-end' : 'bg-[#CFCEC9] justify-start'}`}
    >
      <span className="w-5 h-5 rounded-full bg-white shadow-[0_1px_2px_rgba(23,23,26,0.25)]" />
    </button>
  );
}

function NumberInput({ id, value, onSave, width = 72 }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return (
    <input
      id={id}
      inputMode="numeric"
      value={v}
      onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))}
      onBlur={() => v !== String(value) && v !== '' && onSave(Number(v))}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={inputCls + ' text-right'}
      style={{ width }}
    />
  );
}

function TextInput({ id, value, onSave }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input id={id} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className={inputCls + ' w-full h-[34px]'} />;
}

const SIZES = [
  [1280, 800],
  [1440, 900],
  [1920, 1080],
];

export default function Settings({ config, status, onAddFolder, refresh }) {
  const [ignore, setIgnore] = useState(config.ignore.join('\n'));
  const [error, setError] = useState(null);
  useEffect(() => setIgnore(config.ignore.join('\n')), [config.ignore.join('\n')]);

  const save = (patch) =>
    api.saveConfig(patch).then(
      () => {
        setError(null);
        refresh();
      },
      (e) => setError(e.message)
    );
  const c = config.capture;

  return (
    <main className="flex-[999_1_560px] min-w-0 bg-panel min-h-screen">
      <div className="max-w-[760px] box-border px-10 pt-10 pb-16 flex flex-col gap-9">
        <div className="flex items-baseline gap-3">
          <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Settings</h1>
          {error && <span className="text-warn-ink">{error}</span>}
        </div>

        <section aria-labelledby="s-folders" className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <h2 id="s-folders" className="flex-1 m-0 text-[14px] font-semibold">
              Watched folders
            </h2>
            <button onClick={onAddFolder} className="h-8 px-3 border border-line-2 rounded-[7px] bg-white font-medium flex items-center gap-1.5 hover:bg-panel">
              <Plus size={13} />
              Add folder
            </button>
          </div>
          <div className="border border-line rounded-[10px] bg-white overflow-hidden">
            {config.folders.length === 0 && <div className="px-4 py-4 text-muted">No folders yet.</div>}
            {config.folders.map((f, i) => (
              <div key={f.path} className={`min-h-[52px] py-2 pl-4 pr-2 box-border flex flex-wrap items-center gap-x-4 gap-y-2 ${i ? 'border-t border-line-3' : ''}`}>
                <span className={`flex-[1_1_220px] ${mono} text-[12.5px] break-all`} title={f.path}>
                  {f.display}
                  {!f.exists && <span className="ml-2 font-sans text-warn-ink">missing</span>}
                </span>
                <span className="text-muted whitespace-nowrap">{f.count} items</span>
                <button onClick={() => api.removeFolder(f.path).then(refresh)} aria-label={`Stop watching ${f.display}`} className="h-8 px-2.5 rounded-md text-ink-3 hover:bg-ground">
                  Remove
                </button>
              </div>
            ))}
          </div>
          <div className="text-[12px] text-muted">Removing a folder only takes it off the shelf. Nothing is deleted.</div>
        </section>

        <section aria-labelledby="s-capture" className="flex flex-col gap-1">
          <h2 id="s-capture" className="m-0 mb-2 text-[14px] font-semibold">
            Thumbnails
          </h2>
          <Row title="Capture size" hint="Viewport each prototype is opened at, in headless Chrome.">
            <div role="group" aria-label="Capture size" className="flex p-0.5 gap-0.5 border border-line-2/80 rounded-lg bg-ground">
              {SIZES.map(([w, h]) => (
                <button
                  key={w}
                  onClick={() => save({ capture: { width: w, height: h } })}
                  aria-pressed={c.width === w && c.height === h}
                  className={`h-7 px-2.5 rounded-md ${mono} text-[11.5px] ${c.width === w && c.height === h ? SEG_ON : SEG_OFF}`}
                >
                  {w}×{h}
                </button>
              ))}
            </div>
          </Row>
          <Row
            title="Settle time"
            htmlFor="settle"
            hint={
              <>
                Extra wait after the page goes quiet, for fonts and animations. Override per item with <span className={mono}>capture.settle</span> in shelf.json.
              </>
            }
          >
            <div className="flex items-center gap-2">
              <NumberInput id="settle" value={c.settle} onSave={(settle) => save({ capture: { settle } })} />
              <span className="text-muted">ms</span>
            </div>
          </Row>
          <Row title="Re-capture after changes" htmlFor="quiet" hint="Waits until a folder stops changing, so saving while you work doesn’t trigger a capture each time.">
            <div className="flex items-center gap-2">
              <span className="text-muted">quiet for</span>
              <NumberInput id="quiet" value={c.quiet} width={52} onSave={(quiet) => save({ capture: { quiet } })} />
              <span className="text-muted">s</span>
            </div>
          </Row>
        </section>

        <section aria-labelledby="s-build" className="flex flex-col gap-1">
          <h2 id="s-build" className="m-0 mb-2 text-[14px] font-semibold">
            Projects with a package.json
          </h2>
          <Row title="Build before capture" hint="Runs the build, then serves the output folder as a static site. Only runs where node_modules is already installed.">
            <Switch label="Build before capture" on={config.build.enabled} onChange={(enabled) => save({ build: { enabled } })} />
          </Row>
          {config.build.enabled && (
            <div className="pt-1 pb-3.5 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cmd" className="text-ink-3 text-[12px]">
                  Command
                </label>
                <TextInput id="cmd" value={config.build.command} onSave={(command) => save({ build: { command } })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="out" className="text-ink-3 text-[12px]">
                  Output folders
                </label>
                <TextInput
                  id="out"
                  value={config.build.outDirs.join(', ')}
                  onSave={(v) => save({ build: { outDirs: v.split(',').map((s) => s.trim()).filter(Boolean) } })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="tmo" className="text-ink-3 text-[12px]">
                  Timeout, seconds
                </label>
                <NumberInput id="tmo" value={config.build.timeout} width="100%" onSave={(timeout) => save({ build: { timeout } })} />
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="s-versions" className="flex flex-col gap-1">
          <h2 id="s-versions" className="m-0 mb-2 text-[14px] font-semibold">
            Versions
          </h2>
          <Row
            title="Group sibling folders as versions"
            hint={
              <>
                Folders named <span className={mono}>v1</span>, <span className={mono}>v2</span>… under one parent become one item. A <span className={mono}>"version"</span> field in a version’s shelf.json wins over the folder name.
              </>
            }
          >
            <Switch label="Group versions" on={config.versions.group} onChange={(group) => save({ versions: { group } })} />
          </Row>
        </section>

        <section aria-labelledby="s-ignore" className="flex flex-col gap-2.5">
          <h2 id="s-ignore" className="m-0 text-[14px] font-semibold">
            Ignore
          </h2>
          <label htmlFor="ign" className="text-muted">
            One pattern per line. <span className={mono}>name/</span> skips a folder anywhere, <span className={mono}>*.psd</span> skips files.
          </label>
          <textarea
            id="ign"
            rows={6}
            value={ignore}
            onChange={(e) => setIgnore(e.target.value)}
            onBlur={() => {
              const next = ignore.split('\n').map((s) => s.trim()).filter(Boolean);
              if (next.join('\n') !== config.ignore.join('\n')) save({ ignore: next });
            }}
            className={`resize-y box-border w-full px-3 py-2.5 border border-line-2 rounded-lg bg-white ${mono} text-[12.5px] leading-[1.6] outline-none focus:border-ink/40`}
          />
        </section>

        <section aria-labelledby="s-index" className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-5 border-t border-line-3">
          <div className="flex-[1_1_280px] flex flex-col gap-[3px]">
            <h2 id="s-index" className="m-0 text-[14px] font-semibold">
              Index
            </h2>
            <span className="text-muted">A cache built from your folders and shelf.json files. Safe to rebuild any time. {status.lastIndexed ? `Last scan ${ago(status.lastIndexed).toLowerCase()}.` : ''}</span>
            <span className={`${mono} text-[11.5px] text-muted`}>{config.home}</span>
          </div>
          <button onClick={() => api.reindex().then(refresh)} className="h-[34px] px-3.5 border border-line-2 rounded-[7px] bg-white font-medium hover:bg-panel">
            Rebuild and re-capture
          </button>
        </section>
      </div>
    </main>
  );
}
