<script lang="ts">
type Draft = { reply: string; editing: string | null; editedBody: string }
// ThreadView may be remounted in another row while the reviewer is typing.
const unsent = new Map<string, Draft>()
</script>

<script setup lang="ts">
import { inject, reactive, ref, toRefs, watch } from 'vue'
import { t, formatDate } from './i18n'
import { renderMarkdown } from './markdown'
import type { Thread } from './types'
import { threadViewport } from './thread-viewport'
import ThreadActions from './ThreadActions.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ thread: Thread; compact?: boolean; showResolved?: boolean; showLocation?: boolean }>()
const emit = defineEmits<{ changed: []; error: [message: string]; openFile: [path: string] }>()
const id = props.thread.id
const vThreadCard = inject(threadViewport)!
const draft = unsent.get(id) ?? reactive<Draft>({ reply: '', editing: null, editedBody: '' })
const { reply, editing, editedBody } = toRefs(draft)
watch([reply, editing], () => {
  if (reply.value || editing.value) unsent.set(id, draft)
  else unsent.delete(id)
}, { flush: 'sync' })
const busy = ref(false)
const expanded = ref(false)
watch([() => props.thread.resolved, () => props.showResolved], ([resolved, showResolved]) => {
  expanded.value = resolved && showResolved === true
}, { immediate: true })

async function request(path: string, method: string, body?: unknown) {
  busy.value = true
  try {
    const response = await fetch(path, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      throw new Error(data.error || t('httpError', { status: response.status }))
    }
    emit('changed')
    return true
  } catch (error) {
    emit('error', error instanceof Error ? error.message : String(error))
    return false
  } finally { busy.value = false }
}
const base = () => `/api/threads/${encodeURIComponent(props.thread.id)}`
function toggleResolved() {
  return request(`${base()}/resolve`, 'POST', { resolved: !props.thread.resolved })
}
async function sendReply(published = false) {
  if (!busy.value && reply.value.trim() && await request(`${base()}/replies`, 'POST', { body: reply.value, published })) reply.value = ''
}
async function saveEdit(id: string) {
  if (editedBody.value.trim() && await request(`${base()}/messages/${encodeURIComponent(id)}`, 'PATCH', { body: editedBody.value })) editing.value = null
}
</script>

<template>
  <button v-if="compact && thread.resolved" v-bind="$attrs" type="button" class="resolved-thread-icon"
    :aria-expanded="expanded" :aria-label="t(expanded ? 'collapseDiscussion' : 'expandResolvedDiscussion')" :title="t(expanded ? 'collapseDiscussion' : 'expandResolvedDiscussion')"
    @click="expanded = !expanded">✓</button>
  <button v-else-if="thread.resolved && !expanded" class="resolved-thread-summary" :aria-label="t('expandResolvedDiscussion')" aria-expanded="false" @click="expanded = true"><span class="resolved">✓ {{ t('resolved') }}</span><span v-if="thread.path" class="resolved-thread-location">{{ thread.path }}<template v-if="thread.line !== null">:{{ thread.startLine !== undefined ? `${thread.startLine}–` : '' }}{{ thread.line }}</template></span><span class="resolved-thread-preview">{{ thread.messages[0]?.body }}</span><span aria-hidden="true">▾</span></button>
  <section v-if="!thread.resolved || expanded" v-thread-card class="thread" :data-thread-id="thread.resolved ? undefined : thread.id" :aria-label="!thread.path ? t('generalDiscussion') : thread.startLine !== undefined ? `Discussion on lines ${thread.startLine}–${thread.line}` : t('discussionOnLine', { line: thread.line ?? '' })">
    <div v-if="!compact" class="thread-heading">
      <span v-if="thread.startLine !== undefined">Lines {{ thread.startLine }}–{{ thread.line }}</span>
      <strong>{{ t('discussion') }} <span v-if="thread.resolved" class="resolved">{{ t('resolved') }}</span></strong>
      <ThreadActions :resolved="thread.resolved" :busy="busy" @toggle="toggleResolved" @collapse="expanded = false" />
    </div>
    <p v-if="!compact && thread.path" class="discussion-location"><button type="button" class="text-button" @click="emit('openFile', thread.path)">{{ thread.path }}</button><span v-if="thread.line !== null"> · {{ t(thread.side === 'old' ? 'oldLineLocation' : 'newLineLocation', { path: '', line: thread.line }).replace(' · ', '') }}</span></p>
    <div v-if="thread.stale" class="stale-warning">
      {{ t(thread.originalText !== undefined ? 'originalCodeNotLocated' : 'staleWarning') }}
      <pre v-if="thread.originalText !== undefined" class="original-code"><code>{{ thread.originalText }}</code></pre>
    </div>
    <article v-for="(message, index) in thread.messages" :key="message.id" class="message" :class="{ 'message-draft': !message.published }">
      <div class="message-meta">
        <strong>{{ t(message.author === 'agent' ? 'agent' : 'reviewer') }}</strong>
        <span v-if="!message.published" class="badge">{{ t('draft') }}</span>
        <time :datetime="message.createdAt">{{ formatDate(message.createdAt) }}</time>
        <template v-if="compact && index === 0">
          <span v-if="thread.startLine !== undefined">L{{ thread.startLine }}–{{ thread.line }}</span>
          <span v-if="thread.resolved" class="resolved">{{ t('resolved') }}</span>
          <ThreadActions :resolved="thread.resolved" :busy="busy" @toggle="toggleResolved" @collapse="expanded = false" />
        </template>
      </div>
      <template v-if="!message.published && editing === message.id">
        <textarea v-model="editedBody" :aria-label="t('editComment')" rows="3"></textarea>
        <div class="actions"><button class="primary" :disabled="busy || !editedBody.trim()" @click="saveEdit(message.id)">{{ t('save') }}</button><button @click="editing = null">{{ t('cancel') }}</button></div>
      </template>
      <template v-else>
        <div class="message-body markdown-body" v-html="renderMarkdown(message.body)"></div>
        <div v-if="!message.published" class="actions"><button class="text-button" :disabled="busy" @click="request(`${base()}/messages/${encodeURIComponent(message.id)}/publish`, 'POST')">{{ t('sendNow') }}</button><button class="text-button" @click="editing = message.id; editedBody = message.body">{{ t('edit') }}</button><button class="text-button danger" :disabled="busy" @click="request(`${base()}/messages/${encodeURIComponent(message.id)}`, 'DELETE')">{{ t('delete') }}</button></div>
      </template>
    </article>
    <form class="reply" @submit.prevent="sendReply()">
      <textarea v-model="reply" :aria-label="t('replyToDiscussion')" :placeholder="t('writeReply')" rows="2"></textarea>
      <div class="actions"><button class="primary" :disabled="busy || !reply.trim()">{{ t('addToReview') }}</button><button type="button" :disabled="busy || !reply.trim()" @click="sendReply(true)">{{ t('sendNow') }}</button><button type="button" :disabled="busy" @click="reply = ''">{{ t('cancel') }}</button></div>
    </form>
  </section>
</template>
