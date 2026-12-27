import { computed, ref, watch, type Ref } from 'vue'
import { useFillPage } from './useFillPage'

export function usePanelList<T>(panel: Ref<HTMLElement | undefined>, items: Readonly<Ref<T[]>>, selector: string) {
  const page = ref(1)
  const size = ref(10)
  const total = computed(() => items.value.length)
  const offset = computed(() => (page.value - 1) * size.value)
  const rows = computed(() => items.value.slice(offset.value, offset.value + size.value))
  useFillPage(panel, page, size, () => total.value, undefined, selector)
  watch([total, size], () => {
    page.value = Math.min(page.value, Math.max(1, Math.ceil(total.value / size.value)))
  })
  function reset() {
    page.value = 1
    if (panel.value) panel.value.scrollTop = 0
  }
  function reveal(index: number) {
    if (index >= 0 && index < total.value) page.value = Math.floor(index / size.value) + 1
  }
  return { page, size, offset, rows, reset, reveal }
}
