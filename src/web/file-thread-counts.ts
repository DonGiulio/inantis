import type { DiffFile, Thread } from './types'

type Counts = { open: number; closed: number }

export function fileThreadCounts(files: readonly Pick<DiffFile, 'path' | 'oldPath'>[], threads: readonly Pick<Thread, 'path' | 'resolved'>[]) {
  const byPath = new Map<string, Counts>()
  for (const { path, resolved } of threads) {
    if (!path) continue
    let counts = byPath.get(path)
    if (!counts) {
      counts = { open: 0, closed: 0 }
      byPath.set(path, counts)
    }
    if (resolved) counts.closed++
    else counts.open++
  }
  const byFile = new Map<string, Counts>()
  for (const { path, oldPath } of files) {
    const current = byPath.get(path)
    const old = oldPath && oldPath !== path ? byPath.get(oldPath) : undefined
    if (current && old) byFile.set(path, { open: current.open + old.open, closed: current.closed + old.closed })
    else if (current) byFile.set(path, current)
    else if (old) byFile.set(path, old)
  }
  return byFile
}
