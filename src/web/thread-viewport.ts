import { onUnmounted, provide, type InjectionKey, type ObjectDirective, type Ref } from 'vue'

type Card = { dataset: { threadId?: string }; getBoundingClientRect(): { top: number; bottom: number } }

export function visibleThread(cards: Iterable<Card>, height: number, last: string, preferred: string): string {
  let nearest = last, distance = Infinity
  for (const card of cards) {
    const id = card.dataset.threadId
    const { top, bottom } = card.getBoundingClientRect()
    if (!id || bottom <= 0 || top >= height || top >= bottom) continue
    if (id === preferred) return id
    // Use the visible portion: a discussion taller than the viewport can occupy its entire center.
    const offset = Math.abs(Math.max(0, top) + Math.min(height, bottom) - height)
    if (offset < distance || (offset === distance && id === last)) { nearest = id; distance = offset }
  }
  return nearest
}

export const threadViewport: InjectionKey<{ card: ObjectDirective<HTMLElement>; prefer(id: string): void }> = Symbol('threadViewport')

export function trackThreadViewport(current: Ref<string>) {
  const visible = new Set<HTMLElement>()
  let preferred = '', scrollingTo = '', frame = 0
  function update() {
    frame = 0
    if (!scrollingTo) current.value = visibleThread(visible, window.innerHeight, current.value, preferred)
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update) }
  function endScroll() { scrollingTo = ''; schedule() }
  function prefer(id: string) { scrollingTo = ''; current.value = preferred = id }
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
  provide(threadViewport, { prefer, card: {
    mounted(el) { observer.observe(el) },
    beforeUnmount(el) { observer.unobserve(el); resize.unobserve(el); visible.delete(el); schedule() },
  } })
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  window.addEventListener('scrollend', endScroll)
  onUnmounted(() => {
    observer.disconnect(); resize.disconnect(); cancelAnimationFrame(frame)
    window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); window.removeEventListener('scrollend', endScroll)
  })
  return (target: HTMLElement) => {
    const id = target.dataset.threadId!
    prefer(id)
    if (!visible.has(target)) scrollingTo = id
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}
