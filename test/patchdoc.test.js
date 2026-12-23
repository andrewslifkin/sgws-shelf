// patchDocument on plain strings: text edits and block removals spliced into the
// source, everything else byte-identical, and a refusal (never a guess) when the
// request doesn't line up with the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'parse5';
import { patchDocument, EditError } from '../server/patchdoc.js';

// Indexes the way the editor reports them: nth text node / nth element, document order.
function nodes(html) {
  const texts = [];
  const elements = [];
  const visit = (n) => {
    if (n.nodeName === '#text') texts.push(n);
    else if (n.tagName) elements.push(n);
    (n.childNodes || []).forEach(visit);
  };
  visit(parse(html));
  return { texts, elements };
}
const textAt = (html, value) => nodes(html).texts.findIndex((t) => t.value === value);
const elAt = (html, tag, nth = 0) => {
  let seen = -1;
  return nodes(html).elements.findIndex((e) => e.tagName === tag && ++seen === nth);
};
const textOf = (el) => (el.childNodes || []).map((c) => (c.nodeName === '#text' ? c.value : textOf(c))).join('');
const del = (html, tag, nth = 0) => {
  const index = elAt(html, tag, nth);
  return { index, tag, text: textOf(nodes(html).elements[index]) };
};
const edit = (html, original, text) => ({ index: textAt(html, original), original, text });
const refuses = (html, change, match) => assert.throws(() => patchDocument(html, change), (e) => e instanceof EditError && match.test(e.message));

test('a text edit changes only that text', () => {
  const html = '<body><h1>Title</h1>\n<p>Hello <b>big</b> world</p></body>';
  const r = patchDocument(html, { edits: [edit(html, 'Hello ', 'Howdy ')] });
  assert.equal(r.html, '<body><h1>Title</h1>\n<p>Howdy <b>big</b> world</p></body>');
  assert.deepEqual([r.edits, r.removed], [1, 0]);
});

test('edited text is escaped for html', () => {
  const html = '<p>x</p>';
  const r = patchDocument(html, { edits: [edit(html, 'x', 'a & b <c> d\u00a0e')] });
  assert.equal(r.html, '<p>a &amp; b &lt;c&gt; d&nbsp;e</p>');
});

test('no changes returns the file untouched', () => {
  const html = '<p>x</p>\r\n';
  assert.deepEqual(patchDocument(html, {}), { html, edits: 0, removed: 0 });
});

test('a block on its own lines is removed with them', () => {
  const html = '<body>\n  <p>one</p>\n  <p>two</p>\n  <p>three</p>\n</body>';
  const r = patchDocument(html, { deletes: [del(html, 'p', 1)] });
  assert.equal(r.html, '<body>\n  <p>one</p>\n  <p>three</p>\n</body>');
  assert.equal(r.removed, 1);
});

test('whole-line removal handles CRLF', () => {
  const html = '<body>\r\n<p>one</p>\r\n<p>two</p>\r\n</body>';
  assert.equal(patchDocument(html, { deletes: [del(html, 'p', 0)] }).html, '<body>\r\n<p>two</p>\r\n</body>');
});

test('an inline block only loses its own markup', () => {
  const html = '<ul><li>a</li><li>b</li></ul>';
  assert.equal(patchDocument(html, { deletes: [del(html, 'li', 0)] }).html, '<ul><li>b</li></ul>');
});

test('an edit inside a removed block is dropped, and a nested removal is too', () => {
  const html = '<body>\n<blockquote><p>inner</p>text</blockquote>\n<p>keep</p>\n</body>';
  const r = patchDocument(html, { edits: [edit(html, 'inner', 'changed')], deletes: [del(html, 'blockquote'), del(html, 'p', 0)] });
  assert.equal(r.html, '<body>\n<p>keep</p>\n</body>');
  assert.deepEqual([r.edits, r.removed], [0, 1]);
});

test('edits and removals combine, and everything else stays byte for byte', () => {
  const html = '<!doctype html>\r\n<html><body>\r\n  <h1>A &amp; B</h1>\r\n  <p>gone</p>\r\n  <p>Hi</p>\r\n</body></html>\r\n';
  const r = patchDocument(html, { edits: [edit(html, 'Hi', 'Bye')], deletes: [del(html, 'p', 0)] });
  assert.equal(r.html, '<!doctype html>\r\n<html><body>\r\n  <h1>A &amp; B</h1>\r\n  <p>Bye</p>\r\n</body></html>\r\n');
});

test('refuses text that no longer matches the file', () => {
  const html = '<p>x</p>';
  refuses(html, { edits: [{ index: textAt(html, 'x'), original: 'y', text: 'z' }] }, /doesn’t match/);
  refuses(html, { edits: [{ index: 99, original: 'x', text: 'z' }] }, /doesn’t match/);
});

test('refuses a removal that doesn’t match', () => {
  const html = '<body><p>x</p><div>y</div></body>';
  refuses(html, { deletes: [{ ...del(html, 'p'), tag: 'h1' }] }, /removed block/);
  refuses(html, { deletes: [{ ...del(html, 'p'), text: 'other' }] }, /removed block/);
  refuses(html, { deletes: [{ index: 99, tag: 'p', text: 'x' }] }, /removed block/);
  refuses(html, { deletes: [del(html, 'div')] }, /removed block/); // not a deletable tag
});

test('refuses text inside script, style and textarea', () => {
  for (const tag of ['script', 'style', 'textarea']) {
    const html = `<body><${tag}>code</${tag}></body>`;
    refuses(html, { edits: [edit(html, 'code', 'x')] }, new RegExp(`<${tag}>`));
  }
});

test('refuses to remove a block with no end tag', () => {
  const html = '<body><p>unclosed</body>';
  refuses(html, { deletes: [del(html, 'p')] }, /Can’t tell where/);
});

test('refuses two edits to the same text', () => {
  const html = '<p>x</p>';
  const e = edit(html, 'x', 'y');
  refuses(html, { edits: [e, e] }, /overlap/);
});
