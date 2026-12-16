import type { DiffFile } from './types'

type FileRow = { kind: 'file'; file: DiffFile; label: string; depth: number }
type TreeRow = FileRow | { kind: 'directory'; path: string; label: string; depth: number }
type Directory = { files: DiffFile[]; children: Map<string, Directory> }

function directory(): Directory {
  return { files: [], children: new Map() }
}

export type FileTree = { rows: TreeRow[]; files: DiffFile[] }

export function buildFileTree(files: readonly DiffFile[]): FileTree {
  const root = directory()
  for (const file of files) {
    let parent = root
    let start = 0
    for (let slash = file.path.indexOf('/'); slash !== -1; slash = file.path.indexOf('/', start)) {
      const name = file.path.slice(start, slash)
      let child = parent.children.get(name)
      if (!child) parent.children.set(name, child = directory())
      parent = child
      start = slash + 1
    }
    parent.files.push(file)
  }

  const rows: TreeRow[] = []
  const orderedFiles: DiffFile[] = []
  function visit(parent: Directory, prefix: string, depth: number) {
    for (const file of parent.files) {
      orderedFiles.push(file)
      rows.push({ kind: 'file', file, label: file.path.slice(prefix.length), depth })
    }
    for (let [label, child] of parent.children) {
      while (!child.files.length && child.children.size === 1) {
        const [name, next] = child.children.entries().next().value!
        label += '/' + name
        child = next
      }
      const path = prefix + label
      rows.push({ kind: 'directory', path, label, depth })
      visit(child, path + '/', depth + 1)
    }
  }
  visit(root, '', 0)
  return { rows, files: orderedFiles }
}

export type CollapsedDirectories = Pick<ReadonlySet<string>, 'size' | 'has'>

export function visibleTreeRows(rows: TreeRow[], collapsed: CollapsedDirectories): TreeRow[] {
  if (!collapsed.size) return rows
  let hiddenBelow = Infinity
  const visible: TreeRow[] = []
  for (let row of rows) {
    if (row.depth > hiddenBelow) continue
    hiddenBelow = Infinity
    if (row.kind === 'directory') {
      // Filtering can compact a closed ancestor into a longer directory label.
      const start = row.path.length - row.label.length
      for (let slash = row.path.indexOf('/', start); slash !== -1; slash = row.path.indexOf('/', slash + 1)) {
        const path = row.path.slice(0, slash)
        if (!collapsed.has(path)) continue
        row = { ...row, path, label: path.slice(start) }
        break
      }
      if (collapsed.has(row.path)) hiddenBelow = row.depth
    }
    visible.push(row)
  }
  return visible
}
