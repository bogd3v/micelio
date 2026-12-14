import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h, nextTick } from 'vue'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useWindowScrollTop', () => {
  it('follows the scroll of the window while its component is mounted', async () => {
    const scrollY = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(120)
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        const top = useWindowScrollTop()
        return () => h('p', String(top.value))
      },
    }))
    expect(wrapper.text()).toBe('120')
    scrollY.mockReturnValue(640)
    window.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(wrapper.text()).toBe('640')
    wrapper.unmount()
    scrollY.mockClear()
    window.dispatchEvent(new Event('scroll'))
    expect(scrollY).not.toHaveBeenCalled()
  })
})
