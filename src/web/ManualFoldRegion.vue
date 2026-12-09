<script setup lang="ts">
import { shallowReactive, watch } from 'vue'

const props = defineProps<{ resetOn?: unknown }>()
const emit = defineEmits<{ change: [] }>()
// Row keys survive context expansion, unlike indices into the displayed diff.
const folds = shallowReactive(new Map<string, readonly string[]>())
function collapse(event: CustomEvent<string[]>) {
  const keys = event.detail
  for (const key of keys) folds.set(key, keys)
  emit('change')
}
function expand(first: string) {
  for (const key of folds.get(first)!) folds.delete(key)
  emit('change')
}
function count(key: string) {
  const keys = folds.get(key)
  return keys?.[0] === key ? keys.length : 0
}
watch(() => props.resetOn, () => { if (folds.size) { folds.clear(); emit('change') } })
</script>

<template>
  <div data-manual-fold-region @collapse-selection.stop="collapse">
    <slot :hidden="(key: string) => folds.has(key)" :count="count" :expand="expand" />
  </div>
</template>
