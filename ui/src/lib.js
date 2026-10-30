import { useEffect, useRef, useState, useCallback } from 'react';

// ---------- API ----------
const HEADERS = { 'x-shelf': '1', 'content-type': 'application/json' };

async function request(method, url, body) {
  const res = await fetch(url, { method, headers: HEADERS, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

export const api = {
  state: () => request('GET', '/api/state'),
  updateItem: (id, patch) => request('PATCH', `/api/items/${id}`, patch),
  renameProject: (from, to) => request('POST', '/api/projects/rename', { from, to }),
  bulkUpdate: (ids, patch) => request('POST', '/api/items/bulk', { ids, patch }),
  merge: (ids) => request('POST', '/api/items/merge', { ids }),
  versionOp: (id, body) => request('POST', `/api/items/${id}/versions`, body),
  editInfo: (id, version) => request('GET', `/api/items/${id}/edit${version ? `?version=${encodeURIComponent(version)}` : ''}`),
  editDoc: (id, body) => request('POST', `/api/items/${id}/edit`, body),
  revertEdit: (id, version) => request('POST', `/api/items/${id}/revert`, { version }),
  highlights: (id, version) => request('GET', `/api/items/${id}/highlights${version ? `?version=${encodeURIComponent(version)}` : ''}`),
  highlightOp: (id, body) => request('POST', `/api/items/${id}/highlights`, body),
  star: (id, on) => request('POST', `/api/items/${id}/star`, { on }),
  open: (id, extra) => request('POST', `/api/items/${id}/open`, extra || {}),
  reveal: (id, extra) => request('POST', `/api/items/${id}/reveal`, extra || {}),
  recapture: (id) => request('POST', `/api/items/${id}/recapture`),
  saveConfig: (patch) => request('PUT', '/api/config', patch),
  pickFolder: () => request('POST', '/api/folders/pick'),
  addFolder: (path) => request('POST', '/api/folders', { path }),
  removeFolder: (path) => request('DELETE', '/api/folders', { path }),
  reindex: () => request('POST', '/api/reindex'),
};

// Loads everything once, then refetches whenever the server says something changed.
export function useLibrary() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const timer = useRef(null);

  const refresh = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api
        .state()
        .then((s) => {
          setState(s);
          setError(null);
        })
        .catch((e) => setError(e.message));
    }, 60);
  }, []);

  useEffect(() => {
    refresh();
    const es = new EventSource('/api/events');
    es.onmessage = refresh;
    es.onerror = () => setError((e) => e);
    return () => es.close();
  }, [refresh]);

  return { state, error, refresh, setState };
}

// ---------- routing (hash based, no dependency) ----------
export function useRoute() {
  const read = () => {
    const h = window.location.hash.replace(/^#/, '') || '/';
    const [, a, b] = h.split('/');
    if (a === 'item' && b) return { name: 'item', id: b };
    if (a === 'settings') return { name: 'settings' };
    return { name: 'browse' };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (path) => {
  window.location.hash = path;
};

// ---------- persisted per-viewer preferences ----------
export function usePref(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem('shelf:' + key);
      return raw == null ? initial : JSON.parse(raw);
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (v) => {
      setValue((prev) => {
        const next = typeof v === 'function' ? v(prev) : v;
        try {
          localStorage.setItem('shelf:' + key, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [key]
  );
  return [value, set];
}

// ---------- formatting ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ago(ms) {
  if (!ms) return '';
  const diff = Date.now() - ms;
  const min = Math.round(diff / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = new Date(ms);
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${sameYear ? '' : ', ' + d.getFullYear()}`;
}

export function stamp(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const today = new Date().toDateString() === d.toDateString();
  return `${today ? 'Today' : ago(ms)}, ${time}`;
}

export function bytes(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function clock(s) {
  if (!Number.isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function initials(name) {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

// Muted, distinguishable tints for placeholders and project dots.
const TINTS = ['#E8EDF6', '#EDF0E8', '#F3EDE6', '#ECEAF4', '#E6F0EF', '#F2ECEB'];
const DOTS = ['#7C93C9', '#B79AD9', '#9DB07F', '#6FAAA4', '#C9A27A', '#C98F86', '#8A9BB0'];
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const tintFor = (s) => TINTS[hash(s) % TINTS.length];
export const dotFor = (s) => DOTS[hash(s) % DOTS.length];

export function badge(item) {
  if (item.kind === 'doc') return item.ext;
  if (item.kind === 'proto') return item.build ? 'BUILD' : 'HTML';
  if (item.kind === 'images') return `${(item.images[0] || '').split('.').pop().toUpperCase()} · ${item.images.length}`;
  const d = item.meta && item.meta.duration;
  return d ? `${item.ext} · ${clock(d)}` : item.ext;
}

export const KIND_LABEL = { proto: 'Prototype', images: 'Image set', video: 'Video', doc: 'Document' };
export const kindLabel = (item) => (item.isDoc ? 'Document' : KIND_LABEL[item.kind]);

// The type chips: documents cut across kinds (html and docx), prototypes are html that isn't one.
export const inType = (item, type) => (type === 'doc' ? item.isDoc : type === 'proto' ? item.kind === 'proto' && !item.isDoc : item.kind === type);

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// Copies an <img> or <video> frame to the clipboard as PNG.
export async function copyImageOf(el) {
  const w = el.videoWidth || el.naturalWidth;
  const h = el.videoHeight || el.naturalHeight;
  if (!w || !h) return false;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(el, 0, 0, w, h);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export function useToast() {
  const [msg, setMsg] = useState(null);
  const t = useRef(null);
  const show = useCallback((m) => {
    setMsg(m);
    clearTimeout(t.current);
    t.current = setTimeout(() => setMsg(null), 1800);
  }, []);
  return [msg, show];
}

export const isTyping = (e) => {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
};
