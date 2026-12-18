import { splitRows } from './split-rows'
import type { DiffLine } from './types'

export type MatchPart = { row: number; key: string; start: number; end: number }
export type Occurrence = { path: string; column: 'old' | 'new' | 'unified'; parts: MatchPart[] }

export function findOccurrences(path: string, lines: DiffLine[], split: boolean, query: string): Occurrence[] {
  if (!query) return []
  const rows = split ? splitRows(lines) : undefined
  const found: Occurrence[] = []
  const terms = query.split('\n')
  const length = rows?.length ?? lines.length
  for (let row = 0; row < length; row++) {
    if (rows) {
      if (rows[row].old) scan(rows[row].old!, row, 'old')
      if (rows[row].new) scan(rows[row].new!, row, 'new')
    } else {
      const line = lines[row]
      if (line.oldLine !== undefined) scan(line, row, 'old')
      // Unified context has one rendered copy, but either side can continue a multiline match.
      if (line.newLine !== undefined && (line.oldLine === undefined || terms.length > 1)) scan(line, row, 'new')
    }
  }
  return found

  function scan(line: DiffLine, row: number, side: 'old' | 'new') {
    const column = rows ? side : 'unified'
    const key = rows ? rows[row].key : line.key
    if (terms.length === 1) {
      for (let start = line.text.indexOf(query); start !== -1; start = line.text.indexOf(query, start + query.length)) {
        found.push({ path, column, parts: [{ row, key, start, end: start + query.length }] })
      }
      return
    }
    if (!line.text.endsWith(terms[0])) return
    const number = side === 'old' ? 'oldLine' : 'newLine'
    const parts = [{ row, key, start: line.text.length - terms[0].length, end: line.text.length }]
    let next = row
    for (let i = 1; i < terms.length; i++) {
      let continuation: DiffLine | undefined
      // Insertions don't interrupt the old side, nor deletions the new side.
      do {
        if (++next >= length) return
        if (rows ? rows[next].header : lines[next].oldLine === undefined && lines[next].newLine === undefined) return
        continuation = rows ? rows[next][side] : lines[next]
      } while (continuation?.[number] === undefined)
      if (continuation[number] !== line[number]! + i) return
      if (i === terms.length - 1 ? !continuation.text.startsWith(terms[i]) : continuation.text !== terms[i]) return
      parts.push({ row: next, key: rows ? rows[next].key : continuation.key, start: 0, end: terms[i].length })
    }
    const previous = found.at(-1)
    if (!rows && side === 'new' && previous && parts.every((part, i) => part.row === previous.parts[i].row)) return
    found.push({ path, column, parts })
  }
}

export function revealFolds<K>(parts: readonly Pick<MatchPart, 'row'>[], folds: Map<number, number>, closed: Set<K>, key: (start: number) => K) {
  if (!closed.size) return
  for (const [start, end] of folds) {
    if (parts.some(part => part.row > start && part.row <= end)) closed.delete(key(start))
  }
}
