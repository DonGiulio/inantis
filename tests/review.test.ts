import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ReviewStore } from '../src/review/index.js';
import { captureAnchor, locateAnchor } from '../src/review/anchors.js';

test('drafts persist and published Markdown is protected', () => {
  const root = mkdtempSync(join(tmpdir(), 'review-store-'));
  let store = new ReviewStore(root);
  try {
    const thread = store.create({ path: 'a.ts', line: 4, side: 'new', body: 'Check this' });
    assert.equal(readdirSync(root).length, 0);
    store.dispose();
    store = new ReviewStore(root);
    assert.equal(store.list()[0].messages[0].body, 'Check this');
    store.publish(thread.id);
    const file = store.markdownPath();
    assert.match(readFileSync(file, 'utf8'), /Check this/);
    store.resolve(thread.id, true);
    assert.match(readFileSync(file, 'utf8'), /Status: resolved/);
    writeFileSync(file, 'modified externally');
    assert.throws(() => store.resolve(thread.id, false), /changed externally/i);
    assert.equal(readFileSync(file, 'utf8'), 'modified externally');
  } finally { store.dispose(); rmSync(root, { recursive: true, force: true }); }
});

test('keeps a discussion on its uniquely identifiable line as code moves', () => {
  const root = mkdtempSync(join(tmpdir(), 'review-anchor-'));
  writeFileSync(join(root, 'code.ts'), 'first\nsecond\n');
  const store = new ReviewStore(root);
  try {
    store.create({ path: 'code.ts', line: 2, side: 'new', body: 'Check' });
    assert.equal(store.list()[0].stale, false);
    writeFileSync(join(root, 'code.ts'), 'inserted\nfirst\nsecond\n');
    assert.equal(store.list()[0].stale, false);
    assert.equal(store.list()[0].line, 3);
    writeFileSync(join(root, 'code.ts'), 'second\nfirst\nsecond\n');
    assert.equal(store.list()[0].stale, false);
    assert.equal(store.list()[0].line, 3);
  } finally { store.dispose(); rmSync(root, { recursive: true, force: true }); }
});

test('reports stale anchors when the file disappears, range is ambiguous, or content no longer matches', () => {
  const root = mkdtempSync(join(tmpdir(), 'review-stale-'));
  writeFileSync(join(root, 'code.ts'), 'first\nsecond\nthird\n');
  const store = new ReviewStore(root);
  try {
    const unique = store.create({ path: 'code.ts', line: 2, side: 'new', body: 'unique' });
    const range = store.create({ path: 'code.ts', startLine: 1, line: 2, side: 'new', body: 'range' });
    const missing = store.create({ path: 'missing.ts', line: 1, side: 'new', body: 'missing' });
    assert.equal(unique.stale, false);
    assert.equal(range.stale, false);
    assert.equal(missing.stale, true);
    writeFileSync(join(root, 'code.ts'), 'first\nsecond\nsecond\nthird\n');
    assert.equal(store.list().find(thread => thread.id === unique.id)?.stale, true);
    writeFileSync(join(root, 'code.ts'), 'changed\ncontent\n');
    assert.equal(store.list().find(thread => thread.id === range.id)?.stale, true);
  } finally { store.dispose(); rmSync(root, { recursive: true, force: true }); }
});

test('follows an edited line rather than its unchanged copy and detects deletion', () => {
  const original = Buffer.from('enter();\nact();\nleave();\nother();\nact();\nstop();\n');
  const anchor = captureAnchor(original, 2, 2)!;
  assert.deepEqual(locateAnchor(Buffer.from('setup();\nenter();\nact(value);\nleave();\nother();\nact();\nstop();\n'), anchor, 2), { line: 3 });
  assert.equal(locateAnchor(Buffer.from('enter();\nleave();\nother();\nact();\nstop();\n'), anchor, 2), null);
  assert.equal(locateAnchor(Buffer.from('other();\nact();\nstop();\n'), anchor, 2), null);
});

test('follows a uniquely moved exact line even when its old neighbors close the gap', () => {
  const original = Buffer.from('open\nact\nclose\n');
  assert.deepEqual(locateAnchor(Buffer.from('open\nclose\nact\n'), captureAnchor(original, 2, 2)!, 2), { line: 3 });
});

test('does not choose between two adjacent copies using the longer flank', () => {
  const original = Buffer.from('initialize\nopen\nact\nclose\n');
  assert.equal(locateAnchor(Buffer.from('initialize\nopen\nact\nact\nclose\n'), captureAnchor(original, 3, 3)!, 3), null);
});

test('does not reattach to another block that already had the same surrounding lines', () => {
  const original = Buffer.from('enter\ntarget\nleave\ndivider\nenter\nunrelated\nleave\n');
  assert.equal(locateAnchor(Buffer.from('enter\nunrelated\nleave\n'), captureAnchor(original, 2, 2)!, 2), null);
  const atEdge = Buffer.from('target\nleave\ndivider\nunrelated\nleave\n');
  assert.equal(locateAnchor(Buffer.from('unrelated\nleave\n'), captureAnchor(atEdge, 1, 1)!, 1), null);
});

test('keeps uniquely intact text when identical surroundings could bound another edit', () => {
  const original = 'a\nb\nc\ntarget\nd\ne\nf\nseparator\na\nb\nc\nother\nd\ne\nf\n';
  const anchor = captureAnchor(Buffer.from(original), 4, 4)!;
  assert.deepEqual(locateAnchor(Buffer.from(original + 'appended\n'), anchor, 4), { line: 4 });
});

test('keeps uniquely intact text when repeated delimiters only make the edited width uncertain', () => {
  const anchor = captureAnchor(Buffer.from('open\nact\n}\n'), 2, 2)!;
  assert.deepEqual(locateAnchor(Buffer.from('intro\nopen\nact\n}\n}\n'), anchor, 2), { line: 3 });
});

test('does not use proximity, repeated punctuation or a blank line to guess an edited target', () => {
  const anchor = captureAnchor(Buffer.from('enter();\nact();\nleave();\n'), 2, 2)!;
  const twice = 'enter();\nchanged();\nleave();\nenter();\nchanged();\nleave();\n';
  assert.equal(locateAnchor(Buffer.from(twice), anchor, 2), null);
  const braces = captureAnchor(Buffer.from('}\n\nact();\n}\n'), 3, 3)!;
  assert.equal(locateAnchor(Buffer.from('}\n\nunrelated();\n}\n'), braces, 3), null);
});

test('uses file edges with a surviving neighbor, never an edge alone', () => {
  const original = Buffer.from('first\nmiddle\nlast');
  assert.deepEqual(locateAnchor(Buffer.from('changed\nmiddle\nlast'), captureAnchor(original, 1, 1)!, 1), { line: 1 });
  assert.deepEqual(locateAnchor(Buffer.from('first\nmiddle\nchanged'), captureAnchor(original, 3, 3)!, 3), { line: 3 });
  assert.equal(locateAnchor(Buffer.from('new\n'), captureAnchor(Buffer.from('old\n'), 1, 1)!, 1), null);
});

test('a trailing newline is not an anchorable line and ranges must be ordered integers', () => {
  const file = Buffer.from('one\n\n');
  assert.ok(captureAnchor(file, 2, 2));
  for (const [end, start] of [[3, 3], [1, 2], [1, 0], [1.5, 1], [2, 1.5]]) {
    assert.equal(captureAnchor(file, end, start), null);
  }
});

test('binary content can neither receive nor retain a text anchor', () => {
  const anchor = captureAnchor(Buffer.from('first\nact\n'), 2, 2)!;
  for (const binary of [Buffer.from('first\u0000\nact\n'), Buffer.from([0xff, 10, 97, 99, 116, 10])]) {
    assert.equal(captureAnchor(binary, 2, 2), null);
    assert.equal(locateAnchor(binary, anchor, 2), null);
  }
});

test('rejects invalid comments directories and allows repeated disposal', () => {
  const root = mkdtempSync(join(tmpdir(), 'review-invalid-dir-'));
  const file = join(root, 'not-a-directory');
  writeFileSync(file, 'file');
  assert.throws(() => new ReviewStore(root, '   '), /must not be empty/);
  assert.throws(() => new ReviewStore(root, 'not-a-directory'), /not a directory/);
  const store = new ReviewStore(root);
  store.dispose();
  store.dispose();
  assert.throws(() => store.list(), /closed/);
  rmSync(root, { recursive: true, force: true });
});
