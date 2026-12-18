<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Occurrence } from './selection-search'
import { t } from './i18n'

const props = withDefaults(defineProps<{
  matches: Occurrence[]
  suspended: boolean
  labels?: { previous: string; next: string; count: string }
}>(), {
  labels: () => ({ previous: 'Previous occurrence', next: 'Next occurrence', count: '{current} of {total}' }),
})

const selector = '.code-row:not(.hunk):not(.meta) > code, .split-cell > code'
const query = defineModel<string>({ required: true })
const emit = defineEmits<{ extend: []; reveal: [match: Occurrence] }>()
const current = ref(0)
watch(() => props.matches, matches => {
  current.value = Math.min(current.value, Math.max(0, matches.length - 1))
  schedule(true)
}, { flush: 'post' })
const canCollapse = ref(false)
const rectangles = ref<{ left: number; top: number; width: number; height: number; active: boolean }[]>([])
let rendered: Range[][] = []
let rangesDirty = false
let observer: MutationObserver | undefined
let selectedCode: HTMLElement | null = null
let frame = 0

function codeFor(node: Node | null): HTMLElement | null {
  const element = node instanceof Element ? node : node?.parentElement
  return element?.closest<HTMLElement>(selector) ?? null
}

// Walk the rendered rows, but compare their original indices: a closed fold
// removes rows from the DOM without making its two neighbours consecutive.
function selectedFoldRows(keys?: string[]): HTMLElement | null {
  const selection = document.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null
  const range = selection.getRangeAt(0)
  const start = codeFor(range.startContainer)
  const end = codeFor(range.endContainer)
  const rowSelector = '.code-row, .split-row'
  const first = start?.closest<HTMLElement>(rowSelector)
  const last = end?.closest<HTMLElement>(rowSelector)
  if (!first || !last || !end || first === last || first.parentElement !== last.parentElement) return null
  const region = first.closest('[data-manual-fold-region]')
  if (!region || last.closest('[data-manual-fold-region]') !== region) return null

  const text = document.createTreeWalker(end, NodeFilter.SHOW_TEXT)
  let firstText: Text | null
  do { firstText = text.nextNode() as Text | null } while (firstText && !firstText.length)
  const includeLast = firstText !== null && range.comparePoint(firstText, 1) === 0
  let count = 0
  let expected = Number(first.dataset.foldIndex)
  for (let row: Element | null = first; row; row = row.nextElementSibling) {
    if (row.matches('.split-header, .fold-summary')) return null
    if (!row.matches(rowSelector)) continue // Inline discussions and composers are not code rows.
    const key = row.getAttribute('data-fold-key')
    const index = row.getAttribute('data-fold-index')
    if (key === null || !index || !Number.isSafeInteger(expected) || Number(index) !== expected ||
        row.checkVisibility?.() === false || row.closest('[hidden]')) return null
    if (row !== last || includeLast) {
      count++
      keys?.push(key)
    }
    if (row === last) return count >= 2 ? first : null
    expected++
  }
  return null
}

function collapseSelection() {
  const keys: string[] = []
  const first = selectedFoldRows(keys)
  if (!first) { canCollapse.value = false; return }
  first.dispatchEvent(new CustomEvent('collapse-selection', { bubbles: true, detail: keys }))
  document.getSelection()?.removeAllRanges()
  selectedCode = null
  query.value = ''
}

function rangeAt(nodes: Text[], start: number, end: number): Range | null {
  let offset = 0
  let first: Text | undefined
  let last: Text | undefined
  let firstOffset = 0
  let lastOffset = 0
  for (const node of nodes) {
    const next = offset + node.length
    if (!first && start < next) { first = node; firstOffset = start - offset }
    if (first && end <= next) { last = node; lastOffset = end - offset; break }
    offset = next
  }
  if (!first || !last) return null
  const range = document.createRange()
  range.setStart(first, firstOffset)
  range.setEnd(last, lastOffset)
  return range
}

function codeGroups(): HTMLElement[][] {
  const groups: HTMLElement[][] = []
  for (const file of document.querySelectorAll<HTMLElement>('.file-card')) {
    let active: HTMLElement[][] = [[], []]
    let numbers: (number | null)[] = [null, null]
    function flush(side: number) {
      if (active[side].length) groups.push(active[side])
      active[side] = []
      numbers[side] = null
    }
    for (const row of file.querySelectorAll<HTMLElement>('.code-row, .split-row, .split-header')) {
      if (row.matches('.hunk, .meta, .gap, .split-header')) {
        flush(0); flush(1)
        continue
      }
      const cells = row.matches('.split-row')
        ? Array.from(row.querySelectorAll<HTMLElement>(':scope > .split-cell'))
        : [row]
      const unified = cells.length === 1
      const codes = cells.map(cell => cell.querySelector<HTMLElement>(':scope > code'))
      const buttons = unified ? row.querySelectorAll<HTMLElement>(':scope > .line-number') : null
      for (let side = 0; side < 2; side++) {
        const cell = unified ? row : cells[side]
        const code = unified ? codes[0] : codes[side]
        const button = unified ? buttons?.[buttons.length === 1 ? (side === 0 ? 0 : 1) : side] : cell?.querySelector<HTMLElement>(':scope > .line-number')
        const number = Number(button?.textContent?.trim())
        if (!code || !button || !number) continue
        if (numbers[side] !== null && number !== numbers[side]! + 1) flush(side)
        active[side].push(code)
        numbers[side] = number
      }
    }
    flush(0); flush(1)
  }
  return groups
}

function lineRanges(code: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  return rangeAt(nodes, start, end)
}

// Only mounted cells can supply DOM ranges. Their indices are the original
// diff row indices, so opening a fold never renumbers the search results.
function bindRanges() {
  if (!rangesDirty) return
  rangesDirty = false
  if (!props.matches.length) { rendered = []; return }
  const cells = new Map<string, HTMLElement>()
  for (const file of document.querySelectorAll<HTMLElement>('.file-card')) {
    const path = file.dataset.diffPath ?? props.matches[0].path
    for (const code of file.querySelectorAll<HTMLElement>(selector)) {
      const row = code.closest<HTMLElement>('[data-fold-index]')
      if (!row) continue
      const column = code.parentElement!.dataset.side ?? 'unified'
      cells.set(`${column}:${row.dataset.foldIndex}:${path}`, code)
    }
  }
  rendered = props.matches.map(match => {
    const ranges: Range[] = []
    for (const part of match.parts) {
      if (part.start === part.end) continue
      const code = cells.get(`${match.column}:${part.row}:${match.path}`)
      if (!code) continue
      const range = lineRanges(code, part.start, part.end)
      if (range) ranges.push(range)
    }
    return ranges
  })
}

function draw() {
  frame = 0
  bindRanges()
  const result: typeof rectangles.value = []
  rendered.forEach((ranges, index) => ranges.forEach(range => {
    const code = codeFor(range.startContainer)
    if (!code?.isConnected) return
    for (const rect of range.getClientRects()) {
      let left = Math.max(0, rect.left), top = Math.max(0, rect.top)
      let right = Math.min(window.innerWidth, rect.right), bottom = Math.min(window.innerHeight, rect.bottom)
      for (let parent: HTMLElement | null = code.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent)
        const clipX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX)
        const clipY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY)
        if (clipX || clipY) {
          const bounds = parent.getBoundingClientRect()
          if (clipX) { left = Math.max(left, bounds.left); right = Math.min(right, bounds.right) }
          if (clipY) { top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom) }
        }
      }
      const cell = code.closest<HTMLElement>('.split-cell')
      if (cell && !cell.closest('.wrap-lines')) {
        const bounds = cell.getBoundingClientRect()
        const gutter = (cell.children[0] as HTMLElement).offsetWidth + (cell.children[1] as HTMLElement).offsetWidth
        left = Math.max(left, bounds.left + gutter)
      }
      if (right > left && bottom > top) result.push({ left, top, width: right - left, height: bottom - top, active: index === current.value })
    }
  }))
  rectangles.value = result
}

function schedule(scan = false) {
  if (scan) {
    canCollapse.value = !!selectedFoldRows()
    rangesDirty = true
  }
  if (!frame) frame = requestAnimationFrame(draw)
}

async function selectionChanged() {
  if (props.suspended) return
  const selection = document.getSelection()
  if (!selection || selection.isCollapsed || !selection.rangeCount) {
    // Native dialogs restore focus to the opener and can queue selectionchange
    // after close, even though the user hasn't cleared the search.
    if (document.activeElement?.matches('[data-extended-search]')) return
    if (!selectedCode || selectedCode.isConnected) query.value = ''
    selectedCode = null
    schedule(true)
    return
  }
  const range = selection.getRangeAt(0)
  const start = codeFor(range.startContainer)
  const end = codeFor(range.endContainer)
  const group = start && end ? start === end ? [start] : codeGroups().find(lines => lines.includes(start) && lines.indexOf(end) >= lines.indexOf(start)) : undefined
  selectedCode = group ? start : null
  if (group && start && end) {
    const first = group.indexOf(start), last = group.indexOf(end)
    const prefix = document.createRange()
    prefix.selectNodeContents(start)
    prefix.setEnd(range.startContainer, range.startOffset)
    const suffix = document.createRange()
    suffix.selectNodeContents(end)
    suffix.setEnd(range.endContainer, range.endOffset)
    const lines = group.slice(first, last + 1).map(code => code.textContent ?? '')
    if (first === last) query.value = lines[0].slice(prefix.toString().length, suffix.toString().length)
    else {
      lines[0] = lines[0].slice(prefix.toString().length)
      lines[lines.length - 1] = lines[lines.length - 1].slice(0, suffix.toString().length)
      query.value = lines.join('\n')
    }
  } else query.value = ''
  await nextTick()
  canCollapse.value = !!selectedFoldRows()
  bindRanges()
  schedule()
  const selected = rendered.findIndex(parts => parts[0]?.compareBoundaryPoints(Range.START_TO_START, range) === 0)
  current.value = Math.max(0, selected)
}

async function navigate(direction: number) {
  const count = props.matches.length
  if (!count) return
  current.value = (current.value + direction + count) % count
  emit('reveal', props.matches[current.value])
  await nextTick()
  if (!rendered[current.value]?.[0]?.startContainer.isConnected) rangesDirty = true
  bindRanges()
  const range = rendered[current.value]?.[0]
  if (!range) return
  const code = codeFor(range.startContainer)
  if (!code) return
  code.scrollIntoView({ block: 'center', inline: 'nearest' })
  const rect = range.getBoundingClientRect()
  const cell = code.closest<HTMLElement>('.split-cell')
  const scrollbar = cell?.closest('.split-view')?.querySelector<HTMLElement>('.split-scrollbar')
  if (cell && scrollbar) {
    const bounds = cell.getBoundingClientRect()
    const gutter = (cell.children[0] as HTMLElement).offsetWidth + (cell.children[1] as HTMLElement).offsetWidth
    if (rect.left < bounds.left + gutter) scrollbar.scrollLeft -= bounds.left + gutter - rect.left
    else if (rect.right > bounds.right) scrollbar.scrollLeft += rect.right - bounds.right
  } else {
    for (let parent = code.parentElement; parent; parent = parent.parentElement) {
      if (parent.scrollWidth <= parent.clientWidth) continue
      const bounds = parent.getBoundingClientRect()
      if (rect.left < bounds.left) parent.scrollLeft -= bounds.left - rect.left
      else if (rect.right > bounds.right) parent.scrollLeft += rect.right - bounds.right
    }
  }
  schedule()
}

function onScroll() { schedule() }
function onResize() { schedule() }

onMounted(() => {
  document.addEventListener('selectionchange', selectionChanged)
  window.addEventListener('scroll', onScroll, true)
  window.addEventListener('resize', onResize)
  observer = new MutationObserver(records => {
    if (records.some(record => record.target instanceof Element
      ? record.target.closest('.file-card, .content')
      : record.target.parentElement?.closest('.file-card'))) schedule(true)
  })
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributeFilter: ['data-fold-index', 'data-fold-key', 'data-manual-fold-region', 'hidden'] })
  selectionChanged()
})

onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', selectionChanged)
  window.removeEventListener('scroll', onScroll, true)
  window.removeEventListener('resize', onResize)
  observer?.disconnect()
  if (frame) cancelAnimationFrame(frame)
})
</script>

<template>
  <div class="selection-search">
    <div v-for="(rect, index) in rectangles" :key="index" class="selection-mark" :class="{ active: rect.active }" :style="{ left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` }" aria-hidden="true"></div>
    <div v-if="matches.length || canCollapse" class="selection-controls" role="group" :aria-label="t('selectionLabel')" @mousedown.prevent>
      <small>{{ t('selectionLabel') }}</small>
      <template v-if="matches.length">
        <span aria-live="polite">{{ props.labels.count.replace('{current}', String(current + 1)).replace('{total}', String(matches.length)) }}</span>
        <button type="button" :aria-label="props.labels.previous" :title="props.labels.previous" @click="navigate(-1)">↑</button>
        <button type="button" :aria-label="props.labels.next" :title="props.labels.next" @click="navigate(1)">↓</button>
        <button type="button" data-extended-search aria-haspopup="dialog" @click="emit('extend')">{{ t('extendedSearch') }}</button>
      </template>
      <button v-if="canCollapse" type="button" @click="collapseSelection">{{ t('collapseSelection') }}</button>
    </div>
  </div>
</template>

<style scoped>
.selection-mark { position: fixed; z-index: 20; pointer-events: none; background: rgba(255, 203, 50, .35); border-radius: 2px; }
.selection-mark.active { background: rgba(255, 145, 0, .5); outline: 1px solid rgba(180, 95, 0, .8); }
.selection-controls { position: fixed; right: 1rem; bottom: 1rem; z-index: 21; display: flex; align-items: center; gap: .35rem; padding: .4rem .55rem; border: 1px solid #999; border-radius: .4rem; background: Canvas; color: CanvasText; box-shadow: 0 2px 8px #0003; }
.selection-controls button { min-width: 2rem; min-height: 2rem; cursor: pointer; }
:global(.selection-search:has(.selection-controls) + .comment-navigation) { bottom: 4.75rem; }
</style>
