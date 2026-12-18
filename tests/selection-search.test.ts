import assert from 'node:assert/strict'
import test from 'node:test'
import { findOccurrences, revealFolds } from '../src/web/selection-search'
import { parsePatch } from '../src/web/types'

const lines = parsePatch(`@@ -1,4 +1,4 @@
 needle
-needle old
-other
+replacement
+needle needle
 tail
`)

test('unified results count shared context once and keep both occurrences inside an unmounted diff', () => {
  const matches = findOccurrences('src/a.ts', lines, false, 'needle')
  assert.deepEqual(matches.map(m => [m.parts[0].row, m.parts[0].start]), [[1, 0], [2, 0], [5, 0], [5, 7]])
})

test('split results follow paired rows and distinguish the two copies of context', () => {
  const matches = findOccurrences('src/a.ts', lines, true, 'needle')
  assert.deepEqual(matches.map(m => [m.parts[0].row, m.column]), [[1, 'old'], [1, 'new'], [2, 'old'], [3, 'new'], [3, 'new']])
})

test('multiline selections stay on one side and never cross omitted context', () => {
  const [match] = findOccurrences('a.ts', lines, false, 'needle\nreplacement')
  assert.deepEqual(match.parts.map(p => [p.row, p.start, p.end]), [[1, 0, 6], [4, 0, 11]])
  assert.deepEqual(findOccurrences('a.ts', lines, true, 'other\nreplacement'), [])
  const hunks = parsePatch('@@ -1 +1 @@\n one\n@@ -7 +7 @@\n two')
  assert.deepEqual(findOccurrences('a.ts', hunks, false, 'one\ntwo'), [])
})

test('revealing a multiline result opens nested folds but preserves unrelated blocks', () => {
  const closed = new Set([0, 1, 4, 8])
  revealFolds([{ row: 1 }, { row: 2 }, { row: 5 }], new Map([[0, 7], [1, 3], [4, 6], [8, 10]]), closed, index => index)
  assert.deepEqual([...closed], [8])
})
