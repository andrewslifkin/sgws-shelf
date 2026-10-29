// Runs inside a document while Shelf's "Edit text" mode is on. Added to the page
// by the server only for that mode; it is never written into the file.
//
// It lets you type over existing words and remove whole blocks, and reports the
// changes to the Shelf window as positions in the document (nth text node, nth
// element). The server maps those back to the file's source. Anything that
// would change structure, such as Enter, formatting, or deleting across
// paragraphs, is blocked.
(() => {
  const CFG = window.__SHELF_EDIT__;
  if (!CFG) return;

  const BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,th,dt,dd,figcaption,caption,summary,div,section,article,header,footer,main,aside,nav,body';
  const DELETABLE = 'p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,tr,dt,dd,figure,figcaption';
  const UI = '[data-shelf-ui]';

  let texts = [];
  let originals = [];
  let elements = [];
  const elIndex = new Map();
  const elText = new Map();
  const deleted = new Set();
  let parentOrigin = null;
  let started = false;
  let hover = null;
  let button = null;

  const post = (msg) => parentOrigin && window.parent.postMessage(msg, parentOrigin);
  const isUi = (node) => {
    const el = node.nodeType === 1 ? node : node.parentElement;
    return !!(el && el.closest(UI));
  };

  function snapshot() {
    const root = document.documentElement;
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (isUi(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    texts = [];
    for (let n; (n = tw.nextNode()); ) texts.push(n);
    originals = texts.map((n) => n.data);
    const ew = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => (n.matches(UI) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    elements = [root];
    for (let n; (n = ew.nextNode()); ) elements.push(n);
    elements.forEach((el, i) => {
      elIndex.set(el, i);
      if (el.matches(DELETABLE)) elText.set(el, el.textContent);
    });
  }

  const blockOf = (node) => {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    return el ? el.closest(BLOCK) : null;
  };

  function collect() {
    const edits = [];
    const deletes = [];
    const gone = [...deleted];
    const inGone = (n) => gone.some((el) => el.contains(n));

    // Text we never saw (autocorrect, spellcheck, odd paste) can't be placed safely.
    const known = new Set(texts);
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (isUi(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let n; (n = tw.nextNode()); ) {
      if (!known.has(n) && n.data.trim() && !inGone(n)) throw new Error('Some of your typing couldn’t be tracked. Cancel and try that edit again in smaller steps.');
    }

    texts.forEach((n, i) => {
      if (inGone(n)) return;
      if (!n.isConnected) {
        if (originals[i] !== '') edits.push({ index: i, original: originals[i], text: '' });
        return;
      }
      let text = n.data;
      // The browser swaps in non-breaking spaces while typing; keep them only if the file had them.
      if (!originals[i].includes('\u00a0')) text = text.replace(/\u00a0/g, ' ');
      if (text !== originals[i]) edits.push({ index: i, original: originals[i], text });
    });

    for (const el of gone) {
      if (gone.some((o) => o !== el && o.contains(el))) continue;
      deletes.push({ index: elIndex.get(el), tag: el.tagName.toLowerCase(), text: elText.get(el) });
    }
    return { edits, deletes };
  }

  function changed() {
    post({ type: 'shelf-edit:changed' });
  }

  // ---------- keep edits to words only ----------
  function onBeforeInput(e) {
    const t = e.inputType || '';
    if (t === 'insertParagraph' || t === 'insertLineBreak' || t === 'insertFromDrop' || t.startsWith('format')) return e.preventDefault();
    if (t === 'insertFromPaste' || t === 'insertFromPasteAsQuotation') {
      e.preventDefault();
      const plain = e.dataTransfer && e.dataTransfer.getData('text/plain');
      if (plain) document.execCommand('insertText', false, plain.replace(/\s*\n\s*/g, ' '));
      return;
    }
    // Changing text across two blocks would merge them.
    const range = e.getTargetRanges && e.getTargetRanges()[0];
    if (range && blockOf(range.startContainer) !== blockOf(range.endContainer)) return e.preventDefault();
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed && blockOf(sel.anchorNode) !== blockOf(sel.focusNode)) e.preventDefault();
  }

  // ---------- removing blocks ----------
  function placeButton(block) {
    hover = block;
    if (!block) {
      button.style.display = 'none';
      return;
    }
    const r = block.getBoundingClientRect();
    const gone = deleted.has(block);
    button.textContent = gone ? 'Restore' : 'Remove';
    button.style.display = 'block';
    button.style.top = `${r.top + window.scrollY + 2}px`;
    button.style.left = `${Math.max(2, r.right + window.scrollX - button.offsetWidth - 2)}px`;
  }

  function onOver(e) {
    if (e.target.closest && e.target.closest(UI)) return;
    placeButton(e.target.closest ? e.target.closest(DELETABLE) : null);
  }

  function toggleHovered() {
    if (!hover) return;
    if (deleted.has(hover)) {
      deleted.delete(hover);
      hover.removeAttribute('data-shelf-deleted');
    } else {
      deleted.add(hover);
      hover.setAttribute('data-shelf-deleted', '');
    }
    placeButton(hover);
    changed();
  }

  function start(origin) {
    if (started) return;
    started = true;
    parentOrigin = origin;
    snapshot();

    const style = document.createElement('style');
    style.setAttribute('data-shelf-ui', '');
    style.textContent =
      '[data-shelf-deleted]{opacity:.3;text-decoration:line-through}' +
      'body{outline:none;caret-color:#2f6df6}' +
      '[data-shelf-ui].shelf-btn{position:absolute;z-index:2147483647;display:none;margin:0;padding:2px 8px;border:0;border-radius:5px;' +
      'background:#17171a;color:#fff;font:500 12px/18px system-ui,sans-serif;cursor:pointer;user-select:none}';
    document.head.appendChild(style);

    button = document.createElement('button');
    button.setAttribute('data-shelf-ui', '');
    button.setAttribute('contenteditable', 'false');
    button.className = 'shelf-btn';
    button.type = 'button';
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', toggleHovered);
    document.body.appendChild(button);

    document.body.contentEditable = 'true';
    document.body.spellcheck = true;
    document.addEventListener('beforeinput', onBeforeInput, true);
    document.addEventListener('input', changed, true);
    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('scroll', () => placeButton(hover), true);
    document.addEventListener(
      'click',
      (e) => {
        if (e.target.closest && e.target.closest('a')) e.preventDefault();
      },
      true
    );
    document.addEventListener('submit', (e) => e.preventDefault(), true);
    document.addEventListener(
      'keydown',
      (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          post({ type: 'shelf-edit:save-request' });
        }
      },
      true
    );
    post({ type: 'shelf-edit:ready' });
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !CFG.origins.includes(e.origin)) return;
    const m = e.data || {};
    if (m.type === 'shelf-edit:start') start(e.origin);
    else if (m.type === 'shelf-edit:collect') {
      try {
        post({ type: 'shelf-edit:result', ok: true, mtime: CFG.mtime, ...collect() });
      } catch (err) {
        post({ type: 'shelf-edit:result', ok: false, error: err.message });
      }
    }
  });
})();
