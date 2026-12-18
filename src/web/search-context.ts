import type { DiffLine } from './types'

function gap(hiddenLines: DiffLine[]): DiffLine {
  const first = hiddenLines[0]
  return { kind: 'gap', key: `gap:${first.oldLine}:${first.newLine}`, text: '', hiddenLines }
}

export function unchangedContext(content: string): DiffLine[] {
  const text = content.replaceAll('\r\n', '\n').split('\n')
  if (text.at(-1) === '') text.pop()
  if (!text.length) return []
  return [gap(text.map((text, index) => ({
    kind: 'context', key: `expanded:${index + 1}:${index + 1}`, text, oldLine: index + 1, newLine: index + 1,
  })))]
}

// Search the working copy only. Deleted lines and hunk headers have no newLine.
// Keep the original diff rows and split just the gaps touched by a match.
export function searchContext(lines: DiffLine[], queries: readonly string[]): DiffLine[] | undefined {
  const text: string[] = []
  for (const line of lines) {
    if (line.hiddenLines) {
      for (const hidden of line.hiddenLines) text.push(hidden.text)
    } else if (line.newLine !== undefined) text.push(line.text)
  }
  const content = text.join('\n').replaceAll('\r\n', '\n')
  const show = new Uint8Array(text.length + 1)
  let found = false
  for (const selection of queries) {
    const query = selection.replaceAll('\r\n', '\n')
    if (!query) continue
    const height = query.split('\n').length
    let line = 1, end = content.indexOf('\n')
    for (let at = content.indexOf(query); at !== -1; at = content.indexOf(query, end + 1)) {
      while (end !== -1 && at > end) {
        line++
        end = content.indexOf('\n', end + 1)
      }
      show.fill(1, Math.max(1, line - 3), line + height + 3)
      found = true
      if (end === -1) break
    }
  }
  if (!found) return undefined

  const result: DiffLine[] = []
  const obsoleteHeaders = new Set<string>()
  for (const line of lines) {
    const hidden = line.hiddenLines
    if (!hidden) { result.push(line); continue }
    let start = 0
    for (let i = 0; i < hidden.length; i++) {
      if (!show[hidden[i].newLine!]) continue
      if (line.hunkKey) obsoleteHeaders.add(line.hunkKey)
      if (i > start) result.push(gap(hidden.slice(start, i)))
      result.push(hidden[i])
      start = i + 1
    }
    if (!start) result.push(line)
    else if (start < hidden.length) result.push(gap(hidden.slice(start)))
  }
  return obsoleteHeaders.size ? result.filter(line => !obsoleteHeaders.has(line.key)) : result
}
