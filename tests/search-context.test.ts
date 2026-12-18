import assert from 'node:assert/strict'
import test from 'node:test'
import { parseExpandedPatch, revealContext, type DiffLine } from '../src/web/types'
import { searchContext, unchangedContext } from '../src/web/search-context'

const numbered = Array.from({ length: 30 }, (_, i) => `row ${i + 1}`)
const shown = (lines: DiffLine[]) => lines.flatMap(line => line.newLine ?? [])

test('adds three context lines around matches, merges overlaps, and keeps both ends expandable', () => {
  const content = numbered.map((s, i) => i === 6 || i === 11 ? 'same' : s).join('\r\n') + '\r\n'
  const lines = searchContext(unchangedContext(content), ['same'])!
  assert.deepEqual(shown(lines), [4,5,6,7,8,9,10,11,12,13,14,15])
  assert.equal(lines[0].hiddenLines?.length, 3)
  assert.equal(lines.at(-1)?.hiddenLines?.length, 15)
  const more = revealContext(lines, lines.at(-1)!.key, 'all')
  assert.equal(more.at(-1)?.newLine, 30)
  assert.equal(more.at(-1)?.oldLine, 30)
  assert.equal(more.at(-1)?.text, 'row 30')
})

test('adding another selection preserves existing snippets, gaps and manually expanded context', () => {
  const first = searchContext(unchangedContext(numbered.join('\n')), ['row 26'])!
  const more = revealContext(first, first.at(-1)!.key, 'all')
  const next = searchContext(more, ['row 5\nrow 6'])!
  assert.deepEqual(shown(next), [2,3,4,5,6,7,8,9,23,24,25,26,27,28,29,30])
  assert.deepEqual(searchContext(next, ['row 5\nrow 6']), next)
  assert.equal(searchContext(next, ['gone']), undefined)
})

test('keeps real additions, deletions and shifted line numbers when revealing an omitted match', () => {
  const patch = '@@ -1,2 +1,3 @@\n row 1\n-old\n+new\n+extra\n'
  const full = patch.replace('-1,2 +1,3', '-1,30 +1,31') + numbered.slice(2).map(s => ` ${s}\n`).join('')
  const lines = parseExpandedPatch(patch, full)
  const result = searchContext(lines, ['row 12'])!
  assert.deepEqual(result.filter(l => ['addition','deletion'].includes(l.kind)).map(l => l.text), ['old','new','extra'])
  assert.deepEqual(shown(result), [1,2,3,10,11,12,13,14,15,16])
  assert.equal(result.find(l => l.text === 'row 12')?.oldLine, 12)
  assert.equal(searchContext(lines, ['old']), undefined)
  assert.equal(searchContext(lines, ['new\nextra'])?.filter(l => l.text === 'new').length, 1)
})
