import { computed, shallowReactive, type Ref } from 'vue'
import { mapOrdered } from '../git/map-ordered'
import { searchContext, unchangedContext } from './search-context'
import { t } from './i18n'
import type { Diff, DiffFile, DiffLine } from './types'

type Addition = { file: DiffFile; queries: string[] }

export function useSearchFiles(
  diff: Ref<Diff | null>, contexts: Map<string, DiffLine[]>,
  readFile: (path: string) => Promise<{ content: string }>, readContext: (file: DiffFile) => Promise<DiffLine[]>,
) {
  // Keep the Git stream authoritative for changes, including when a previously
  // unchanged search result starts appearing in the stream after an edit.
  const added = shallowReactive(new Map<string, Addition>())
  const files = computed(() => {
    const changes = diff.value?.files ?? []
    if (!added.size) return changes
    const paths = new Set(changes.map(file => file.path))
    const result = changes.slice()
    for (const { file } of added.values()) if (file.status === 'context' && !paths.has(file.path)) result.push(file)
    return result
  })
  let revision = 0
  function clear() {
    revision++
    for (const { file } of added.values()) contexts.delete(file.contextId)
    added.clear()
  }

  // Stage a batch before publishing it so a failed read leaves the checkboxes accurate.
  async function add(paths: string[], query?: string) {
    const version = revision
    const changes = new Map(diff.value?.files.map(file => [file.path, file]))
    const pending = []
    for await (const item of mapOrdered(paths, 4, async path => {
      const previous = added.get(path)
      const file = changes.get(path) ?? {
        path, contextId: `context:${path}`, status: 'context', additions: 0, deletions: 0,
        patch: '', binary: false, uncommitted: false,
      }
      let source = contexts.get(file.contextId)
      if (!source) source = file.status === 'context' ? unchangedContext((await readFile(path)).content) : await readContext(file)
      const queries = previous?.queries ?? []
      const lines = searchContext(source, query ? [query] : queries)
      if (!lines && query) throw new Error(t('searchChanged', { path }))
      return { file, lines, queries: query && !queries.includes(query) ? [...queries, query] : queries }
    })) pending.push(item)
    if (version !== revision) return false
    for (const { file, lines, queries } of pending) {
      const old = added.get(file.path)
      if (old && old.file.contextId !== file.contextId) contexts.delete(old.file.contextId)
      if (!lines) { added.delete(file.path); continue }
      contexts.set(file.contextId, lines)
      added.set(file.path, { file, queries })
    }
    return true
  }

  async function refresh() {
    if (!added.size) return
    const changes = new Map(diff.value?.files.map(file => [file.path, file.contextId]))
    const changed: string[] = []
    for (const [path, { file }] of added) {
      if (changes.get(path) !== (file.status === 'context' ? undefined : file.contextId)) changed.push(path)
    }
    if (changed.length) await add(changed)
  }
  return { files, add, clear, refresh }
}
