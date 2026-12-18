<script setup lang="ts">
import { computed } from 'vue'
import FileIcon from './FileIcon.vue'
import { t } from './i18n'
import type { DiffFile } from './types'

const props = defineProps<{
  file: DiffFile
  label: string
  active: boolean
  reviewed: boolean
  occurrences: number
  counts?: { open: number; closed: number }
  shownClosed: boolean
}>()
const emit = defineEmits<{ jump: []; toggleClosed: [] }>()
const closedLabel = computed(() => t(props.shownClosed ? 'hideClosedThreads' : 'showClosedThreads', {
  count: props.counts!.closed, path: props.file.path,
}))
</script>

<template>
  <div class="file-row">
    <button type="button" class="file-link" :class="{ reviewed, 'active-file': active }" :title="file.path"
      :aria-current="active ? 'location' : undefined" @click="emit('jump')">
      <FileIcon :path="file.path" /><span class="file-name"><span v-if="label !== file.path" class="sr-only">{{ file.path.slice(0, -label.length) }}</span>{{ label }}</span>
    </button>
    <span v-if="occurrences || counts" class="file-counters">
      <span v-if="occurrences" class="selection-count" :title="t('selectionOccurrences', { count: occurrences })">{{ occurrences }}</span>
      <span v-if="counts && (counts.open || counts.closed)" class="comment-count" role="img"
        :aria-label="t('openThreads', { count: counts.open })" :title="t('openThreads', { count: counts.open })">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H7l-3 2v-2H2z" /></svg>{{ counts.open }}
      </span>
      <button v-if="counts?.closed" type="button" class="closed-thread-count" :aria-expanded="shownClosed"
        :aria-label="closedLabel" :title="closedLabel" @click="emit('toggleClosed')">({{ counts.closed }})</button>
    </span>
    <span v-if="file.status === 'context'" class="file-stats">{{ t('searchContext') }}</span>
    <span v-else class="file-stats"><span class="added">+{{ file.additions }}</span> <span class="removed">−{{ file.deletions }}</span></span>
  </div>
</template>
