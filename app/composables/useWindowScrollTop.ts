import type { Ref } from 'vue'

/**
 * Returns how far the window is scrolled from the top, in pixels: 0 on the server and until the component mounts.
 *
 * @remarks
 * It measures on mount and on every scroll of the window, with a passive listener that it removes before unmount. Call it in setup, because it registers lifecycle hooks. VueUse's `useWindowScroll` gives the same number and more script on every page (docs/performance.md, "History").
 */
export function useWindowScrollTop(): Ref<number> {
  const top = ref(0)

  function measure(): void {
    top.value = window.scrollY
  }

  onMounted(() => {
    window.addEventListener('scroll', measure, { passive: true })
    measure()
  })

  onBeforeUnmount(() => window.removeEventListener('scroll', measure))

  return top
}
