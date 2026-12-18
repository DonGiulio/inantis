import { reactive, ref } from 'vue'

export function useFileCollapse() {
  const collapseDiffs = ref(true)
  const collapsedFiles = reactive(new Set<string>())
  // null means sidebar only. Linked folders track files explicitly reopened within them.
  const collapsedDirectories = reactive(new Map<string, Set<string> | null>())

  function toggleDirectory(path: string) {
    if (collapsedDirectories.delete(path)) return
    collapsedDirectories.set(path, collapseDiffs.value ? new Set<string>() : null)
  }

  function isFileCollapsed(path: string) {
    if (collapsedFiles.has(path)) return true
    if (!collapsedDirectories.size) return false
    for (let slash = path.indexOf('/'); slash !== -1; slash = path.indexOf('/', slash + 1)) {
      const reopened = collapsedDirectories.get(path.slice(0, slash))
      if (reopened && !reopened.has(path)) return true
    }
    return false
  }

  function setFileCollapsed(path: string, closed: boolean) {
    if (closed) {
      collapsedFiles.add(path)
      return
    }
    collapsedFiles.delete(path)
    for (const [directory, reopened] of collapsedDirectories) {
      if (reopened && path.startsWith(directory + '/')) reopened.add(path)
    }
  }

  function revealFile(path: string) {
    collapsedFiles.delete(path)
    for (const directory of collapsedDirectories.keys()) {
      if (path.startsWith(directory + '/')) collapsedDirectories.delete(directory)
    }
  }

  return { collapseDiffs, collapsedFiles, collapsedDirectories, toggleDirectory, isFileCollapsed, setFileCollapsed, revealFile }
}
