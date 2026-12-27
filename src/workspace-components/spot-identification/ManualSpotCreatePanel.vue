<script setup lang="ts">
import WorkbenchRequiredMark from '@/workspace-components/shared/WorkbenchRequiredMark.vue'
import { computed, ref, watch } from 'vue'
import { addRecognitionSpot, createReclamationSpot, getRecognitionSpotTypes, recognitionSpotServiceError } from '@/api/recognition-spot'
import { ApiBusinessError } from '@/api/client'
import { defaultMonitorNodes } from '@/utils/monitor-node-defaults'
import { monitorNodeTime } from '@/utils/monitor-time'
import type { RecognitionAbnormalType, RecognitionSpotCreateResult, RecognitionSpotAddInput, ReclamationSpotCreateInput } from '@/api/recognition-spot'
import type { MapServiceItem } from '@/api/map-service'
import type { SceneDictionaryItem } from '@/api/scene'
import SpotDateTimePicker from './SpotDateTimePicker.vue'
import TaskLocationPreview from '@/components/TaskLocationPreview.vue'

const props = withDefaults(defineProps<{
  sceneCode?: string
  fixedScene?: boolean
  topicMode?: boolean
  scenes?: SceneDictionaryItem[]
  deptId?: string
  mapServices?: MapServiceItem[]
  initialMapServiceIds?: Array<string | number>
  drawingAvailable?: boolean
  drawing?: boolean
  drawingPeriod?: number
  coordinates?: Array<[number, number]>
  submitHandler?: (input: RecognitionSpotAddInput) => Promise<RecognitionSpotCreateResult>
  minMapServices?: number
  singleMapService?: boolean
  reclamationMonitor?: boolean
  disabled?: boolean
}>(), {
  minMapServices: 1, sceneCode: '', scenes: () => [], deptId: '', mapServices: () => [], initialMapServiceIds: () => [], drawingAvailable: false, drawing: false, coordinates: () => [],
})

const emit = defineEmits<{
  'start-drawing': []
  'cancel-drawing': []
  'finish-drawing': []
  'undo-point': []
  'clear-drawing': []
  'map-service-selection-change': [ids: Array<string | number>]
  'submission-lock-change': [locked: boolean]
  created: [result: RecognitionSpotCreateResult]
}>()

const abnormalTypes = ref<Array<{ value: RecognitionAbnormalType; label: string }>>([])
const abnormalTypesLoading = ref(false)
const abnormalTypesError = ref('')
let abnormalTypesRequestVersion = 0
const abnormalType = ref<RecognitionAbnormalType | ''>('')
const selectedSceneCode = ref('')
const title = ref('')
const description = ref('')
const foundTime = ref('')
const selectedMapServiceIds = ref<Array<string | number>>([])
const submitting = ref(false)
const submitError = ref('')
const submitSuccess = ref('')
const monitorNodes = ref(defaultMonitorNodes('LAND_RECLAMATION_SUPERVISE'))
const pendingReclamation = ref<ReclamationSpotCreateInput>()
watch([submitting, pendingReclamation], ([busy, pending]) => emit('submission-lock-change', busy || !!pending), { flush: 'sync' })
const invalidMonitorIntervals = computed(() => monitorNodes.value.map((node, index) => {
  if (!index) return false
  const current = monitorNodeTime(node.time), previous = monitorNodeTime(monitorNodes.value[index - 1]!.time)
  return Boolean(current && previous && new Date(current).getTime() - new Date(previous).getTime() <= 7 * 86400000)
}))
const monitorTimesValid = computed(() => {
  const times = monitorNodes.value.map(node => monitorNodeTime(node.time))
  return times.every(Boolean) && !invalidMonitorIntervals.value.some(Boolean)
})
const boundaryReady = computed(() => props.coordinates.length >= 3)
const draftLocation = computed(() => boundaryReady.value ? { type: 'FeatureCollection' as const, features: [{ type: 'Feature' as const, geometry: { type: 'Polygon', coordinates: [props.coordinates.concat([props.coordinates[0]!])] }, properties: {} }] } : undefined)
const canSubmit = computed(() => Boolean(selectedSceneCode.value && abnormalType.value && title.value.trim() && boundaryReady.value
  && (!props.topicMode || description.value.trim()) && (!props.reclamationMonitor || monitorTimesValid.value) && selectedMapServiceIds.value.length >= props.minMapServices && !props.drawing && !submitting.value && !props.disabled))
const panelTitle = computed(() => {
  if (!props.reclamationMonitor) return '新增异常图斑'
  return props.sceneCode === 'LAND_SUPPLY_POST_SUPERVISE' ? '新增供后监测任务' : '新增复垦监测任务'
})
const titleLabel = computed(() => props.reclamationMonitor ? '监测任务名称' : '图斑标题')
const drawButton = computed(() => {
  if (props.reclamationMonitor) return boundaryReady.value ? '重新绘制' : '绘制范围'
  return boundaryReady.value ? '重绘' : '绘制'
})
const drawStatus = computed(() => {
  if (props.reclamationMonitor) {
    if (props.drawing) return `正在绘制监测范围 · ${props.coordinates.length} 个点`
    return boundaryReady.value ? '监测范围已绘制' : '请绘制监测范围'
  }
  if (!props.drawing && boundaryReady.value) return `已绘制 ${props.coordinates.length} 个边界点`
  if (!props.drawing) return '尚未绘制图斑边界'
  if (props.drawingPeriod) return `正在第 ${props.drawingPeriod} 期影像绘制 · ${props.coordinates.length} 个点`
  return '请在左侧任一影像窗口绘制边界'
})

async function loadAbnormalTypes() {
  const requestVersion = ++abnormalTypesRequestVersion
  const sceneCode = selectedSceneCode.value
  abnormalTypes.value = []
  abnormalType.value = ''
  abnormalTypesError.value = ''
  if (!sceneCode) return
  abnormalTypesLoading.value = true
  try {
    const options = await getRecognitionSpotTypes(sceneCode)
    if (requestVersion !== abnormalTypesRequestVersion) return
    abnormalTypes.value = (options || []).map((item) => ({ value: item.code, label: item.name }))
    if (!abnormalTypes.value.length) abnormalTypesError.value = '当前场景暂无可用异常类型，请先在后台场景管理中配置。'
  } catch (error) {
    if (requestVersion === abnormalTypesRequestVersion) abnormalTypesError.value = error instanceof Error ? error.message : '异常类型读取失败。'
  } finally {
    if (requestVersion === abnormalTypesRequestVersion) abnormalTypesLoading.value = false
  }
}

function geometryGeojson() {
  const ring = props.coordinates.map((point) => [...point] as [number, number])
  ring.push([...ring[0]!] as [number, number])
  return JSON.stringify({ type: 'Polygon', coordinates: [ring] })
}

function validate() {
  if (!selectedSceneCode.value) return '请选择所属场景。'
  if (props.fixedScene && selectedSceneCode.value !== props.sceneCode) return '图斑所属场景与当前专题不一致。'
  if (abnormalTypesLoading.value) return '正在读取当前场景的异常类型。'
  if (abnormalTypesError.value) return abnormalTypesError.value
  if (!abnormalType.value) return '请选择异常类型。'
  if (!title.value.trim()) return `请填写${titleLabel.value}。`
  if (props.topicMode && !description.value.trim()) return '请填写疑似问题描述。'
  if (selectedMapServiceIds.value.length < props.minMapServices) return props.reclamationMonitor ? '请选择一期监测参考影像。' : `请至少选择 ${props.minMapServices} 个参考影像地图服务。`
  if (props.singleMapService && selectedMapServiceIds.value.length !== 1) return props.reclamationMonitor ? '请选择一期监测参考影像。' : '请选择一期参考影像。'
  if (props.reclamationMonitor && !monitorTimesValid.value) return '请填写四个有效监测时间，并确保按顺序排列且相邻时间间隔超过 7 天。'
  if (!boundaryReady.value) return `请先点击“${drawButton.value}”，并在影像窗口中点选至少 3 个边界点。`
  return ''
}

async function submitSpot() {
  if(submitting.value||props.disabled)return
  submitError.value = pendingReclamation.value ? '' : validate()
  submitSuccess.value = ''
  if (submitError.value) return
  submitting.value = true
  try {
    const input: RecognitionSpotAddInput = {
      deptId: props.deptId || undefined,
      mapServiceIds: [...new Set(selectedMapServiceIds.value.map(String))],
      sceneCode: selectedSceneCode.value,
      abnormalType: abnormalType.value as RecognitionAbnormalType,
      geometryGeojson: geometryGeojson(),
      title: title.value.trim(),
      description: description.value.trim() || undefined,
      foundTime: foundTime.value || undefined,
    }
    let result: RecognitionSpotCreateResult
    if (props.reclamationMonitor) {
      const key = globalThis.crypto?.randomUUID?.() || `reclamation-${Date.now()}-${Math.random().toString(36).slice(2)}`
      const request = pendingReclamation.value || { ...input, nodes: monitorNodes.value.map(node => ({ name: node.name, nodeTime: monitorNodeTime(node.time)! })), idempotencyKey: key }
      try { result = await createReclamationSpot(request); pendingReclamation.value = undefined }
      catch (error) { if (!(error instanceof ApiBusinessError)) pendingReclamation.value = request; throw error }
    } else result = await (props.submitHandler || addRecognitionSpot)(input)
    submitSuccess.value = result.spotNos?.length ? `新增成功：${result.spotNos.join('、')}` : `已成功新增 ${result.count || 1} 个异常图斑。`
    emit('created', result)
    title.value = ''
    abnormalType.value = ''
    selectedSceneCode.value = props.scenes.some((scene) => scene.code === props.sceneCode) ? props.sceneCode : ''
    description.value = ''
    foundTime.value = ''
  } catch (error) {
    submitError.value = recognitionSpotServiceError(error, props.reclamationMonitor ? '监测任务创建失败。' : '异常图斑新增失败。') + (pendingReclamation.value ? ' 创建结果尚未确认，请使用下方按钮重试同一请求，避免重复创建。' : '')
  } finally {
    submitting.value = false
  }
}

watch(() => props.sceneCode, () => {
  selectedSceneCode.value = props.scenes.some((scene) => scene.code === props.sceneCode) ? props.sceneCode : ''
  abnormalType.value = ''; title.value = ''; description.value = ''; foundTime.value = ''; submitError.value = ''; submitSuccess.value = ''
})
watch(selectedSceneCode, () => void loadAbnormalTypes())
watch(() => props.scenes, (items) => {
  if (items.some((scene) => scene.code === selectedSceneCode.value)) return
  selectedSceneCode.value = items.some((scene) => scene.code === props.sceneCode) ? props.sceneCode : ''
}, { immediate: true, deep: true })
watch([() => props.initialMapServiceIds, () => props.mapServices], () => {
  const availableIds = new Set(props.mapServices.map((service) => String(service.id)))
  selectedMapServiceIds.value = [...new Map(props.initialMapServiceIds
    .filter((id) => availableIds.has(String(id)))
    .map((id) => [String(id), id])).values()].slice(0, props.singleMapService ? 1 : undefined)
}, { immediate: true, deep: true })

function notifyMapServiceSelection() {
  emit('map-service-selection-change', [...selectedMapServiceIds.value])
}

function toggleMapServiceSelection(serviceId: string | number, checked: boolean) {
  if (props.singleMapService) {
    selectedMapServiceIds.value = checked ? [serviceId] : []
    notifyMapServiceSelection()
    return
  }
  if(props.drawing)return
  const normalizedId = String(serviceId)
  const next = selectedMapServiceIds.value.filter((id) => String(id) !== normalizedId)
  if (checked) next.push(serviceId)
  selectedMapServiceIds.value = next
  notifyMapServiceSelection()
}
</script>

<template>
  <template v-if="topicMode">
    <header><h2>{{ drawing ? '图斑详情' : '新建识别图斑' }}</h2><button type="button" :disabled="submitting" @click="emit('cancel-drawing')">取消新增</button></header>
    <p v-if="drawing">请在影像窗口绘制图斑，右键完成。</p>
    <form v-else class="land-recognition-form topic-spot-form" @submit.prevent="submitSpot">
      <label><span>图斑名称 <em>*</em></span><input v-model="title" maxlength="200" required :disabled="submitting" /></label>
      <label><span>违法类型 <em>*</em></span><ElSelect v-model="abnormalType" class="system-select" popper-class="system-select-options" placeholder="请选择违法类型" :disabled="submitting || abnormalTypesLoading" aria-label="违法类型"><ElOption v-for="item in abnormalTypes" :key="item.value" :value="item.value" :label="item.label" /></ElSelect><small v-if="abnormalTypesError" role="alert">{{ abnormalTypesError }}</small></label>
      <label>发现时间<SpotDateTimePicker v-if="!submitting" v-model="foundTime" /><input v-else :value="foundTime" disabled /></label>
      <label><span>疑似问题描述 <em>*</em></span><textarea v-model="description" rows="4" maxlength="1000" required :disabled="submitting" /></label>
      <p>{{ sceneCode === 'FOREST_LAW_ENFORCE' || sceneCode === 'ILLEGAL_LAND_EARLY_WARN' ? '保存后可直接生成核查任务，疑似问题由工作台核查确认。' : '保存后可在专题中查看和处理图斑。' }}</p>
      <OperationToast v-model="submitError" type="error" />
      <button class="primary" :disabled="!canSubmit">＋ {{ submitting ? '正在保存…' : '保存识别图斑' }}</button>
    </form>
    <TaskLocationPreview v-if="!drawing && draftLocation" :geo-json="draftLocation" title="图斑位置" :destination-name="title" header-navigation hide-zoom-controls />
  </template>
  <section v-else class="manual-spot-panel panel">
    <div class="manual-spot-heading">
      <span>{{ panelTitle }}</span>
      <button type="button" class="cancel-create" :disabled="submitting || !!pendingReclamation" @click="emit('cancel-drawing')">取消</button>
    </div>
    <div class="manual-spot-form" :inert="submitting||disabled||!!pendingReclamation">
      <div class="geometry-card field--wide" :class="{ ready: boundaryReady, drawing }">
        <div><b>{{ drawStatus }}</b><small v-if="drawing" class="drawing-tip">点选至少三个边界点，右键或点击“完成绘制”结束。</small></div>
        <button v-if="!drawing" type="button" :disabled="!drawingAvailable" @click="emit('start-drawing')">{{ drawButton }}</button>
        <button v-else class="cancel" type="button" :disabled="submitting" @click="emit('cancel-drawing')">取消</button>
      </div>
      <div v-if="drawing" class="drawing-actions field--wide">
        <button type="button" :disabled="!coordinates.length" @click="emit('undo-point')">撤销一点</button>
        <button type="button" :disabled="!coordinates.length" @click="emit('clear-drawing')">清空</button>
        <button class="finish" type="button" :disabled="!boundaryReady" @click="emit('finish-drawing')">完成绘制</button>
      </div>
      <label class="field field--wide"><span>所属场景 <WorkbenchRequiredMark /></span><ElSelect class="system-select" popper-class="system-select-options" :empty-values="[null, undefined]" v-model="selectedSceneCode" :disabled="fixedScene"><ElOption value="" disabled label="请选择所属场景" /><ElOption v-for="scene in scenes" :key="scene.id" :value="scene.code" :label="scene.name" /></ElSelect></label>
      <label class="field"><span>异常类型 <WorkbenchRequiredMark /></span><ElSelect class="system-select" popper-class="system-select-options" :empty-values="[null, undefined]" v-model="abnormalType" :disabled="!selectedSceneCode || abnormalTypesLoading"><ElOption value="" disabled :label="abnormalTypesLoading ? '正在读取异常类型…' : '请选择异常类型'" /><ElOption v-for="item in abnormalTypes" :key="item.value" :value="item.value" :label="item.label" /></ElSelect><small v-if="abnormalTypesError" class="field-error">{{ abnormalTypesError }}</small></label>
      <label class="field"><span>发现时间</span><SpotDateTimePicker v-model="foundTime" placeholder="选择时间" compact /></label>
      <label class="field field--wide"><span>{{ titleLabel }} <WorkbenchRequiredMark /></span><input v-model="title" maxlength="100" :placeholder="'请输入' + titleLabel" /></label>
      <div class="reference-services field--wide" role="group" aria-labelledby="reference-services-label">
        <span id="reference-services-label" class="reference-services__label">{{ reclamationMonitor ? '监测参考影像' : '参考影像地图服务' }} <WorkbenchRequiredMark /></span>
        <div class="reference-services__content">
        <div v-if="mapServices.length" class="reference-service-list">
          <label v-for="service in mapServices" :key="service.id"><input :type="singleMapService ? 'radio' : 'checkbox'" :name="singleMapService ? 'reclamation-imagery' : undefined" :disabled="drawing && !singleMapService" :checked="selectedMapServiceIds.some((id) => String(id) === String(service.id))" @change="toggleMapServiceSelection(service.id, ($event.target as HTMLInputElement).checked)" /><span :title="service.name">{{ service.name }}</span><small v-if="!singleMapService && selectedMapServiceIds.some((id) => String(id) === String(service.id))">第 {{ selectedMapServiceIds.findIndex((id) => String(id) === String(service.id)) + 1 }} 期</small></label>
        </div>
        <small v-else>{{ reclamationMonitor ? '暂无监测参考影像' : '暂无影像地图服务' }}</small>
        </div>
      </div>
      <div v-if="reclamationMonitor" class="monitor-node-fields field--wide">
        <span class="reference-services__label">监测时间节点 <WorkbenchRequiredMark /></span>
        <p>按顺序设置四期时间，相邻节点间隔须超过 7 天。</p>
        <label v-for="(node, index) in monitorNodes" :key="node.name"><span>{{ node.name }}</span><SpotDateTimePicker v-model="node.time" :aria-label="`${node.name}监测时间`" compact /><small v-if="invalidMonitorIntervals[index]" class="field-error" role="alert">“{{ node.name }}”须晚于“{{ monitorNodes[index - 1]?.name }}”超过 7 天。</small></label>
      </div>
      <label class="field field--wide"><span>图斑描述</span><textarea v-model="description" maxlength="500" placeholder="请输入图斑描述"></textarea></label>
      <OperationToast v-model="submitError" type="error" />
      <OperationToast v-model="submitSuccess" type="success" />
      <button class="submit-button field--wide" type="button" :disabled="!canSubmit" @click="submitSpot">{{ submitting ? '正在提交…' : reclamationMonitor ? '创建监测任务' : '新增异常图斑' }}</button>
    </div>
    <div v-if="pendingReclamation" class="retry-reclamation" role="alert"><p>监测任务创建结果尚未确认，请重试原请求。</p><button type="button" class="submit-button" :disabled="submitting" @click="submitSpot">{{ submitting ? '正在重试…' : '重试创建' }}</button></div>
  </section>
</template>

<style scoped lang="scss">
.manual-spot-panel{container-type:inline-size;min-height:0;display:flex;flex-direction:column;overflow:hidden;color:var(--ui-body);background:var(--ui-panel-background);border:1px solid var(--ui-border);border-radius:10px;color-scheme:dark}
.manual-spot-heading{flex:0 0 44px;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 12px;color:var(--ui-text);border-bottom:1px solid var(--ui-divider);font-size:15px;font-weight:700}
.cancel-create{padding:6px 10px;color:var(--ui-body);background:var(--ui-input);border:1px solid var(--ui-border);border-radius:5px;font-size:12px;cursor:pointer}.cancel-create:hover:not(:disabled){background:var(--ui-hover)}button:disabled{opacity:.5;cursor:not-allowed}
.manual-spot-form{min-height:0;flex:1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-content:start;gap:12px;padding:12px;overflow-x:hidden;overflow-y:auto;scrollbar-width:none}.manual-spot-form::-webkit-scrollbar{display:none}.field--wide{grid-column:1/-1}.field{min-width:0;display:flex;flex-direction:column;gap:6px}.field>span,.reference-services__label{color:var(--ui-body);font-size:13px;font-weight:600}.field>span{display:flex;align-items:center;gap:4px}.field input,.field textarea{width:100%;min-width:0;box-sizing:border-box;color:var(--ui-text);background:var(--ui-input);border:1px solid var(--ui-border);border-radius:5px;outline:none;font:inherit;font-size:13px}.field input{height:38px;padding:0 10px}.field textarea{height:72px;padding:10px;resize:vertical;line-height:1.5}.field input:focus,.field textarea:focus{border-color:var(--ui-accent);box-shadow:0 0 0 2px #22d3ee15}.field input::placeholder,.field textarea::placeholder{color:var(--ui-muted)}.field-error{color:#ffadb1;font-size:12px;line-height:1.4}.manual-spot-form :deep(.system-select){width:100%;min-width:0;flex:none}
.reference-services{display:flex;flex-direction:column;gap:6px;min-width:0}.reference-services__content{min-width:0;padding:10px;border:1px solid var(--ui-border);border-radius:5px;background:var(--ui-input)}.reference-services__content>small{color:var(--ui-muted);font-size:12px}.reference-service-list{max-height:150px;display:grid;grid-template-columns:minmax(0,1fr);gap:8px;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--ui-scroll-thumb) transparent}.reference-service-list label{min-width:0;display:flex;align-items:center;gap:8px;color:var(--ui-body);font-size:12px;line-height:1.4;cursor:pointer}.reference-service-list input{flex:none;width:15px;height:15px;margin:0;accent-color:var(--ui-accent)}.reference-service-list span{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.reference-service-list small{flex:none;padding:2px 5px;color:#73e9f5;background:var(--ui-selected);border-radius:3px;font-size:12px}
.monitor-node-fields{display:grid;gap:8px}.monitor-node-fields p{margin:0;color:var(--ui-muted);font-size:12px}.monitor-node-fields label{display:grid;gap:5px;color:var(--ui-body);font-size:12px}.retry-reclamation{padding:10px 12px;color:#ffb3b6;font-size:12px}.retry-reclamation p{margin:0 0 8px}.retry-reclamation button{width:100%}
.geometry-card{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:9px;padding:11px;background:var(--ui-input);border:1px dashed #4d879e;border-radius:6px}.geometry-card.ready{background:#20c99712;border-color:#36b995}.geometry-card.drawing{background:#22d3ee10;border-color:var(--ui-accent)}.geometry-card b,.geometry-card small{display:block}.geometry-card b{color:var(--ui-text);font-size:13px}.geometry-card small{margin-top:4px;color:var(--ui-muted);font-size:12px;line-height:1.5}.geometry-card .drawing-tip{color:#ffd47b}.geometry-card button,.drawing-actions button,.submit-button{border:1px solid var(--ui-border);border-radius:5px;cursor:pointer}.geometry-card button{min-width:58px;padding:8px 10px;color:#e9fbff;background:#168eb3;font-size:12px;font-weight:600}.geometry-card button.cancel{background:#315569}.drawing-actions{display:flex;gap:7px}.drawing-actions button{min-height:34px;padding:0 10px;color:var(--ui-body);background:var(--ui-input);font-size:12px}.drawing-actions button.finish{margin-left:auto;color:#e9fbff;background:#168eb3;border-color:#2bbbcf}.submit-message{grid-column:1/-1;margin:0;padding:9px 10px;border-radius:4px;font-size:12px;line-height:1.5;overflow-wrap:anywhere}.submit-message--error{color:#ffb3b6;background:#a5425026}.submit-message--success{color:#84e5c7;background:#16866226}.submit-button{height:40px;color:#e9fbff;background:linear-gradient(135deg,#168db2,#146d91);font-size:14px;font-weight:700}.submit-button:hover:not(:disabled){background:#188fac}@media(max-width:1180px){.manual-spot-form{grid-template-columns:1fr;padding:10px}.field--wide{grid-column:auto}.field textarea{height:60px}}
@container(max-width:330px){.manual-spot-form{grid-template-columns:minmax(0,1fr)}.field--wide{grid-column:1/-1}}
</style>
