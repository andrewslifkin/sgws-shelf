import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The Viewer hook and the two scripts injected into documents talk by postMessage
// with string names. The scripts can't import anything, so this pins that every
// name is spelled on both sides. (It doesn't check which side sends or handles it.)
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const hook = read('../ui/src/useDocumentSession.js');
const clients = { 'shelf-edit': read('../server/editor-client.js'), 'shelf-hl': read('../server/highlighter-client.js') };
// Sent by a client script that the hook deliberately doesn't listen for (it starts the editor on frame load).
const CLIENT_ONLY = new Set(['shelf-edit:ready']);
const names = (src, prefix) => new Set(src.match(new RegExp(`${prefix}:[a-z-]+`, 'g')) || []);

for (const [prefix, client] of Object.entries(clients)) {
  test(`${prefix} message names match between the hook and its client script`, () => {
    const inHook = names(hook, prefix);
    const inClient = names(client, prefix);
    assert.ok(inHook.size > 0 && inClient.size > 0, 'no message names found');
    assert.deepEqual([...inHook].filter((n) => !inClient.has(n)), [], 'in the hook only');
    assert.deepEqual([...inClient].filter((n) => !inHook.has(n) && !CLIENT_ONLY.has(n)), [], 'in the client script only');
  });
}
