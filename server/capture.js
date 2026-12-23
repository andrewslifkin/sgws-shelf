import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { THUMBS, LOGS } from './paths.js';
import { getConfig } from './config.js';
import { getItem, setThumb, setMeta } from './db.js';
import { servedDir } from './scan.js';

const queue = [];
const queued = new Set();
let running = false;
let browser = null;
let idleTimer = null;
let batch = { total: 0, done: 0, failed: 0, current: null };
let emit = () => {};

export function onCaptureEvent(fn) {
  emit = fn;
}

export function captureStatus() {
  return { ...batch, active: running || queue.length > 0, queued: queue.length };
}

export const thumbFile = (id) => path.join(THUMBS, `${id}.jpg`);
export const logFile = (id) => path.join(LOGS, `${id}.log`);

export function enqueue(ids) {
  let added = 0;
  for (const id of ids) {
    if (queued.has(id)) continue;
    queued.add(id);
    queue.push(id);
    added += 1;
  }
  if (!added) return;
  if (!running && batch.done + batch.failed >= batch.total) batch = { total: 0, done: 0, failed: 0, current: null };
  batch.total += added;
  emit({ type: 'status' });
  run();
}

async function getBrowser() {
  clearTimeout(idleTimer);
  if (browser && browser.isConnected()) return browser;
  const { chrome } = getConfig();
  const opts = { headless: true };
  if (chrome.executablePath) opts.executablePath = chrome.executablePath;
  else opts.channel = chrome.channel || 'chrome';
  try {
    browser = await chromium.launch(opts);
  } catch (err) {
    throw new Error(
      'Could not start Chrome. Install Google Chrome, or set chrome.executablePath in config.json. ' +
        String(err.message || err).split('\n')[0]
    );
  }
  return browser;
}

function scheduleClose() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    if (browser) await browser.close().catch(() => {});
    browser = null;
  }, 60_000);
}

async function run() {
  if (running) return;
  running = true;
  while (queue.length) {
    const id = queue.shift();
    queued.delete(id);
    const item = getItem(id);
    if (!item) continue;
    batch.current = id;
    setThumb(id, 'capturing');
    emit({ type: 'item', id });
    emit({ type: 'status' });
    try {
      await captureItem(item);
      setThumb(id, 'done');
      batch.done += 1;
    } catch (err) {
      const msg = String(err.message || err).split('\n')[0].replace(/^[\w.]+: (Error: )?/, '');
      setThumb(id, 'failed', msg);
      batch.failed += 1;
    }
    emit({ type: 'item', id });
    emit({ type: 'status' });
  }
  batch.current = null;
  running = false;
  emit({ type: 'status' });
  scheduleClose();
}

function runBuild(item, dir) {
  const cfg = getConfig();
  const log = logFile(item.id);
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(path.join(dir, 'node_modules'))) {
      fs.writeFileSync(log, `No node_modules in ${dir}\n`);
      reject(new Error('Dependencies aren’t installed. Run npm install in this folder, then retry.'));
      return;
    }
    const started = Date.now();
    const out = fs.createWriteStream(log);
    out.write(`$ ${cfg.build.command}\n# ${dir}\n\n`);
    const child = spawn(cfg.build.command, {
      cwd: dir,
      shell: true,
      env: { ...process.env, CI: '1', BROWSER: 'none', FORCE_COLOR: '0' },
    });
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    const timer = setTimeout(() => child.kill('SIGTERM'), cfg.build.timeout * 1000);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const secs = Math.round((Date.now() - started) / 1000);
      out.end(`\n# exited ${code ?? signal} after ${secs}s\n`);
      if (signal) reject(new Error(`${cfg.build.command} timed out after ${cfg.build.timeout}s.`));
      else if (code !== 0) reject(new Error(`${cfg.build.command} exited with code ${code} after ${secs}s.`));
      else resolve();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function captureItem(item) {
  const cfg = getConfig();
  if (item.kind === 'docx') return; // Chrome can't render these; the card shows a placeholder
  if (item.kind === 'images') {
    // The first image is the thumbnail. Nothing to render.
    setMeta(item.id, { count: item.images.length });
    return;
  }

  const c = { ...cfg.capture, ...(item.capture || {}) };
  const b = await getBrowser();
  const context = await b.newContext({
    viewport: { width: Number(c.width), height: Number(c.height) },
    deviceScaleFactor: Number(c.scale) || 1,
  });
  try {
    const page = await context.newPage();
    if (item.kind === 'video') {
      // A tiny page served by Shelf (same origin as the media) holds the video.
      await page.goto(`http://localhost:${cfg.port}/api/frame/${item.id}`, { waitUntil: 'domcontentloaded' });
      const meta = await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const v = document.getElementById('v');
            const done = () =>
              resolve({ duration: Number.isFinite(v.duration) ? v.duration : null, width: v.videoWidth, height: v.videoHeight });
            v.addEventListener('error', () => reject(new Error('Chrome couldn’t decode this video.')));
            if (v.error) reject(new Error('Chrome couldn’t decode this video.'));
            const ready = () => {
              // Some recordings have no duration in their header; seek a little in.
              const t = Number.isFinite(v.duration) ? Math.min(1, v.duration * 0.1) : 0.5;
              v.addEventListener('seeked', done, { once: true });
              v.currentTime = t;
              setTimeout(done, 2000);
            };
            if (v.readyState >= 2) ready();
            else v.addEventListener('loadeddata', ready, { once: true });
            setTimeout(() => reject(new Error('Timed out loading this video.')), 15000);
          })
      );
      setMeta(item.id, meta);
      await page.waitForTimeout(150);
      await page.screenshot({ path: thumbFile(item.id), type: 'jpeg', quality: 82 });
      return;
    }

    // Prototype: build if needed, then load from its own *.localhost origin.
    if (item.build) {
      const dir = item.versions && item.versions.length ? item.versions[0].dir : item.path;
      if (cfg.build.enabled) await runBuild(item, dir);
      const served = servedDir(item, cfg);
      if (!served.dir) {
        throw new Error(
          cfg.build.enabled
            ? `Build finished but no ${cfg.build.outDirs.join(', ')} folder with an index.html was found.`
            : 'No index.html, and building is turned off in Settings.'
        );
      }
    }
    const url = `http://${item.id}.localhost:${cfg.port}/`;
    await page.goto(url, { waitUntil: 'load', timeout: Number(c.timeout) || 15000 });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(Number(c.settle) || 0);
    await page.screenshot({ path: thumbFile(item.id), type: 'jpeg', quality: 82 });
  } finally {
    await context.close().catch(() => {});
  }
}

export async function shutdownCapture() {
  if (browser) await browser.close().catch(() => {});
}
