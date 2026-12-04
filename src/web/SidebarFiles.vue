<script setup lang="ts">
import { computed, reactive } from 'vue'
import FileIcon from './FileIcon.vue'
import SidebarFileRow from './SidebarFileRow.vue'
import { fileTreeRows, visibleTreeRows } from './file-tree'
import { t } from './i18n'
import type { DiffFile } from './types'

const props = defineProps<{
  files: DiffFile[]
  tree: boolean
  reviewed: Record<string, string>
  activeFile: string
  selectionCounts: Record<string, number>
  counts: Map<string, { open: number; closed: number }>
  shownClosed: Set<string>
}>()
const emit = defineEmits<{ jump: [path: string]; toggleClosed: [file: DiffFile] }>()
const collapsed = reactive(new Set<string>())
function toggleDirectory(path: string) {
  if (!collapsed.delete(path)) collapsed.add(path)
}
const treeRows = computed(() => fileTreeRows(props.files))
const rows = computed(() => props.tree ? visibleTreeRows(treeRows.value, collapsed) : props.files.map(file => ({
  kind: 'file' as const, file, label: file.path, depth: 0,
})))
</script>

<template>
  <nav class="sidebar-files" :aria-label="t('changedFiles')">
    <div class="file-rows">
      <template v-for="row in rows" :key="row.kind === 'directory' ? `dir:${row.path}` : `file:${row.file.path}`">
        <button v-if="row.kind === 'directory'" type="button" class="directory" :style="{ '--depth': row.depth }"
          :title="row.path" :aria-label="row.path" :aria-expanded="!collapsed.has(row.path)" @click="toggleDirectory(row.path)">
          <FileIcon directory /><span class="directory-prefix">{{ row.label.slice(0, -16) }}</span><span class="directory-suffix"><bdi dir="ltr">{{ row.label.slice(-16) }}{{ row.depth ? '/' : '' }}</bdi></span>
        </button>
        <SidebarFileRow v-else :file="row.file" :label="row.label" :style="{ '--depth': row.depth }"
          :active="activeFile === row.file.path" :reviewed="reviewed[row.file.path] === row.file.contextId"
          :occurrences="Object.hasOwn(selectionCounts, row.file.path) ? selectionCounts[row.file.path] : 0"
          :counts="counts.get(row.file.path)" :shown-closed="shownClosed.has(row.file.path)"
          @jump="emit('jump', row.file.path)" @toggle-closed="emit('toggleClosed', row.file)" />
      </template>
    </div>
  </nav>
</template>
