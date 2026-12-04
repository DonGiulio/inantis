import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ReviewStore } from '../src/review/index.js';
import { captureAnchor, locateAnchor } from '../src/review/anchors.js';

test('normalizes, persists and exports multiline ranges while retaining drafts', () => {
  const root = mkdtempSync(join(tmpdir(), 'review-range-'));
  writeFileSync(join(root, 'code.ts'), 'one\ntwo\nthree\nfour\n');
  let store = new ReviewStore(root);
  try {
    const draft = store.create({ path: 'code.ts', line: 2, side: 'new', body: 'draft' });
    const range = store.create({ path: 'code.ts', startLine: 4, line: 2, side: 'new', body: 'range' });
    assert.equal(range.startLine, 2);
    assert.equal(range.line, 4);
    assert.equal(range.stale, false);
    store.dispose();
    store = new ReviewStore(root);
    assert.equal(store.list()[0].messages[0].body, 'draft');
    assert.equal(store.list()[1].startLine, 2);
    store.publish(range.id);
    const markdown = readFileSync(store.markdownPath(), 'utf8');
    assert.match(markdown, /"code\.ts":2-4/);
    assert.doesNotMatch(markdown, /draft/);
    store.publish(draft.id);
    assert.match(readFileSync(store.markdownPath(), 'utf8'), /"code\.ts":2\n/);
    writeFileSync(join(root, 'code.ts'), 'one\nchanged\nthree\nfour\n');
    assert.equal(store.list()[1].stale, false);
    assert.equal(store.list()[1].startLine, 2);
    assert.equal(store.list()[1].line, 4);
  } finally { store.dispose(); rmSync(root, { recursive: true, force: true }); }
});

test('rejects invalid range coordinates and sides without creating a thread', () => {
  const root = mkdtempSync(join(tmpdir(), 'review-invalid-range-'));
  const store = new ReviewStore(root);
  try {
    for (const input of [
      { line: 0, side: 'new' }, { line: 1.5, side: 'new' },
      { line: 1, startLine: 0, side: 'new' }, { line: null, startLine: 1, side: 'new' },
      { line: 1, side: 'invalid' },
    ]) {
      assert.throws(() => store.create({ path: 'code.ts', body: 'x', ...input } as Parameters<typeof store.create>[0]));
    }
    assert.equal(store.list().length, 0);
  } finally { store.dispose(); rmSync(root, { recursive: true, force: true }); }
});

test('legacy single-line anchors remain valid and old-side ranges remain stale', () => {
  const root = mkdtempSync(join(tmpdir(), 'review-legacy-range-'));
  writeFileSync(join(root, 'code.ts'), 'one\ntwo\nthree\n');
  let store = new ReviewStore(root);
  try {
    store.create({ path: 'code.ts', line: 2, side: 'new', body: 'legacy' });
    store.dispose();
    const key = createHash('sha256').update(realpathSync.native(root)).digest('hex');
    const db = new DatabaseSync(join(homedir(), '.agentic-change-reviewer', `${key}.sqlite`));
    try {
      const row = db.prepare('SELECT threads FROM review WHERE singleton = 1').get() as { threads: string };
      const threads = JSON.parse(row.threads);
      delete threads[0].startLine;
      threads[0].anchor = { fileHash: threads[0].anchor.fileHash, lineText: 'two' };
      db.prepare('UPDATE review SET threads = ? WHERE singleton = 1').run(JSON.stringify(threads));
    } finally { db.close(); }
    store = new ReviewStore(root);
    assert.equal(store.list()[0].stale, false);
    assert.equal(store.list()[0].messages[0].body, 'legacy');
    writeFileSync(join(root, 'code.ts'), 'intro\none\ntwo\nthree\n');
    assert.equal(store.list()[0].line, 3);
    writeFileSync(join(root, 'code.ts'), 'one\ntwo\nthree\ntwo\n');
    assert.equal(store.list()[0].stale, true);
    writeFileSync(join(root, 'code.ts'), 'one\nchanged\nthree\n');
    assert.equal(store.list()[0].stale, true);
    const old = store.create({ path: 'code.ts', line: 3, startLine: 1, side: 'old', body: 'old range' });
    assert.equal(old.stale, true);
    assert.equal(old.startLine, 1);
  } finally { store.dispose(); rmSync(root, { recursive: true, force: true }); }
});

test('resizes an edited range only within identifiable surviving boundaries', () => {
  const original = Buffer.from('before\ncheck(input)\nwrite(input)\nafter\n');
  const anchor = captureAnchor(original, 3, 2)!;
  assert.deepEqual(locateAnchor(Buffer.from('intro\nbefore\nread(value)\ncheck(value)\nwrite(value)\nafter\n'), anchor, 3, 2), { startLine: 3, line: 5 });
  assert.deepEqual(locateAnchor(Buffer.from('before\nprocess(value)\nafter\n'), anchor, 3, 2), { line: 2 });
  assert.equal(locateAnchor(Buffer.from('before\nafter\n'), anchor, 3, 2), null);
  assert.equal(locateAnchor(Buffer.from('before\nreplacement\nunrelated\n'), anchor, 3, 2), null);
});

test('keeps an intact range narrow when new lines are inserted at its boundaries', () => {
  const original = Buffer.from('before\nfirst\nsecond\nafter\n');
  const anchor = captureAnchor(original, 3, 2)!;
  assert.deepEqual(locateAnchor(Buffer.from('before\nintro\nfirst\nsecond\noutro\nafter\n'), anchor, 3, 2), { startLine: 3, line: 4 });
});

test('marks agent findings stale when no valid new-side anchor can be captured', () => {
  const root = mkdtempSync(join(tmpdir(), 'review-agent-anchor-'));
  writeFileSync(join(root, 'code.ts'), 'one\ntwo\n');
  const store = new ReviewStore(root);
  try {
    assert.throws(() => store.createAsAgent({ path: 'missing.ts', line: 1, side: 'new', body: 'finding' }), /Cannot anchor/);
    assert.throws(() => store.createAsAgent({ path: 'code.ts', line: 5, side: 'new', body: 'finding' }), /Cannot anchor/);
    const old = store.createAsAgent({ path: 'missing.ts', startLine: 1, line: 2, side: 'old', body: 'old-side finding' });
    assert.equal(old.stale, true);
    assert.equal(old.startLine, 1);
    assert.equal(store.list().length, 1);
  } finally { store.dispose(); rmSync(root, { recursive: true, force: true }); }
});
