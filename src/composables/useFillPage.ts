import { watch, type Ref } from 'vue'

// 按实际记录位置计算，表头、内边距和横向滚动条不占用数据行配额。
export function useFillPage(
  panel: Ref<HTMLElement | undefined | null>,
  page: Ref<number>,
  size: Ref<number>,
  total: () => number,
  reload?: () => void,
  selector = 'tbody > tr:not(:has(td[colspan]))',
) {
  let dimensions = ''
  function scrollArea(element: HTMLElement) {
    return element.querySelector<HTMLElement>(':scope > table[data-record-table] > tbody') ?? element
  }
  watch(page, () => { if (panel.value) scrollArea(panel.value).scrollTop = 0 }, { flush: 'post' })
  watch(panel, (element, _, cleanup) => {
    if (!element) return
    let frame = 0
    function measure() {
      if (!element || !element.clientHeight || !total() || element.getAttribute('aria-busy') === 'true') return
      const area = scrollArea(element)
      // 纵向滚动条出现会压缩 clientWidth，但列表外宽并未改变。
      // 只按外宽和实际可用高度重新分页，避免加载提示和滚动条触发循环请求。
      const layout = [area.offsetWidth, area.clientHeight, element.className].join('/')
      // 请求期间列表可能被卸载重建，翻页时不能因记录换行或末页不足重新分配页码。
      if (dimensions === layout) return
      const rows = element.querySelectorAll<HTMLElement>(selector)
      if (!rows.length) return
      const first = rows[0]!.getBoundingClientRect()
      const available = area.clientHeight - (first.top - area.getBoundingClientRect().top - area.clientTop + area.scrollTop)
      if (available <= 0 || !first.height) return
      const style = getComputedStyle(element)
      const columns = style.display === 'grid' ? style.gridTemplateColumns.split(' ').length : 1
      const rowGap = parseFloat(style.rowGap) || parseFloat(getComputedStyle(rows[0]!).marginBottom) || 0
      dimensions = layout
      const height = Math.min(...Array.from(rows, row => row.getBoundingClientRect().height).filter(h => h > 0))
      const next = Math.max(1, Math.ceil((available + rowGap - 0.5) / (height + rowGap))) * columns
      if (size.value === next) return
      const start = (page.value - 1) * size.value
      size.value = next
      page.value = Math.floor(start / size.value) + 1
      if (start || total() > Math.min(rows.length, next)) reload?.()
    }
    function schedule() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const resize = new ResizeObserver(schedule)
    resize.observe(element)
    const changes = new MutationObserver(schedule)
    changes.observe(element, { childList: true, subtree: true })
    const mode = new MutationObserver(schedule)
    mode.observe(element, { attributeFilter: ['class', 'aria-busy'] })
    cleanup(() => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      changes.disconnect()
      mode.disconnect()
    })
  }, { flush: 'post' })
}
