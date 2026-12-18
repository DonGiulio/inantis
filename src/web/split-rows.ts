import type { DiffLine } from './types'

export type Row = { key: string; header?: DiffLine; old?: DiffLine; new?: DiffLine }

// Parsed line arrays are replaced, not mutated, when context expands.
const paired = new WeakMap<DiffLine[], Row[]>()
export function splitRows(lines: DiffLine[]): Row[] {
  const cached = paired.get(lines)
  if (cached) return cached
  const result: Row[] = []
  for (let i = 0; i < lines.length;) {
    const line = lines[i]
    if (line.kind === 'deletion' || line.kind === 'addition') {
      const old: DiffLine[] = [], added: DiffLine[] = []
      while (i < lines.length && (lines[i].kind === 'deletion' || lines[i].kind === 'addition')) {
        const item = lines[i++]
        ;(item.kind === 'deletion' ? old : added).push(item)
      }
      for (let n = 0; n < Math.max(old.length, added.length); n++) result.push({ key: `${line.key}-${n}`, old: old[n], new: added[n] })
    } else {
      result.push(line.kind === 'context' ? { key: line.key, old: line, new: line } : { key: line.key, header: line })
      i++
    }
  }
  paired.set(lines, result)
  return result
}
