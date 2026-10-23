import { Folder } from './icons.jsx';
import { api } from './lib.js';

const mono = 'font-mono';

export default function FirstRun({ config, onAddFolder, refresh }) {
  return (
    <main className="flex-[999_1_560px] min-w-0 bg-panel min-h-screen flex justify-center">
      <div className="w-full max-w-[760px] box-border px-6 pt-[88px] pb-12 flex flex-col gap-8">
        <div className="flex flex-col gap-2.5">
          <h1 className="m-0 text-[26px] font-semibold tracking-[-0.02em]">Watch a folder to fill the shelf</h1>
          <p className="m-0 text-[14px] leading-[1.55] text-ink-3 max-w-[560px] [text-wrap:pretty]">
            Shelf indexes folders on this machine and keeps watching them. New work shows up on its own, with a thumbnail captured in headless Chrome. Nothing leaves your computer.
          </p>
        </div>

        <div className="py-12 px-6 border-[1.5px] border-dashed border-[#CFCEC9] rounded-xl bg-white flex flex-col items-center gap-3.5 text-center">
          <Folder size={36} className="text-faint" strokeWidth="1" />
          <div className="flex flex-col gap-1">
            <div className="text-[15px] font-medium">Pick a folder of prototypes, screenshots or recordings</div>
            <div className="text-muted">Subfolders are scanned too. A OneDrive or SharePoint folder synced to this Mac works.</div>
          </div>
          <div className="flex gap-2 flex-wrap justify-center mt-1.5">
            <button onClick={onAddFolder} className="h-9 px-4 rounded-lg bg-ink text-white font-medium hover:bg-black">
              Choose folder…
            </button>
            {config.examples && (
              <button
                onClick={() =>
                  Promise.all(['Prototypes', 'Shots', 'Recordings'].map((f) => api.addFolder(`${config.examples}/${f}`).catch(() => {}))).then(refresh)
                }
                className="h-9 px-4 rounded-lg border border-line-2 bg-white font-medium hover:bg-panel"
              >
                Try the examples
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="text-[12px] text-muted">What becomes an item</div>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
            <div className="p-4 border border-line rounded-[10px] bg-white flex flex-col gap-1.5">
              <div className="font-medium">Prototype</div>
              <div className="text-ink-3 leading-[1.5]">
                A folder with an <span className={`${mono} text-[12px]`}>index.html</span>, or a <span className={`${mono} text-[12px]`}>package.json</span> with a build script. Runs live in the viewer.
              </div>
            </div>
            <div className="p-4 border border-line rounded-[10px] bg-white flex flex-col gap-1.5">
              <div className="font-medium">Image set</div>
              <div className="text-ink-3 leading-[1.5]">PNG, JPG, WebP or GIF. Images in one folder group into a single set.</div>
            </div>
            <div className="p-4 border border-line rounded-[10px] bg-white flex flex-col gap-1.5">
              <div className="font-medium">Video</div>
              <div className="text-ink-3 leading-[1.5]">MP4, MOV or WebM. Each file is its own item.</div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-5 items-start p-5 border border-line rounded-[10px] bg-white">
          <div className="flex-[1_1_220px] flex flex-col gap-1.5">
            <div className="font-medium">Details travel with the work</div>
            <div className="text-ink-3 leading-[1.55] [text-wrap:pretty]">
              Title, project, tags and notes live in a <span className={`${mono} text-[12px]`}>shelf.json</span> next to each item. It’s optional: without one, Shelf uses the folder name. Edit details in the app and the file is written for you, so a shared folder keeps them.
            </div>
          </div>
          <pre className={`flex-[1_1_280px] m-0 px-4 py-3.5 rounded-lg bg-ground ${mono} text-[12px] leading-[1.6] text-ink-2 overflow-x-auto`}>{`{
  "title": "Checkout v3",
  "project": "Storefront",
  "author": "Andrew",
  "tags": ["cart", "mvp"],
  "notes": "New quantity stepper",
  "capture": { "settle": 800 }
}`}</pre>
        </div>
      </div>
    </main>
  );
}
