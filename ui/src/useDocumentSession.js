import { useEffect, useRef, useState } from 'react';
import { api, copyText, versionFor } from './lib.js';

// Everything the Viewer does with a document while it is on screen: reading
// with highlights, "Edit text" (save, cancel, revert, backups), and the
// messages exchanged with the script the server adds to the page in the frame
// (see server/highlighter-client.js and server/editor-client.js, which use the
// same `shelf-hl:*` / `shelf-edit:*` message names). `version` is the merged
// version on screen. Returns `edit` (for the stage), `hl` (for the details
// panel, false when the item isn't an editable document) and `canEdit`.
export function useDocumentSession({ item, version, frameRef, toast }) {
  const canEdit = item.canEdit;
  const docVersion = version; // which version's file; undefined for an item with none
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [backup, setBackup] = useState(null);
  const [rev, setRev] = useState(0); // bumped after a save or revert to refetch the backup
  const [highlights, setHighlights] = useState([]);
  const [placed, setPlaced] = useState(null); // ids the page found; null while unknown
  const hlRef = useRef([]);
  hlRef.current = highlights;
  const pending = useRef(null); // resolves the in-flight "collect edits" request
  const seq = useRef(0);

  const frameOrigin = () => {
    const v = versionFor(item, version);
    return new URL(v ? v.url : item.url).origin;
  };
  const post = (message) => frameRef.current?.contentWindow?.postMessage(message, frameOrigin());
  // Only trust messages from this frame at its origin.
  const fromFrame = (e) => frameRef.current && e.source === frameRef.current.contentWindow && e.origin === frameOrigin();

  // A new item or version loads a fresh page, so nothing is being edited.
  useEffect(() => {
    setEditing(false);
    setDirty(false);
  }, [item.id, version]);

  useEffect(() => {
    if (!canEdit) return setBackup(null);
    api.editInfo(item.id, docVersion).then((r) => setBackup(r.backup), () => setBackup(null));
  }, [item.id, version, canEdit, rev]);

  useEffect(() => {
    setHighlights([]);
    setPlaced(null);
    if (!canEdit) return;
    api.highlights(item.id, docVersion).then((r) => setHighlights(r.highlights), () => {});
  }, [item.id, version, canEdit]);

  // Each send is numbered so a "found / not found" answer is only trusted for the list it was computed from.
  const sendHighlights = () => {
    seq.current += 1;
    setPlaced(null);
    post({ type: 'shelf-hl:set', highlights: hlRef.current, seq: seq.current });
  };
  useEffect(() => {
    if (!editing) sendHighlights();
  }, [highlights]);

  const changeHighlight = (body) =>
    api.highlightOp(item.id, { version: docVersion, ...body }).then(
      (r) => setHighlights(r.highlights),
      (e) => toast(e.message)
    );

  // Messages from the highlighter running inside the document while reading.
  useEffect(() => {
    if (editing || !canEdit) return;
    const onMessage = (e) => {
      if (!fromFrame(e)) return;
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

  const copyHighlights = () => {
    const lines = highlights.map((h) => `- “${h.exact}”${h.note ? ` — ${h.note}` : ''}`);
    copyText(`${item.title}\n${lines.join('\n')}`).then((ok) => toast(ok ? 'Highlights copied' : 'Couldn’t copy'));
  };

  // Messages from the editor script running inside the document.
  useEffect(() => {
    if (!editing) return;
    const onMessage = (e) => {
      if (!fromFrame(e)) return;
      const m = e.data || {};
      if (m.type === 'shelf-edit:changed') setDirty(true);
      else if (m.type === 'shelf-edit:save-request') save();
      else if (m.type === 'shelf-edit:result' && pending.current) pending.current(m);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  });

  // Ask the editor for its edits. Settles once: on its answer, the timeout, or at once if the frame is gone.
  const collect = () =>
    new Promise((resolve) => {
      const win = frameRef.current?.contentWindow;
      if (!win) return resolve({ ok: false, error: 'The document isn’t open.' });
      const finish = (r) => {
        clearTimeout(timer);
        if (pending.current === finish) pending.current = null;
        resolve(r);
      };
      const timer = setTimeout(() => finish({ ok: false, error: 'The document didn’t respond.' }), 5000);
      pending.current = finish;
      win.postMessage({ type: 'shelf-edit:collect' }, frameOrigin());
    });

  const save = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    try {
      const r = await collect();
      if (!r.ok) return toast(r.error);
      const out = await api.editDoc(item.id, { version: docVersion, mtime: r.mtime, edits: r.edits, deletes: r.deletes });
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
    api.revertEdit(item.id, docVersion).then(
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
    onFrameLoad: () => post({ type: 'shelf-edit:start' }),
  };

  const hl = canEdit && {
    list: highlights,
    placed,
    onGo: (id) => post({ type: 'shelf-hl:goto', id }),
    onRemove: (id) => changeHighlight({ op: 'remove', id }),
    onCopy: copyHighlights,
  };

  return { canEdit, edit, hl };
}
