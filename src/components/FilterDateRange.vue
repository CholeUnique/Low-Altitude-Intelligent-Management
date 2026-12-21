<script setup lang="ts">
import { computed, ref } from 'vue'
import { Calendar, ArrowLeft, ArrowRight, DArrowLeft, DArrowRight } from '@element-plus/icons-vue'

const props = defineProps<{ withTime?: boolean; modelValue: string[] }>()
const panelWidth = 326
const label = '时间范围'
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()
const popover = ref<{ hide: () => void }>()
const trigger = ref<HTMLButtonElement>()
const open = ref(false)
const month = ref(new Date())
const first = ref('')
const last = ref('')
const hover = ref('')
const pad = (n: number) => String(n).padStart(2, '0')
const dateKey = (date: Date) => [String(date.getFullYear()).padStart(4, '0'), pad(date.getMonth()+1), pad(date.getDate())].join('-')
// 筛选面板只展示日期；内部时间固定为开始日 00:00:00、结束日 23:59:59，无需用户再选起止时间点。
const display = computed(() => props.modelValue[0] && props.modelValue[1]
  ? props.modelValue.map(value => value.slice(0, 10)).join(' 至 ') : '')
const days = computed(() => {
  const year = month.value.getFullYear()
  const index = month.value.getMonth()
  const offset = (new Date(year, index, 1).getDay() + 6) % 7
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(year, index, i + 1 - offset)
    return { key: dateKey(d), day: d.getDate(), outside: d.getMonth() !== index }
  })
})
/** 只选了开始日期、还没选结束日期时不能确认（清空后两者都为空，可以确认清空条件）。 */
const incomplete = computed(() => Boolean(first.value) !== Boolean(last.value))

function begin() {
  open.value = true
  const [start = '', end = ''] = props.modelValue
  first.value = start.slice(0, 10)
  last.value = end.slice(0, 10)
  hover.value = ''
  month.value = first.value ? new Date(first.value + 'T00:00:00') : new Date()
}
function move(delta: number) {
  month.value = new Date(month.value.getFullYear(), month.value.getMonth() + delta, 1)
  hover.value = ''
}
function between(key: string) {
  const end = last.value || hover.value
  return first.value && end && ((first.value < key && key < end) || (end < key && key < first.value))
}
function pick(key: string) {
  if (!first.value || last.value) {
    first.value = key
    last.value = ''
    hover.value = ''
    return
  }
  if (key < first.value) {
    last.value = first.value
    first.value = key
  } else last.value = key
  // 选完起止日期后不自动确认：必须点“确认”才提交并收起面板。
}
function close() {
  popover.value?.hide()
  trigger.value?.focus({ preventScroll: true })
}
function confirmRange() {
  if (incomplete.value) return
  emit('update:modelValue', first.value && last.value
    ? (props.withTime ? [first.value + 'T00:00:00', last.value + 'T23:59:59'] : [first.value, last.value])
    : [])
  close()
}
/** 只清空面板内的草稿选区，不关闭面板、不立即提交，便于继续选择新的时间范围。 */
function clear() {
  first.value = ''
  last.value = ''
  hover.value = ''
}
</script>

<template>
  <ElPopover ref="popover" trigger="click" placement="bottom-start" :width="panelWidth" :show-arrow="false"
    popper-class="filter-date-popper" @before-enter="begin" @before-leave="open = false">
    <template #reference>
      <button ref="trigger" class="filter-date-range" type="button" :aria-expanded="open"
        :style="{ width: panelWidth + 'px' }" :aria-label="display ? label + ' ' + display : label"
        :title="display || label" @keydown.esc="close">
        <Calendar /><span>{{ display || label }}</span>
      </button>
    </template>
    <section class="range-calendar" :aria-label="label" @keydown.esc.stop="close">
      <header>
        <button type="button" aria-label="上一年" @click="move(-12)"><DArrowLeft /></button>
        <button type="button" aria-label="上个月" @click="move(-1)"><ArrowLeft /></button>
        <strong aria-live="polite">{{ month.getFullYear() }} 年 {{ month.getMonth() + 1 }} 月</strong>
        <button type="button" aria-label="下个月" @click="move(1)"><ArrowRight /></button>
        <button type="button" aria-label="下一年" @click="move(12)"><DArrowRight /></button>
      </header>
      <div class="days" @mouseleave="hover = ''">
        <span v-for="weekday in '一二三四五六日'" :key="weekday">{{ weekday }}</span>
        <button v-for="day in days" :key="day.key" type="button" :aria-label="day.key"
          :aria-pressed="day.key === first || day.key === last"
          :class="{ outside: day.outside, between: between(day.key) }"
          @mouseenter="hover = day.key" @click="pick(day.key)">{{ day.day }}</button>
      </div>
      <p aria-live="polite">{{ first ? first + ' 至 ' + (last || '请选择结束日期') : '请选择开始日期' }}</p>
      <footer>
        <button type="button" @click="clear">清空</button>
        <button type="button" @click="close">取消</button>
        <button type="button" class="apply" :disabled="incomplete" @click="confirmRange">确认</button>
      </footer>
    </section>
  </ElPopover>
</template>

<style scoped>
.range-calendar { color:var(--ui-body); font-size:13px; }
header, footer { display:flex; align-items:center; justify-content:space-between; gap:6px; }
button { border:0; border-radius:5px; background:transparent; color:inherit; cursor:pointer; font:inherit; }
button:hover, button:focus-visible { background:var(--ui-hover); color:var(--ui-link); }
header button { padding:6px; display:flex; }
svg { width:15px; height:15px; flex:none; }
.days { display:grid; grid-template-columns:repeat(7,1fr); row-gap:2px; text-align:center; }
.days span { color:var(--ui-muted); line-height:32px; }
.days button { height:32px; }
.outside { color:var(--ui-muted); opacity:.6; }
.between { background:var(--ui-selected); border-radius:0; opacity:1; }
button[aria-pressed=true], .apply { color:white; background:var(--ui-action); opacity:1; }
p { text-align:center; margin:8px 0; color:var(--ui-text); }
footer { margin-top:10px; padding-top:8px; border-top:1px solid var(--ui-divider); }
footer button { padding:5px 10px; }
footer button:first-child { margin-right:auto; color:var(--ui-link); }
button:disabled { opacity:.45; cursor:default; }
</style>
