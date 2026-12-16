import assert from 'node:assert/strict'
import test from 'node:test'
import { buildFileTree, visibleTreeRows } from '../src/web/file-tree'
import type { DiffFile } from '../src/web/types'

function files(paths: string[]): DiffFile[] {
  return paths.map(path => ({ path, status: 'A', additions: 1, deletions: 0, binary: false, patch: '', contextId: 'v1', uncommitted: true }))
}

function outline(paths: string[]) {
  return buildFileTree(files(paths)).rows.map(row => [row.depth, row.label, row.kind === 'file' ? row.file.path : row.path])
}

test('late arrivals follow tree order in the flat list and diffs, even under collapsed folders', () => {
  const input = files(['src/lib/x.ts', 'tests/x.ts', 'src/main.ts', 'README.md'])
  const tree = buildFileTree(input)
  const visible = visibleTreeRows(tree.rows, new Set(['src']))
  assert.deepEqual(visible.map(row => row.label), ['README.md', 'src', 'tests', 'x.ts'])
  assert.deepEqual(tree.files.map(file => file.path), ['README.md', 'src/main.ts', 'src/lib/x.ts', 'tests/x.ts'])
})

test('compacts directory chains but keeps direct files above nested directories', () => {
  assert.deepEqual(outline(['bin/data/other/items.js', 'bin/data/items.js', 'LICENSE']), [
    [0, 'LICENSE', 'LICENSE'],
    [0, 'bin/data', 'bin/data'],
    [1, 'items.js', 'bin/data/items.js'],
    [1, 'other', 'bin/data/other'],
    [2, 'items.js', 'bin/data/other/items.js'],
  ])
})

test('keeps branching ancestors and compacts only within each filtered branch', () => {
  const paths = ['src/a/b/x.js', 'src/c/x.js']
  assert.deepEqual(outline(paths), [
    [0, 'src', 'src'],
    [1, 'a/b', 'src/a/b'],
    [2, 'x.js', 'src/a/b/x.js'],
    [1, 'c', 'src/c'],
    [2, 'x.js', 'src/c/x.js'],
  ])
  assert.deepEqual(outline(paths.slice(1)), [[0, 'src/c', 'src/c'], [1, 'x.js', 'src/c/x.js']])
})

test('filtering down to one branch keeps a closed ancestor available to reopen', () => {
  const { rows } = buildFileTree(files(['src/lib/nested/a.ts', 'tests/a.ts']))
  const closed = new Set(['src/lib'])
  assert.deepEqual(visibleTreeRows(rows, closed).map(row => row.label), ['src/lib', 'tests', 'a.ts'])
  closed.clear()
  assert.deepEqual(visibleTreeRows(rows, closed).map(row => row.label), ['src/lib/nested', 'a.ts', 'tests', 'a.ts'])
})

test('collapsing a compact path hides only its descendants and preserves nested disclosure', () => {
  const { rows } = buildFileTree(files(['bin/data/a', 'bin/data/other/b', 'bin/data2/c']))
  const closed = new Set(['bin/data/other', 'bin/data'])
  const labels = () => visibleTreeRows(rows, closed).map(row => row.label)
  assert.deepEqual(labels(), ['bin', 'data', 'data2', 'c'])
  closed.delete('bin/data')
  assert.deepEqual(labels(), ['bin', 'data', 'a', 'other', 'data2', 'c'])
  closed.clear()
  assert.deepEqual(labels(), ['bin', 'data', 'a', 'other', 'b', 'data2', 'c'])
})
