import { onUnmounted, provide, watch, type InjectionKey, type ObjectDirective, type Ref } from 'vue'
import type { DiffFile, Thread } from './types'

export interface ThreadGroups {
  general: Thread[]
  onFiles: Thread[]
}

export function groupThreads(threads: readonly Thread[]): ThreadGroups {
  const general: Thread[] = [], onFiles: Thread[] = []
  for (const thread of threads) {
    if (thread.path) onFiles.push(thread)
    else general.push(thread)
  }
  return { general: general.reverse(), onFiles }
}

export function threadsForNavigation(groups: ThreadGroups, files: readonly Pick<DiffFile, 'path' | 'oldPath'>[]) {
  const open = groups.onFiles.filter(thread => !thread.resolved)
  if (open.length > 1) {
    const order = new Map<string, number>()
    files.forEach((file, index) => { order.set(file.path, index); if (file.oldPath) order.set(file.oldPath, index) })
    open.sort((a, b) =>
      (order.get(a.path) ?? files.length) - (order.get(b.path) ?? files.length) ||
      a.path.localeCompare(b.path) || (a.line ?? 0) - (b.line ?? 0))
  }
  if (!groups.general.length) return open
  return groups.general.filter(thread => !thread.resolved).concat(open)
}

type Card = { dataset: { threadId?: string }; getBoundingClientRect(): { top: number; bottom: number } }

export function visibleThread(cards: Iterable<Card>, height: number, last: string, preferred: string, whenEmpty = last): string {
  let nearest = whenEmpty, distance = Infinity
  for (const card of cards) {
    const id = card.dataset.threadId
    if (!id) continue
    const { top, bottom } = card.getBoundingClientRect()
    if (bottom <= 0 || top >= height || top >= bottom) continue
    if (id === preferred) return id
    // Use the visible portion: a discussion taller than the viewport can occupy its entire center.
    const offset = Math.abs(Math.max(0, top) + Math.min(height, bottom) - height)
    if (offset < distance || (offset === distance && id === last)) { nearest = id; distance = offset }
  }
  return nearest
}

export function nextThreadIndex(threads: readonly { id: string }[], cards: Iterable<Card> & ArrayLike<Card>, height: number, current: string, preferred: string, direction: number): number {
  const reading = visibleThread(cards, height, current, preferred, '')
  if (!reading) {
    let nearest = '', distance = Infinity
    for (const card of cards) {
      const { top, bottom } = card.getBoundingClientRect()
      if (!card.dataset.threadId || top >= bottom) continue
      const gap = direction < 0 ? -bottom : top - height
      if (gap >= 0 && gap < distance) { nearest = card.dataset.threadId; distance = gap }
    }
    const target = nearest ? threads.findIndex(thread => thread.id === nearest) : -1
    if (target >= 0) return target
  }
  const index = threads.findIndex(thread => thread.id === (reading || current))
  return index < 0 ? (direction > 0 ? 0 : threads.length - 1) : (index + direction + threads.length) % threads.length
}

export const threadViewport: InjectionKey<ObjectDirective<HTMLElement>> = Symbol('threadViewport')

export function trackThreadViewport(current: Ref<string>, threads: Ref<readonly Thread[]>) {
  const visible = new Set<HTMLElement>()
  let preferred = '', scrollingTo = '', frame = 0
  function update() {
    frame = 0
    if (!scrollingTo) current.value = visibleThread(visible, window.innerHeight, current.value, preferred)
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update) }
  function endScroll() { scrollingTo = ''; schedule() }
  function prefer(id: string) { scrollingTo = ''; current.value = preferred = id }
  watch(threads, list => {
    if (current.value && !list.some(thread => thread.id === current.value)) prefer('')
    schedule()
  }, { flush: 'post' })
  const resize = new ResizeObserver(schedule)
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const el = entry.target as HTMLElement, id = el.dataset.threadId
      if (el.isConnected && entry.isIntersecting) {
        visible.add(el)
        resize.observe(el)
        if (scrollingTo === id) scrollingTo = ''
      } else {
        resize.unobserve(el)
        if (visible.delete(el) && preferred === id && !scrollingTo) preferred = ''
      }
    }
    schedule()
  })
  provide(threadViewport, {
    mounted(el) { observer.observe(el) },
    beforeUnmount(el) { observer.unobserve(el); resize.unobserve(el); visible.delete(el); schedule() },
  })
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  window.addEventListener('scrollend', endScroll)
  onUnmounted(() => {
    observer.disconnect(); resize.disconnect(); cancelAnimationFrame(frame)
    window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); window.removeEventListener('scrollend', endScroll)
  })
  function scrollTo(target: HTMLElement) {
    const id = target.dataset.threadId!
    prefer(id)
    if (!visible.has(target)) scrollingTo = id
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  return {
    prefer, scrollTo,
    nextIndex(threads: readonly { id: string }[], direction: number) {
      // During a smooth jump, advance from the target, not a card passed on the way.
      const cards = scrollingTo ? [] : document.querySelectorAll<HTMLElement>('[data-thread-id]')
      return nextThreadIndex(threads, cards, window.innerHeight, current.value, preferred, direction)
    },
  }
}
