<script setup lang="ts">
import { useFillPage } from '@/composables/useFillPage'
import { computed, onMounted, onBeforeUnmount, reactive, ref } from 'vue'
import { getOperationLogs, type OperationLog } from '@/api/operation-log'
import { formatBeijingDateTime } from '@/utils/date-time'
import FilterDateRange from '@/components/FilterDateRange.vue'
import { operationLogModuleLabel, operationLogOperationLabel } from '@/utils/operation-log-labels'

const filters = reactive({ module: '', operateType: '', operatorName: '', targetId: '', startTime: '', endTime: '' })
const records = ref<OperationLog[]>([])
const tableWrap = ref<HTMLDivElement>()
const page = ref(1)
const total = ref(0)
const pageSize = ref(20)
useFillPage(tableWrap, page, pageSize, () => total.value, load)
const pages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
const loading = ref(false)
const error = ref('')
const selected = ref<OperationLog>()
const observed = reactive({ module: new Map<string, string>(), operateType: new Map<string, string>(), operatorName: new Map<string, string>(), targetId: new Map<string, string>() })
const moduleLabel = (row: OperationLog) => operationLogModuleLabel(row)
const operationLabel = (row: OperationLog) => operationLogOperationLabel(row)
function rememberOptions(rows: OperationLog[]) {
  for (const row of rows) {
    if (row.module) observed.module.set(row.module, moduleLabel(row))
    if (row.operateType) observed.operateType.set(row.operateType, operationLabel(row))
    if (row.operatorName) observed.operatorName.set(row.operatorName, row.operatorName)
    if (row.targetId != null && String(row.targetId).trim()) observed.targetId.set(String(row.targetId), row.targetDesc ? `${row.targetDesc}（${row.targetId}）` : String(row.targetId))
  }
}
let requestVersion = 0
let optionsVersion = 0
const optionsLoading = ref(false)
const optionsError = ref('')
async function loadAllOptions() {
  const request = ++optionsVersion
  optionsLoading.value = true
  optionsError.value = ''
  try {
    // 接口暂未提供去重选项，独立分页读取全部日志，不改变主列表的查询条件。
    const size = 200
    let index = 1
    let fetched = 0
    while (request === optionsVersion) {
      const result = await getOperationLogs({ pageNum: index, pageSize: size })
      if (request !== optionsVersion) return
      const rows = result.records || []
      rememberOptions(rows)
      fetched += rows.length
      if (fetched >= Number(result.total) || rows.length === 0) {
        if (rows.length === 0 && fetched < Number(result.total)) throw new Error('日志选项未能完整读取')
        break
      }
      index++
    }
  } catch (reason) {
    if (request === optionsVersion) optionsError.value = reason instanceof Error ? reason.message : '筛选选项读取失败'
  } finally {
    if (request === optionsVersion) optionsLoading.value = false
  }
}

async function load() {
  const request = ++requestVersion
  loading.value = true
  error.value = ''
  try {
    if (filters.startTime && filters.endTime && filters.startTime > filters.endTime) throw new Error('开始时间不能晚于结束时间')
    const optional = Object.fromEntries(Object.entries(filters).filter(([, value]) => value.trim()).map(([key, value]) => [key, value.trim()]))
    const result = await getOperationLogs({ pageNum: page.value, pageSize: pageSize.value, ...optional })
    if (request !== requestVersion) return
    records.value = result.records || []
    const body = tableWrap.value?.querySelector('tbody')
    if (body) body.scrollTop = 0
    rememberOptions(records.value)
    total.value = Number(result.total) || 0
  } catch (reason) {
    if (request !== requestVersion) return
    error.value = reason instanceof Error ? reason.message : '操作日志加载失败'
  } finally {
    if (request === requestVersion) loading.value = false
  }
}
function search() { page.value = 1; void load() }
function reset() { Object.assign(filters, { module: '', operateType: '', operatorName: '', targetId: '', startTime: '', endTime: '' }); search() }
function changePage(next: number) { if (next >= 1 && next <= pages.value && next !== page.value) { page.value = next; void load() } }
function detailText(value?: string) {
  if (!value) return '暂无参数摘要'
  try { return JSON.stringify(JSON.parse(value), null, 2) } catch { return value }
}
onMounted(() => { void load(); void loadAllOptions() })
onBeforeUnmount(() => { requestVersion++; optionsVersion++ })
</script>

<template>
  <div class="logs-page">
      <form class="logs-filters" @submit.prevent="search">
        <el-select v-model="filters.module" class="system-select" popper-class="system-select-options" fit-input-width filterable allow-create clearable :value-on-clear="''" default-first-option placeholder="全部模块" aria-label="模块">
          <el-option v-for="[value, label] in observed.module" :key="value" :value="value" :label="label" />
        </el-select>
        <el-select v-model="filters.operateType" class="system-select" popper-class="system-select-options" fit-input-width filterable allow-create clearable :value-on-clear="''" default-first-option placeholder="全部操作类型" aria-label="操作类型">
          <el-option v-for="[value, label] in observed.operateType" :key="value" :value="value" :label="label" />
        </el-select>
        <el-select v-model="filters.operatorName" class="system-select" popper-class="system-select-options" fit-input-width filterable allow-create clearable :value-on-clear="''" default-first-option placeholder="全部操作人" aria-label="操作人">
          <el-option v-for="[value, label] in observed.operatorName" :key="value" :value="value" :label="label" />
        </el-select>
        <el-select v-model="filters.targetId" class="system-select" popper-class="system-select-options" fit-input-width filterable allow-create clearable :value-on-clear="''" default-first-option placeholder="全部目标 ID" aria-label="目标 ID">
          <el-option v-for="[value, label] in observed.targetId" :key="value" :value="value" :label="label" />
        </el-select>
        <FilterDateRange :model-value="[filters.startTime, filters.endTime]" @update:model-value="([start = '', end = '']) => { filters.startTime = start; filters.endTime = end }" with-time />
        <button type="submit">查询</button><button type="button" @click="reset">重置</button>
      </form>
      <Transition name="logs-options-toast">
        <div v-if="optionsLoading" class="logs-options-toast" role="status"><i aria-hidden="true"></i>正在读取全部日志的筛选选项…</div>
      </Transition>
      <p v-if="optionsError" class="logs-error" role="alert">筛选选项读取不完整：{{ optionsError }} <button type="button" @click="loadAllOptions">重试</button></p>
      <p v-if="error" class="logs-error" role="alert">{{ error }}</p>
      <div ref="tableWrap" :aria-busy="loading" class="logs-table-wrap logs-panel"><table data-record-table="logs"><thead><tr><th>操作时间</th><th>模块</th><th>操作类型</th><th>操作对象</th><th>操作人</th><th>IP</th><th>结果</th><th>详情</th></tr></thead>
        <tbody><tr v-for="row in records" :key="String(row.id)"><td>{{ row.createTime ? formatBeijingDateTime(row.createTime) : '—' }}</td><td :title="row.module">{{ moduleLabel(row) }}</td><td :title="row.operateType">{{ operationLabel(row) }}</td><td>{{ row.targetDesc || row.targetId || '—' }}</td><td>{{ row.operatorName || '—' }}</td><td>{{ row.operatorIp || '—' }}</td><td>{{ row.success === true || row.success === 1 ? '成功' : row.success === false || row.success === 0 ? '失败' : '—' }}</td><td><button class="logs-link" type="button" @click="selected = row">查看</button></td></tr></tbody>
      </table><div v-if="!records.length" class="logs-empty">{{ loading ? '正在加载…' : '暂无操作记录' }}</div></div>
      <div class="logs-pagination"><span class="page-record-count">共 <b>{{ total }}</b> 条记录　每页显示 <b>{{ pageSize }}</b> 条</span><button type="button" :disabled="loading || page <= 1" @click="changePage(page - 1)">上一页</button><span>{{ page }} / {{ pages }}</span><button type="button" :disabled="loading || page >= pages" @click="changePage(page + 1)">下一页</button></div>
    <div v-if="selected" class="logs-overlay" @click.self="selected = undefined"><div class="logs-dialog" role="dialog" aria-modal="true" aria-label="操作日志详情"><header><strong>操作日志详情</strong><button type="button" aria-label="关闭" @click="selected = undefined">×</button></header><div class="logs-detail"><p>操作对象：{{ selected.targetDesc || selected.targetId || '—' }}</p><p>目标类型：{{ selected.targetType || '—' }}</p><p v-if="selected.errorMsg">错误信息：{{ selected.errorMsg }}</p><p>请求参数摘要</p><pre>{{ detailText(selected.detailJson) }}</pre></div></div></div>
  </div>
</template>

<style scoped>
#app .logs-filters :deep(.el-select.system-select){flex:1 1 135px;width:auto;min-width:110px}
#app .logs-filters :deep(.el-select__selection){min-width:0;min-height:22px;align-items:center;gap:4px}
#app .logs-filters :deep(.el-select__selected-item){display:flex;min-width:0;align-items:center;line-height:22px}
#app .logs-filters :deep(.el-select__input){min-height:0;height:22px;line-height:22px;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;outline:none}
.logs-options-toast{position:fixed;z-index:950;left:50%;bottom:24px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:8px 16px;color:#c9e7f2;background:#0e2c40;border:1px solid #2a6d89;border-radius:999px;box-shadow:0 10px 26px #00101880;font-size:12px;line-height:1.4;white-space:nowrap;pointer-events:none}.logs-options-toast>i{width:12px;height:12px;flex:none;border:2px solid #45c6df;border-right-color:transparent;border-radius:50%;animation:logs-options-spin .8s linear infinite}.logs-options-toast-enter-active,.logs-options-toast-leave-active{transition:opacity .15s ease,transform .15s ease}.logs-options-toast-enter-from,.logs-options-toast-leave-to{opacity:0;transform:translate(-50%,8px)}@keyframes logs-options-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.logs-options-toast>i{animation:none}}
.logs-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  gap: var(--ui-panel-gap);
  color: var(--ui-body);
}
.logs-filters, .logs-table-wrap {
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
}
.logs-filters { flex: none; display: flex; flex-wrap: wrap; }
.logs-table-wrap { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.logs-table-wrap th { position: sticky; top: 0; z-index: 1; }
.logs-filters input{flex:1 1 135px;min-width:110px;padding:9px;color:var(--ui-text);background:var(--ui-input);border:1px solid var(--ui-border);border-radius:var(--ui-control-radius);color-scheme:dark}.logs-filters button,.logs-pagination button{padding:8px 14px;color:#bde9f6;background:#16445c;border:1px solid #286984;border-radius:3px;cursor:pointer}.logs-filters button[type=submit]{background:#249bc0;color:white}table{width:100%;border-collapse:collapse;font-size:12px;text-align:left}th,td{padding:12px;border-bottom:1px solid #1c4053;white-space:nowrap}th{color:#78a6b9;background:#0b2031}td{color:#bbd4e1}.logs-link{border:0;background:none;color:#46bfe4;cursor:pointer}.logs-empty{text-align:center;padding:36px;color:#7896a6}.logs-error{color:#ff8585;padding:0 12px}.logs-pagination{flex:none;display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:10px;font-size:12px}.logs-pagination button:disabled{opacity:.4;cursor:default}.logs-overlay{position:fixed;inset:0;background:#00101dbb;display:grid;place-items:center;z-index:1000}.logs-dialog{width:min(600px,90vw);max-height:80vh;overflow:auto;border:1px solid #286984;border-radius:5px;background:#10283b;box-shadow:0 12px 36px #0008}.logs-dialog header{display:flex;justify-content:space-between;padding:16px;border-bottom:1px solid #24516a;color:white}.logs-dialog header button{background:none;border:0;color:#bce0ec;font-size:22px;cursor:pointer}.logs-detail{padding:18px;font-size:13px}.logs-detail pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;background:#081e2d;border-radius:4px;color:#c6e4ed}
</style>
