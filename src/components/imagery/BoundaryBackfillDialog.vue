<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { backfillMapServiceBoundaries, type BoundaryBackfillResult, type MapServiceItem } from '@/api/map-service'
import { matchesBoundary, readServiceBoundary } from '@/utils/service-boundary'

const props = defineProps<{ services: MapServiceItem[]; reload: () => Promise<void> }>()
const emit = defineEmits<{ close: [] }>()
const candidates = props.services.filter(s => !s.boundaryGeojson?.trim() && (!s.dataType || s.dataType === 'IMAGERY'))
const selected = ref<string[]>([])
const busy = ref(false)
const error = ref('')
const result = shallowRef<BoundaryBackfillResult>()
const details = computed(() => {
  const byId = new Map(props.services.map(s => [String(s.id), s]))
  return result.value?.items.map(item => {
    const source = item.source === 'UAV_ASSET' ? '建模成果精确边界'
      : item.source === 'ARCGIS_FULL_EXTENT' ? 'ArcGIS 外接矩形，建议复核' : '边界已写入'
    if (!item.updated) return { ...item, note: item.message || '未写入' }
    const expected = readServiceBoundary(item.boundaryGeojson).geometry
    const service = byId.get(String(item.id))
    const checked = service && expected && matchesBoundary(expected, service)
    return { ...item, note: source + (checked ? ' · 列表已核对' : ' · 列表未能确认，请查看详情') }
  })
})
async function apply() {
  if (busy.value || !selected.value.length || result.value) return
  busy.value = true
  try {
    result.value = await backfillMapServiceBoundaries(selected.value)
    await props.reload()
  } catch (e) {
    error.value = (e instanceof Error ? e.message : '补齐结果未确认') + '。请刷新列表核对后再操作。'
  } finally { busy.value = false }
}
</script>
<template>
  <div class="mask" @mousedown.self="!busy && emit('close')">
    <section class="service-modal batch" role="dialog" aria-modal="true" aria-label="补齐覆盖边界">
      <header><h2>补齐覆盖边界</h2><button type="button" aria-label="关闭" :disabled="busy" @click="emit('close')">×</button></header>
      <div class="content">
        <template v-if="result">
          <p role="status">共 {{ result.total }} 项　补齐 {{ result.updated }}　跳过 {{ result.skipped }}　失败 {{ result.failed }}</p>
          <div class="items"><div v-for="item in details" :key="item.id" class="row">
            <strong>{{ item.name || item.id }}</strong><small>{{ item.note }}</small>
          </div></div>
        </template>
        <template v-else>
          <p>仅列出当前查询结果中缺少边界的影像和未分类服务。优先提取建模成果边界，ArcGIS 服务可使用外接矩形。补齐时可能一并补录服务时间，已有边界会保留。</p>
          <label v-if="candidates.length" class="all"><input type="checkbox" :disabled="busy"
            :checked="selected.length === Math.min(100,candidates.length)"
            :indeterminate="selected.length > 0 && selected.length < Math.min(100,candidates.length)"
            @change="selected = ($event.target as HTMLInputElement).checked ? candidates.slice(0,100).map(s => String(s.id)) : []">
            {{ candidates.length > 100 ? '选择前 100 项' : '全选' }} · 已选 {{ selected.length }} / {{ candidates.length }}
          </label>
          <div class="items">
            <label v-for="s in candidates" :key="s.id" class="row">
              <input v-model="selected" type="checkbox" :value="String(s.id)" :disabled="busy || (selected.length >= 100 && !selected.includes(String(s.id)))">
              <strong>{{ s.name }}</strong><small>{{ s.type }} · ID {{ s.id }}</small>
            </label>
            <p v-if="!candidates.length">当前结果中没有待补齐的服务。</p>
          </div>
        </template>
        <p v-if="error" class="warning" role="alert">{{ error }}</p>
      </div>
      <footer>
        <button class="service-button" type="button" :disabled="busy" @click="emit('close')">{{ result || error ? '关闭' : '取消' }}</button>
        <button v-if="!result && !error" class="service-button service-button--primary" type="button" :disabled="busy || !selected.length" @click="apply">
          {{ busy ? '正在补齐…' : '确认补齐（' + selected.length + '）' }}
        </button>
      </footer>
    </section>
  </div>
</template>
<style scoped>
.mask{position:fixed;inset:0;z-index:110;display:grid;place-items:center;background:#00111cb3;backdrop-filter:blur(4px)}
.batch{width:min(680px,94vw);overflow:auto;background:#0b2638;color:#dbf1fb;border:1px solid #295f77;border-radius:16px;font-size:14px}
header,footer,.row,.all{display:flex;align-items:center;gap:10px}
header,footer{padding:16px 20px;border-bottom:1px solid var(--ui-divider);justify-content:space-between}
footer{justify-content:flex-end;border-top:1px solid var(--ui-divider);border-bottom:0}
h2,p{margin:0}
.content{padding:16px 20px;display:grid;gap:14px;line-height:1.65}
p,small{color:var(--ui-muted)}
.items{max-height:42vh;overflow:auto}
.row{padding:10px 6px;border-top:1px solid var(--ui-divider);flex-wrap:wrap}
.row strong{overflow-wrap:anywhere;font-weight:500}
small{margin-left:auto;font-size:12px}
button,label{cursor:pointer}
button{background:transparent;color:inherit;border:0}
header button{font-size:22px}
footer button{border-radius:8px;border:1px solid #356681;padding:8px 15px}
.service-button--primary{color:white;background:#2276ce}
button:disabled{opacity:.5;cursor:default}
input{accent-color:#1aabe1}
.warning{color:#ffc486}
</style>
