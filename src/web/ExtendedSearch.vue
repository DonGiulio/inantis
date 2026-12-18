<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import FileIcon from './FileIcon.vue'
import { t } from './i18n'

type Result = { path: string; count: number }
const props = defineProps<{
  query: string
  search: (query: string, signal: AbortSignal) => Promise<{ files: Result[] }>
  readFile: (path: string) => Promise<{ content: string }>
  add: (paths: string[]) => Promise<void>
}>()
const emit = defineEmits<{ close: [] }>()
const results = ref<HTMLDialogElement>()
const preview = ref<HTMLDialogElement>()
const controller = new AbortController()
const files = shallowRef<Result[]>()
const searchError = ref('')
const selected = reactive(new Set<string>())
const added = reactive(new Set<string>())
const remaining = computed(() => (files.value?.length ?? 0) - added.size)
const adding = ref(false)
const addError = ref('')

onMounted(async () => {
  results.value!.showModal()
  try {
    files.value = (await props.search(props.query, controller.signal)).files
  } catch (error) {
    if (!controller.signal.aborted) searchError.value = (error as Error).message
  }
})
onBeforeUnmount(() => controller.abort())

function toggleAll() {
  if (selected.size === remaining.value) selected.clear()
  else for (const { path } of files.value!) if (!added.has(path)) selected.add(path)
}

async function addFiles(paths: string[]) {
  adding.value = true
  addError.value = ''
  try {
    await props.add(paths)
    for (const path of paths) {
      added.add(path)
      selected.delete(path)
    }
  } catch (error) {
    addError.value = (error as Error).message
  } finally {
    adding.value = false
  }
}

const previewPath = ref('')
const readError = ref('')
const parts = shallowRef<string[]>()
const numbers = ref('')
const literal = computed(() => props.query.replaceAll('\r\n', '\n'))
let request = 0

async function openFile(path: string) {
  const current = ++request
  previewPath.value = path
  readError.value = ''
  addError.value = ''
  await nextTick()
  preview.value!.showModal()
  try {
    const { content } = await props.readFile(path)
    if (current !== request) return
    const text = content.replaceAll('\r\n', '\n')
    // Keep the text intact across line breaks, with a separate non-selectable gutter.
    let gutter = '1'
    let line = 1
    for (let i = text.indexOf('\n'); i !== -1 && i < text.length - 1; i = text.indexOf('\n', i + 1)) {
      gutter += `\n${++line}`
    }
    numbers.value = gutter
    parts.value = text.split(literal.value)
    await nextTick()
    preview.value?.querySelector('mark')?.scrollIntoView({ block: 'center', inline: 'center' })
  } catch (error) {
    if (current === request) readError.value = (error as Error).message
  }
}

function closePreview() {
  request++
  previewPath.value = ''
  parts.value = undefined
  numbers.value = ''
  addError.value = ''
}
</script>

<template>
  <dialog ref="results" aria-labelledby="extended-search-title" @close="emit('close')">
    <header>
      <h2 id="extended-search-title">{{ t('extendedSearch') }}</h2>
      <button type="button" autofocus @click="results?.close()">{{ t('closeSearch') }}</button>
    </header>
    <pre class="query" tabindex="0">{{ query }}</pre>
    <p v-if="searchError" role="alert">{{ searchError }}</p>
    <p v-else-if="!files" role="status">{{ t('searching') }}</p>
    <p v-else-if="!files.length" role="status">{{ t('noResults') }}</p>
    <template v-else>
      <div class="summary">
        <label><input type="checkbox" :disabled="adding || !remaining" :checked="!!remaining && selected.size === remaining"
          :indeterminate="selected.size > 0 && selected.size < remaining" @change="toggleAll">{{ t('selectAll') }}</label>
        <span role="status">{{ t('filesCount', { count: files.length }) }}</span>
      </div>
      <ul>
        <li v-for="{ path, count } in files" :key="path">
          <input type="checkbox" :aria-label="t('selectFile', { path })" :disabled="adding || added.has(path)"
            :checked="selected.has(path)" @change="selected.has(path) ? selected.delete(path) : selected.add(path)">
          <button type="button" class="path" aria-haspopup="dialog" @click="openFile(path)">
            <FileIcon :path="path" /><span>{{ path }}</span>
          </button>
          <span v-if="added.has(path)" class="success">{{ t('addedToReview') }}</span>
          <span class="selection-count">{{ t('occurrences', { count }) }}</span>
        </li>
      </ul>
      <footer>
        <span v-if="addError && !previewPath" role="alert">{{ addError }}</span>
        <button type="button" class="primary" :disabled="adding || !selected.size" @click="addFiles([...selected])">
          {{ adding ? t('addingToReview') : t('addSelected', { count: selected.size }) }}
        </button>
      </footer>
    </template>
  </dialog>

  <dialog ref="preview" class="preview" aria-labelledby="preview-title" @close="closePreview">
    <header>
      <h2 id="preview-title">{{ previewPath }}</h2>
      <button type="button" autofocus @click="preview?.close()">{{ t('closeFile') }}</button>
    </header>
    <p v-if="readError" role="alert">{{ readError }}</p>
    <p v-else-if="!parts" role="status">{{ t('loadingFile') }}</p>
    <template v-else>
      <pre class="source" tabindex="0"><span aria-hidden="true">{{ numbers }}</span><code><template v-for="(part, index) in parts" :key="index"><mark v-if="index">{{ literal }}</mark>{{ part }}</template></code></pre>
      <footer>
        <span v-if="parts.length === 1" role="alert">{{ t('searchChanged', { path: previewPath }) }}</span>
        <span v-else-if="addError" role="alert">{{ addError }}</span>
        <span v-else role="status">{{ t('occurrences', { count: parts.length - 1 }) }}</span>
        <button type="button" class="primary" :disabled="adding || added.has(previewPath) || parts.length === 1" @click="addFiles([previewPath])">
          {{ t(added.has(previewPath) ? 'addedToReview' : adding ? 'addingToReview' : 'addToDiff') }}
        </button>
      </footer>
    </template>
  </dialog>
</template>

<style scoped>
dialog{padding:0;width:min(760px,94vw);max-height:88dvh;border:1px solid #c9c9ce;border-radius:10px;color:inherit;box-shadow:0 12px 40px #0003;overscroll-behavior:contain}
dialog[open]{display:flex;flex-direction:column}
dialog::backdrop{background:#1c152d66}
.preview{width:min(1120px,96vw)}
header,footer,.summary,li,label,.path{display:flex;align-items:center;gap:10px}
header,footer,.summary{justify-content:space-between;padding:12px 18px;flex:none}
h2{font-size:16px;margin:0;overflow-wrap:anywhere;max-height:12dvh;overflow:auto}
p{margin:20px;text-align:center}
[role=alert]{color:#a12734;overflow-wrap:anywhere}
pre{margin:0;overflow:auto;overscroll-behavior:contain;font:13px/21px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
pre:focus-visible{outline:2px solid #7759c2;outline-offset:-2px}
.query{margin:0 18px;padding:8px 12px;max-height:15dvh;white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f3fa;border-radius:5px;color:#382568}
.summary,footer{font-size:13px;color:#555}
ul{margin:0;padding:0;overflow:auto;overscroll-behavior:contain;border-block:1px solid #dcdcde;scrollbar-gutter:stable}
li{padding:4px 18px;min-height:44px}
li+li{border-top:1px solid #eee}
li:hover{background:#f8f8fa}
li:has(:checked){background:#f5f3fa}
input{margin:0;width:16px;height:16px;flex:none;accent-color:#6845ad}
.path{flex:1;min-width:0;padding:6px 3px;border:0;text-align:left;background:transparent;overflow-wrap:anywhere;gap:6px}
.path:hover:not(:disabled){background:transparent;color:#6845ad;text-decoration:underline}
.success{color:#13795b;font-size:12px}
.selection-count{white-space:nowrap}
header button,footer button{flex:none;margin-left:auto}
.primary:hover:not(:disabled){background:#55368e}
.source{display:flex;border-block:1px solid #dcdcde;tab-size:4}
.source>span{position:sticky;left:0;align-self:flex-start;user-select:none;-webkit-user-select:none;text-align:right;padding:10px 12px;color:#666;background:#f5f5f7}
code{font:inherit;padding:10px 14px}
mark{background:#ffe58a;color:inherit;scroll-margin-left:8ch}
@media(max-width:540px){li{flex-wrap:wrap;gap:4px 8px}.path{flex-basis:calc(100% - 24px)}li>span:first-of-type{margin-left:27px}footer{flex-wrap:wrap}}
</style>
