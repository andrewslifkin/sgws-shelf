import fs from 'node:fs';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

export const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';

// Streams a file with Range support (needed for video scrubbing).
export function sendFile(req, res, file, extraHeaders = {}) {
  let st;
  try {
    st = fs.statSync(file);
    if (!st.isFile()) throw new Error('not a file');
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
    return;
  }
  const headers = {
    'content-type': typeOf(file),
    'accept-ranges': 'bytes',
    'last-modified': st.mtime.toUTCString(),
    'cache-control': 'no-cache',
    ...extraHeaders,
  };
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range) {
    let start = range[1] ? Number(range[1]) : 0;
    let end = range[2] ? Number(range[2]) : st.size - 1;
    if (!range[1] && range[2]) {
      start = Math.max(0, st.size - Number(range[2]));
      end = st.size - 1;
    }
    if (start >= st.size || end >= st.size || start > end) {
      res.writeHead(416, { 'content-range': `bytes */${st.size}` });
      res.end();
      return;
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

// Serves a folder as a static site rooted at "/". Refuses paths that escape it.
export function serveDir(req, res, dir, entry = 'index.html', { spaFallback = false } = {}) {
  const url = new URL(req.url, 'http://x');
  let rel;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    rel = url.pathname;
  }
  let file = path.join(dir, rel);
  if (!file.startsWith(path.resolve(dir))) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    if (fs.statSync(file).isDirectory()) file = path.join(file, rel === '/' ? entry : 'index.html');
  } catch {
    if (spaFallback && !path.extname(rel)) file = path.join(dir, entry);
  }
  sendFile(req, res, file);
}
