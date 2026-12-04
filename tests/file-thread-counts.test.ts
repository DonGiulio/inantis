import assert from 'node:assert/strict'
import test from 'node:test'
import { fileThreadCounts } from '../src/web/file-thread-counts'

test('counts conversations once, including discussions on the old side of a rename', () => {
  const threads = [
    { path: 'old.ts', resolved: true, messages: ['question', 'answer'] },
    { path: 'new.ts', resolved: false, messages: ['question', 'reply', 'follow-up'] },
    { path: 'new.ts', resolved: true, messages: ['done'] },
    { path: '', resolved: false, messages: ['general discussion'] },
    { path: 'other.ts', resolved: true, messages: ['done', 'thanks'] },
  ]
  const files = [{ path: 'new.ts', oldPath: 'old.ts' }, { path: 'other.ts', oldPath: 'other.ts' }, { path: 'untouched.ts' }]
  const counts = fileThreadCounts(files, threads)
  assert.deepEqual(counts.get('new.ts'), { open: 1, closed: 2 })
  assert.deepEqual(counts.get('other.ts'), { open: 0, closed: 1 })
  assert.equal(counts.has('untouched.ts'), false)
  assert.equal(counts.has(''), false)
})
