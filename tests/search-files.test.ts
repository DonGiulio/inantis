import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { useSearchFiles } from '../src/web/search-files'
import { parseExpandedPatch, type Diff, type DiffLine } from '../src/web/types'

function review() {
  const diff = ref<Diff>({ root: '/repo', branch: 'main', base: 'HEAD', baseIsEmpty: false, baseRefs: [], baseTags: [], headTags: [], files: [] })
  const contexts = new Map<string, DiffLine[]>()
  const content = ['before', 'needle', ...Array(12).fill('other'), 'after'].join('\n')
  const search = useSearchFiles(diff, contexts, async path => ({ content: path === 'gone' ? '' : content }),
    async file => parseExpandedPatch(file.patch, file.patch))
  return { diff, contexts, search }
}

test('a context file survives refresh, joins a real change once, and resets without dropping Git changes', async () => {
  const { diff, contexts, search } = review()
  await search.add(['example'], 'needle')
  await search.refresh()
  assert.deepEqual(search.files.value.map(file => file.path), ['example'])
  assert.equal(diff.value.files.length, 0)
  const patch = '@@ -1 +1,2 @@\n+new\n needle\n'
  diff.value.files.push({ path: 'example', patch, status: 'M', contextId: 'updated', binary: false, uncommitted: true, additions: 1, deletions: 0 })
  await search.refresh()
  assert.deepEqual(search.files.value, diff.value.files)
  assert.equal(contexts.get('updated')?.find(line => line.text === 'needle')?.newLine, 2)
  search.clear()
  assert.equal(contexts.size, 0)
  assert.equal(search.files.value[0].additions, 1)
})

test('a stale result cannot add part of a batch, and changing comparison cancels pending additions', async () => {
  const { search } = review()
  await assert.rejects(search.add(['example', 'gone'], 'needle'), /gone/)
  assert.deepEqual(search.files.value, [])
  const pending = search.add(['example'], 'needle')
  search.clear()
  await pending
  assert.deepEqual(search.files.value, [])
})
