import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextThreadIndex, threadsForNavigation, visibleThread } from '../src/web/thread-viewport.js';
import type { Thread } from '../src/web/types.js';

const card = (threadId: string, top: number, bottom: number) => ({ dataset: { threadId }, getBoundingClientRect: () => ({ top, bottom }) });

test('the counter and both arrows skip resolved discussions until they are reopened', () => {
  const thread = (id: string, line: number, resolved: boolean): Thread => ({
    id, path: 'a.ts', line, side: 'new', resolved, messages: [],
  });
  const a = thread('A', 1, false), b = thread('B', 2, true), c = thread('C', 3, false);
  const threads = [c, b, a];
  const files = [{ path: 'a.ts' }];
  const open = threadsForNavigation(threads, files);
  assert.deepEqual(open.map(t => t.id), ['A', 'C']);
  assert.equal(open[nextThreadIndex(open, [], 400, 'A', '', 1)].id, 'C');
  assert.equal(open[nextThreadIndex(open, [], 400, 'C', '', -1)].id, 'A');
  a.resolved = c.resolved = true;
  assert.deepEqual(threadsForNavigation(threads, files), []);
  b.resolved = false;
  assert.deepEqual(threadsForNavigation(threads, files).map(t => t.id), ['B']);
});

test('scroll chooses the visible discussion nearest the middle and keeps the last one in empty space', () => {
  const cards = [card('above', -120, 0), card('reading', 110, 310), card('next', 325, 450)];
  assert.equal(visibleThread(cards, 400, 'above', ''), 'reading');
  assert.equal(visibleThread([card('above', -100, 0), card('below', 400, 490)], 400, 'reading', ''), 'reading');
  assert.equal(visibleThread([], 400, '', ''), '');
});

test('an explicitly opened discussion takes precedence only while visible', () => {
  const main = card('main', 120, 280);
  assert.equal(visibleThread([main, card('opened', 370, 480)], 400, 'main', 'opened'), 'opened');
  assert.equal(visibleThread([main, card('opened', 401, 500)], 400, 'opened', 'opened'), 'main');
});
