import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleThread } from '../src/web/thread-viewport.js';

const card = (threadId: string, top: number, bottom: number) => ({ dataset: { threadId }, getBoundingClientRect: () => ({ top, bottom }) });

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
