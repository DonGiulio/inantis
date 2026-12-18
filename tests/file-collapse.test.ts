import assert from 'node:assert/strict'
import test from 'node:test'
import { useFileCollapse } from '../src/web/file-collapse'

test('reopening a folder restores only the diffs it closed', () => {
  const { toggleDirectory, isFileCollapsed, setFileCollapsed } = useFileCollapse()
  setFileCollapsed('src/manual.ts', true)
  toggleDirectory('src/lib')
  toggleDirectory('src')
  assert.equal(isFileCollapsed('src/main.ts'), true)
  assert.equal(isFileCollapsed('src/other/new.ts'), true)
  assert.equal(isFileCollapsed('src2/main.ts'), false)
  toggleDirectory('src')
  assert.equal(isFileCollapsed('src/main.ts'), false)
  assert.equal(isFileCollapsed('src/manual.ts'), true)
  assert.equal(isFileCollapsed('src/lib/index.ts'), true)
  toggleDirectory('src/lib')
  assert.equal(isFileCollapsed('src/lib/index.ts'), false)
})

test('sidebar-only actions leave diffs alone and reopening releases an earlier linked collapse', () => {
  const { toggleDirectory, isFileCollapsed, collapsedDirectories, collapseDiffs } = useFileCollapse()
  collapseDiffs.value = false
  toggleDirectory('src/lib')
  assert.equal(collapsedDirectories.has('src/lib'), true)
  assert.equal(isFileCollapsed('src/lib/a.ts'), false)
  collapseDiffs.value = true
  toggleDirectory('src')
  assert.equal(isFileCollapsed('src/lib/a.ts'), true)
  collapseDiffs.value = false
  toggleDirectory('src')
  assert.equal(isFileCollapsed('src/lib/a.ts'), false)
})

test('revealing a comment opens its whole sidebar path but not unrelated folders or manually closed siblings', () => {
  const { toggleDirectory, collapseDiffs, collapsedDirectories, setFileCollapsed, isFileCollapsed, revealFile } = useFileCollapse()
  const path = 'src/lib/utils/a.ts'
  setFileCollapsed(path, true)
  setFileCollapsed('src/lib/b.ts', true)
  toggleDirectory('src/lib')
  toggleDirectory('src/lib2')
  collapseDiffs.value = false
  toggleDirectory('src')
  revealFile(path)
  assert.deepEqual([...collapsedDirectories.keys()], ['src/lib2'])
  assert.equal(isFileCollapsed(path), false)
  assert.equal(isFileCollapsed('src/lib/b.ts'), true)
})

test('opening a file inside closed folders reveals only that file until the next collapse', () => {
  const { toggleDirectory, isFileCollapsed, setFileCollapsed } = useFileCollapse()
  toggleDirectory('src/lib')
  toggleDirectory('src')
  setFileCollapsed('src/lib/a.ts', false)
  assert.equal(isFileCollapsed('src/lib/a.ts'), false)
  assert.equal(isFileCollapsed('src/lib/b.ts'), true)
  toggleDirectory('src')
  assert.equal(isFileCollapsed('src/lib/a.ts'), false)
  toggleDirectory('src')
  assert.equal(isFileCollapsed('src/lib/a.ts'), true)
})
