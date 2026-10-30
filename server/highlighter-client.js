// Runs inside a document while Shelf shows it in the Viewer (documents only).
// Added to the page by the server; never written to the file.
//
// Highlights are drawn with the CSS Custom Highlight API, so the page's DOM is
// untouched. Each is stored as quoted text plus a little context and found
// again by searching the page's text. Select text, or click a highlight, to
// get a small tooltip. All saving goes through the Shelf window.
(() => {
  const CFG = window.__SHELF_HL__;
  if (!CFG || !window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;

  const COLORS = {
    yellow: ['#f5c400', 'rgba(255,213,0,.45)'],
    green: ['#3fbf5f', 'rgba(76,201,100,.38)'],
    blue: ['#4b9bff', 'rgba(80,160,255,.35)'],
    pink: ['#f0609f', 'rgba(255,105,180,.35)'],
  };
  const CONTEXT = 32;
  const UI = '[data-shelf-ui]';
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA']);

  let parentOrigin = null;
  let list = [];
  let seq = 0;
  let text = '';
  let nodes = []; // text nodes in the order they appear in `text`
  let chars = []; // chars[i] = [node, offset] for character i of `text`
  let idx = new Map(); // node -> offset-in-node -> position in `text`
  const placed = new Map(); // highlight id -> Range
  let tip = null; // { host, root, box }
  let current = null; // what the tooltip is for

  const post = (msg) => parentOrigin && window.parent.postMessage(msg, parentOrigin);

  // ---------- the page's text, whitespace collapsed ----------
  function buildText() {
    text = '';
    nodes = [];
    chars = [];
    idx = new Map();
    let lastSpace = true;
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        const el = n.parentElement;
        if (!el || SKIP.has(el.tagName) || el.closest(UI)) return NodeFilter.FILTER_REJECT;
        if (el.checkVisibility && !el.checkVisibility()) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let n; (n = tw.nextNode()); ) {
      const d = n.data;
      const at = new Array(d.length + 1);
      for (let k = 0; k < d.length; k++) {
        at[k] = text.length;
        let ch = d[k];
        if (/\s/.test(ch)) {
          if (lastSpace) continue;
          ch = ' ';
          lastSpace = true;
        } else {
          lastSpace = false;
        }
        text += ch;
        chars.push([n, k]);
      }
      at[d.length] = text.length;
      idx.set(n, at);
      nodes.push(n);
    }
  }

  // The quote, with context, for the current selection.
  function quoteOf(range) {
    let start = -1;
    let end = -1;
    for (const n of nodes) {
      if (!range.intersectsNode(n)) continue;
      const at = idx.get(n);
      const s = n === range.startContainer ? at[range.startOffset] : at[0];
      const e = n === range.endContainer ? at[range.endOffset] : at[at.length - 1];
      if (start === -1) start = s;
      end = Math.max(end, e);
    }
    if (start === -1) return null;
    while (start < end && text[start] === ' ') start++;
    while (end > start && text[end - 1] === ' ') end--;
    if (end <= start) return null;
    return {
      exact: text.slice(start, end),
      prefix: text.slice(Math.max(0, start - CONTEXT), start),
      suffix: text.slice(end, end + CONTEXT),
    };
  }

  const commonSuffix = (a, b) => {
    let i = 0;
    while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
    return i;
  };
  const commonPrefix = (a, b) => {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  };

  // Where a saved highlight now sits, or null if its text is gone.
  function locate(h) {
    const hits = [];
    for (let i = text.indexOf(h.exact); i !== -1; i = text.indexOf(h.exact, i + 1)) hits.push(i);
    if (!hits.length) return null;
    let best = hits[0];
    let top = -1;
    for (const p of hits) {
      const score = commonSuffix(text.slice(Math.max(0, p - h.prefix.length), p), h.prefix) + commonPrefix(text.slice(p + h.exact.length), h.suffix);
      if (score > top) {
        top = score;
        best = p;
      }
    }
    if (hits.length > 1 && top === 0) return null; // can't tell which one it was
    const a = chars[best];
    const b = chars[best + h.exact.length - 1];
    if (!a || !b) return null;
    const range = document.createRange();
    range.setStart(a[0], a[1]);
    range.setEnd(b[0], b[1] + 1);
    return range;
  }

  function paint() {
    for (const c of Object.keys(COLORS)) CSS.highlights.delete(`shelf-hl-${c}`);
    CSS.highlights.delete('shelf-hl-note');
    buildText();
    placed.clear();
    const byColor = {};
    const noted = [];
    for (const h of list) {
      const r = locate(h);
      if (!r) continue;
      placed.set(h.id, r);
      (byColor[h.color] = byColor[h.color] || []).push(r);
      if (h.note) noted.push(r);
    }
    for (const [c, ranges] of Object.entries(byColor)) CSS.highlights.set(`shelf-hl-${c}`, new Highlight(...ranges));
    if (noted.length) CSS.highlights.set('shelf-hl-note', new Highlight(...noted));
    post({ type: 'shelf-hl:placed', seq, ids: [...placed.keys()] });
  }

  // ---------- tooltip ----------
  const TIP_CSS = `
    :host{all:initial}
    .tip{position:absolute;z-index:2147483647;display:flex;flex-direction:column;gap:8px;padding:6px;border-radius:9px;
      background:#17171a;color:#fff;font:500 12.5px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.28);
      user-select:none;white-space:nowrap}
    .row{display:flex;align-items:center;gap:4px}
    .dot{width:18px;height:18px;border-radius:50%;border:0;padding:0;cursor:pointer;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
    .dot[aria-pressed=true]{box-shadow:0 0 0 2px #17171a,0 0 0 4px #fff}
    .sep{width:1px;height:16px;background:rgba(255,255,255,.22);margin:0 4px}
    button.act{height:24px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:#fff;font:inherit;cursor:pointer}
    button.act:hover{background:rgba(255,255,255,.14)}
    button.warn{color:#ff9d9d}
    textarea{box-sizing:border-box;width:260px;height:76px;padding:6px 8px;border:1px solid rgba(255,255,255,.25);border-radius:6px;
      background:#232327;color:#fff;font:400 13px/1.4 system-ui,sans-serif;resize:none;outline:none;white-space:pre-wrap}
    textarea:focus{border-color:#8ab4ff}
    .note-actions{display:flex;justify-content:flex-end;gap:4px}
    button.primary{background:#fff;color:#17171a}
    button.primary:hover{background:#e8e8e8}
  `;

  function ensureTip() {
    if (tip) return tip;
    const host = document.createElement('div');
    host.setAttribute('data-shelf-ui', '');
    host.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;z-index:2147483647';
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = TIP_CSS;
    const box = document.createElement('div');
    box.className = 'tip';
    root.append(style, box);
    box.addEventListener('mousedown', (e) => {
      if (e.target.tagName !== 'TEXTAREA') e.preventDefault(); // keep the selection
    });
    document.body.appendChild(host);
    tip = { host, root, box };
    return tip;
  }

  function hideTip() {
    if (tip) tip.host.style.display = 'none';
    current = null;
  }

  function place() {
    if (!current || !tip) return;
    const { box } = tip;
    const r = current.range.getBoundingClientRect();
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, document.documentElement.clientWidth - w - 8));
    let top = r.top - h - 8;
    if (top < 8) top = r.bottom + 8;
    box.style.left = `${left + window.scrollX}px`;
    box.style.top = `${top + window.scrollY}px`;
  }

  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };

  function dots(active, onPick) {
    const row = el('div', { className: 'row' });
    for (const [name, [solid]] of Object.entries(COLORS)) {
      const b = el('button', { className: 'dot', title: name === active || !active ? `Highlight ${name}` : `Make ${name}`, type: 'button' });
      b.style.background = solid;
      b.setAttribute('aria-pressed', String(name === active));
      b.addEventListener('click', () => onPick(name));
      row.append(b);
    }
    return row;
  }

  function act(label, onClick, cls = '') {
    const b = el('button', { className: `act ${cls}`.trim(), type: 'button' }, label);
    b.addEventListener('click', onClick);
    return b;
  }

  function showTip(state) {
    const t = ensureTip();
    current = state;
    t.host.style.display = 'block';
    t.box.replaceChildren();
    t.box.style.visibility = 'hidden';
    if (state.mode === 'note') {
      const area = el('textarea', { placeholder: 'Add a note', value: state.note || '' });
      const save = () => state.onSaveNote(area.value);
      area.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') hideTip();
        else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
      });
      t.box.append(area, el('div', { className: 'note-actions' }, act('Cancel', hideTip), act('Save', save, 'primary')));
      requestAnimationFrame(() => area.focus());
    } else {
      const row = el('div', { className: 'row' });
      row.append(dots(state.color, state.onColor), el('span', { className: 'sep' }), act(state.note ? 'Edit note' : 'Note', state.onNote), act('Copy', state.onCopy));
      if (state.onRemove) row.append(act('Remove', state.onRemove, 'warn'));
      t.box.append(row);
    }
    place();
    t.box.style.visibility = 'visible';
  }

  // ---------- selecting text ----------
  function onSelect() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (!document.body.contains(range.commonAncestorContainer)) return;
    const ca = range.commonAncestorContainer;
    if ((ca.nodeType === 1 ? ca : ca.parentElement)?.closest(UI)) return;
    buildText();
    const q = quoteOf(range);
    if (!q) return;
    const frozen = range.cloneRange();
    const create = (color, note = '') => {
      post({ type: 'shelf-hl:create', highlight: { ...q, color, note } });
      sel.removeAllRanges();
      hideTip();
    };
    const state = {
      mode: 'pick',
      range: frozen,
      color: null,
      note: '',
      onColor: (c) => create(c),
      onNote: () => showTip({ ...state, mode: 'note', onSaveNote: (note) => create('yellow', note) }),
      onCopy: () => {
        post({ type: 'shelf-hl:copy', text: q.exact });
        hideTip();
      },
    };
    showTip(state);
  }

  // ---------- clicking an existing highlight ----------
  function highlightAt(x, y) {
    const c = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    if (!c) return null;
    let found = null;
    for (const [id, r] of placed) {
      let inside = false;
      try {
        inside = r.isPointInRange(c.startContainer, c.startOffset);
      } catch {}
      if (!inside) continue;
      const hit = [...r.getClientRects()].some((q) => x >= q.left - 1 && x <= q.right + 1 && y >= q.top - 1 && y <= q.bottom + 1);
      if (hit) found = id;
    }
    return found && list.find((h) => h.id === found);
  }

  function openFor(h) {
    const range = placed.get(h.id);
    if (!range) return;
    const state = {
      mode: 'pick',
      range,
      color: h.color,
      note: h.note,
      onColor: (c) => {
        post({ type: 'shelf-hl:update', id: h.id, color: c });
        hideTip();
      },
      onNote: () => showTip({ ...state, mode: 'note', note: h.note, onSaveNote: (note) => {
        post({ type: 'shelf-hl:update', id: h.id, note });
        hideTip();
      } }),
      onCopy: () => {
        post({ type: 'shelf-hl:copy', text: h.exact });
        hideTip();
      },
      onRemove: () => {
        post({ type: 'shelf-hl:remove', id: h.id });
        hideTip();
      },
    };
    showTip(state);
  }

  function start(origin) {
    if (parentOrigin) return;
    parentOrigin = origin;
    const style = document.createElement('style');
    style.setAttribute('data-shelf-ui', '');
    style.textContent =
      Object.entries(COLORS).map(([c, [, bg]]) => `::highlight(shelf-hl-${c}){background-color:${bg}}`).join('') +
      '::highlight(shelf-hl-note){text-decoration:underline dotted;text-decoration-thickness:2px}' +
      '::highlight(shelf-hl-flash){background-color:rgba(255,140,0,.6)}';
    document.head.appendChild(style);

    document.addEventListener('mouseup', (e) => {
      if (e.target.closest && e.target.closest(UI)) return;
      setTimeout(() => {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) return onSelect();
        const h = highlightAt(e.clientX, e.clientY);
        if (h) openFor(h);
        else hideTip();
      }, 0);
    });
    document.addEventListener('mousedown', (e) => {
      if (!(e.target.closest && e.target.closest(UI))) hideTip();
    });
    document.addEventListener('keyup', (e) => {
      if (e.key === 'Escape') hideTip();
      else if (e.shiftKey && e.key.startsWith('Arrow')) onSelect();
    });
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
  }

  function flash(id) {
    const r = placed.get(id);
    if (!r) return;
    const target = r.startContainer.parentElement;
    if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    CSS.highlights.set('shelf-hl-flash', new Highlight(r));
    setTimeout(() => CSS.highlights.delete('shelf-hl-flash'), 1400);
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !CFG.origins.includes(e.origin)) return;
    const m = e.data || {};
    if (m.type === 'shelf-hl:set') {
      start(e.origin);
      list = Array.isArray(m.highlights) ? m.highlights : [];
      seq = m.seq;
      paint();
    } else if (m.type === 'shelf-hl:goto') {
      flash(m.id);
    }
  });
})();
