<script setup lang="ts">
import { t } from './i18n'

defineProps<{ resolved: boolean; busy: boolean }>()
const emit = defineEmits<{ toggle: []; collapse: [] }>()
</script>

<template>
  <div class="thread-actions">
    <button type="button" class="text-button" :disabled="busy" @click="emit('toggle')">{{ t(resolved ? 'reopen' : 'resolve') }}</button>
    <button v-if="resolved" type="button" class="text-button" @click="emit('collapse')">{{ t('collapseDiscussion') }}</button>
  </div>
</template>
