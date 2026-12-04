<script setup lang="ts">
import WorkbenchRequiredMark from '@/workspace-components/shared/WorkbenchRequiredMark.vue'
import { computed, ref, watch } from 'vue'
import { addRecognitionSpot, getRecognitionSpotTypes, recognitionSpotServiceError } from '@/api/recognition-spot'
import type { RecognitionAbnormalType, RecognitionSpotCreateResult } from '@/api/recognition-spot'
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
}>(), {
  sceneCode: '', scenes: () => [], deptId: '', mapServices: () => [], initialMapServiceIds: () => [], drawingAvailable: false, drawing: false, coordinates: () => [],
})

const emit = defineEmits<{
  'start-drawing': []
  'cancel-drawing': []
  'finish-drawing': []
  'undo-point': []
  'clear-drawing': []
  'map-service-selection-change': [ids: Array<string | number>]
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
const boundaryReady = computed(() => props.coordinates.length >= 3)
const canSubmit = computed(() => Boolean(selectedSceneCode.value && abnormalType.value && title.value.trim() && boundaryReady.value
  && (!props.topicMode || description.value.trim()) && selectedMapServiceIds.value.length && !props.drawing && !submitting.value))
const draftLocation = computed(() => boundaryReady.value ? { type: 'FeatureCollection' as const, features: [{ type: 'Feature' as const, geometry: { type: 'Polygon', coordinates: [props.coordinates.concat([props.coordinates[0]!])] }, properties: {} }] } : undefined)
const drawStatus = computed(() => {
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
  if (!title.value.trim()) return '请填写图斑标题。'
  if (props.topicMode && !description.value.trim()) return '请填写疑似问题描述。'
  if (!selectedMapServiceIds.value.length) return '请至少选择一个参考影像地图服务。'
  if (!boundaryReady.value) return '请先点击“绘制”，并在影像窗口中点选至少 3 个边界点。'
  return ''
}

async function submitSpot() {
  submitError.value = validate()
  submitSuccess.value = ''
  if (submitError.value) return
  submitting.value = true
  try {
    const result = await addRecognitionSpot({
      deptId: props.deptId || undefined,
      mapServiceIds: [...new Set(selectedMapServiceIds.value.map(String))],
      sceneCode: selectedSceneCode.value,
      abnormalType: abnormalType.value as RecognitionAbnormalType,
      geometryGeojson: geometryGeojson(),
      title: title.value.trim(),
      description: description.value.trim() || undefined,
      foundTime: foundTime.value || undefined,
    })
    submitSuccess.value = result.spotNos?.length ? `新增成功：${result.spotNos.join('、')}` : `已成功新增 ${result.count || 1} 个异常图斑。`
    emit('created', result)
    title.value = ''
    abnormalType.value = ''
    selectedSceneCode.value = props.scenes.some((scene) => scene.code === props.sceneCode) ? props.sceneCode : ''
    description.value = ''
    foundTime.value = ''
  } catch (error) {
    submitError.value = recognitionSpotServiceError(error, '异常图斑新增失败。')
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
    .map((id) => [String(id), id])).values()]
}, { immediate: true, deep: true })

function notifyMapServiceSelection() {
  emit('map-service-selection-change', [...selectedMapServiceIds.value])
}

function toggleMapServiceSelection(serviceId: string | number, checked: boolean) {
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
      <p>{{ sceneCode === 'FOREST_LAW_ENFORCE' ? '保存后可直接生成核查任务，疑似问题由工作台核查确认。' : '保存后可在专题中查看和处理图斑。' }}</p>
      <p v-if="submitError" class="land-error" role="alert">{{ submitError }}</p>
      <button class="primary" :disabled="!canSubmit">＋ {{ submitting ? '正在保存…' : '保存识别图斑' }}</button>
    </form>
    <TaskLocationPreview v-if="!drawing && draftLocation" :geo-json="draftLocation" title="图斑位置" :destination-name="title" header-navigation hide-zoom-controls />
  </template>
  <section v-else class="manual-spot-panel panel">
    <div class="manual-spot-heading">
      <span>新增异常图斑</span>
      <button type="button" class="cancel-create" :disabled="submitting" @click="emit('cancel-drawing')">取消</button>
    </div>
    <div class="manual-spot-form">
      <div class="geometry-card field--wide" :class="{ ready: boundaryReady, drawing }">
        <div><b>{{ drawStatus }}</b><small v-if="drawing" class="drawing-tip">可在全屏下窗口绘制</small></div>
        <button v-if="!drawing" type="button" :disabled="!drawingAvailable" @click="emit('start-drawing')">{{ boundaryReady ? '重绘' : '绘制' }}</button>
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
      <label class="field field--wide"><span>图斑标题 <WorkbenchRequiredMark /></span><input v-model="title" maxlength="100" placeholder="请输入图斑标题" /></label>
      <div class="reference-services field--wide" role="group" aria-labelledby="reference-services-label">
        <span id="reference-services-label" class="reference-services__label">参考影像地图服务 <WorkbenchRequiredMark /></span>
        <div class="reference-services__content">
        <div v-if="mapServices.length" class="reference-service-list">
          <label v-for="service in mapServices" :key="service.id"><input type="checkbox" :checked="selectedMapServiceIds.some((id) => String(id) === String(service.id))" @change="toggleMapServiceSelection(service.id, ($event.target as HTMLInputElement).checked)" /><span :title="service.name">{{ service.name }}</span><small v-if="selectedMapServiceIds.some((id) => String(id) === String(service.id))">第 {{ selectedMapServiceIds.findIndex((id) => String(id) === String(service.id)) + 1 }} 期</small></label>
        </div>
        <small v-else>暂无影像地图服务</small>
        </div>
      </div>
      <label class="field field--wide"><span>图斑描述</span><textarea v-model="description" maxlength="500" placeholder="请输入图斑描述"></textarea></label>
      <p v-if="submitError" class="submit-message submit-message--error">{{ submitError }}</p>
      <p v-if="submitSuccess" class="submit-message submit-message--success">{{ submitSuccess }}</p>
      <button class="submit-button field--wide" type="button" :disabled="!canSubmit" @click="submitSpot">{{ submitting ? '正在提交…' : '新增异常图斑' }}</button>
    </div>
  </section>
</template>

<style scoped lang="scss">
.manual-spot-panel{min-height:0;display:flex;flex-direction:column;overflow:hidden;background:linear-gradient(180deg,#fff 0%,#f7fbfc 100%)}
.manual-spot-heading{flex:0 0 50px;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 15px;color:#173f57;border-bottom:1px solid #dce8ee;font-size:19px;font-weight:700}
.cancel-create{padding:6px 10px;color:var(--ui-body);background:var(--ui-input);border:1px solid var(--ui-border);border-radius:5px;font-size:13px;cursor:pointer}.cancel-create:hover:not(:disabled){background:var(--ui-hover)}.cancel-create:disabled{opacity:.5;cursor:not-allowed}
.manual-spot-form{min-height:0;flex:1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-content:start;gap:12px;padding:15px;overflow-x:hidden;overflow-y:auto;scrollbar-gutter:stable;scrollbar-width:thin;scrollbar-color:#8aa9b7 #edf4f7}.manual-spot-form::-webkit-scrollbar{width:8px}.manual-spot-form::-webkit-scrollbar-track{background:#edf4f7}.manual-spot-form::-webkit-scrollbar-thumb{background:#8aa9b7;border:2px solid #edf4f7;border-radius:8px}.manual-spot-form::-webkit-scrollbar-thumb:hover{background:#668b9c}.field--wide{grid-column:1/-1}.field{min-width:0;display:flex;flex-direction:column;gap:6px}.field>span{color:#486879;font-size:13px;font-weight:700}.field em{color:#d84a59;font-style:normal}.field input,.field select,.field textarea{width:100%;min-width:0;box-sizing:border-box;color:#294b5d;background:#fff;border:1px solid #c6d9e3;border-radius:5px;outline:none;font:inherit;font-size:13px}.field input,.field select{height:40px;padding:0 10px}.field textarea{height:72px;padding:10px;resize:none;line-height:1.5}.field input:focus,.field select:focus,.field textarea:focus{border-color:#1597bc;box-shadow:0 0 0 2px #1597bc1b}.field input:disabled{color:#567180;background:#edf3f6}.field select:hover,.field select:focus{color:#fff;background:#075273}.field select option{color:#38586a;background:#fff}
.field input:focus::placeholder,.field textarea:focus::placeholder{color:transparent}
.field-error{color:#b84450;font-size:12px;line-height:1.4}
.reference-services{min-width:0;margin:0;padding:10px 11px;border:1px solid #c6d9e3;border-radius:5px}.reference-services legend{padding:0 4px;color:#486879;font-size:13px;font-weight:700}.reference-services em{color:#d84a59;font-style:normal}.reference-services>small{color:#718d9b;font-size:12px}.reference-service-list{max-height:112px;display:grid;grid-template-columns:minmax(0,1fr);gap:6px;overflow:auto}.reference-service-list label{min-width:0;display:flex;align-items:center;gap:8px;color:#38596a;font-size:12px;line-height:1.4;cursor:pointer}.reference-service-list input{flex:none;width:15px;height:15px;margin:0;accent-color:#168eb3}.reference-service-list span{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.reference-service-list small{flex:none;padding:2px 5px;color:#087b9d;background:#e5f5f9;border-radius:3px;font-size:12px}
.reference-services{display:flex;flex-direction:column;gap:6px;padding:0;border:0;background:transparent}.reference-services__label{color:#486879;font-size:13px;font-weight:700;line-height:1.4}.reference-services__content{min-width:0;padding:10px 11px;border:1px solid #c6d9e3;border-radius:5px}.reference-services__content>small{color:#718d9b;font-size:12px}
.geometry-card{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:9px;padding:11px;background:#edf5f8;border:1px dashed #8fb9ca;border-radius:6px}.geometry-card.ready{background:#e8f7f1;border-color:#55b18f}.geometry-card.drawing{background:#e8f5fb;border-color:#1598bd;box-shadow:0 0 0 2px #1598bd12}.geometry-card b,.geometry-card small{display:block}.geometry-card b{color:#244b5e;font-size:13px}.geometry-card small{margin-top:4px;color:#718994;font-size:12px;line-height:1.35}.geometry-card .drawing-tip{color:#d84a59}.geometry-card button,.drawing-actions button,.submit-button{border:0;border-radius:5px;cursor:pointer}.geometry-card button{min-width:58px;padding:8px 10px;color:#fff;background:#168eb3;font-size:12px;font-weight:700}.geometry-card button.cancel{background:#6e8390}.geometry-card button:disabled,.drawing-actions button:disabled,.submit-button:disabled{cursor:not-allowed;opacity:.48}
.drawing-actions{display:flex;gap:7px}.drawing-actions button{min-height:34px;padding:0 10px;color:#466776;background:#fff;border:1px solid #bfd3dc;font-size:12px}.drawing-actions button.finish{margin-left:auto;color:#fff;background:#168eb3;border-color:#168eb3}.submit-message{grid-column:1/-1;margin:0;padding:9px 10px;border-radius:4px;font-size:12px;line-height:1.5;word-break:break-all}.submit-message--error{color:#b84450;background:#fff0f2}.submit-message--success{color:#167254;background:#e4f6ef}.submit-button{height:42px;color:#fff;background:linear-gradient(135deg,#159ac0,#08779c);box-shadow:0 4px 10px #08779c32;font-size:14px;font-weight:800}.submit-button:hover:not(:disabled){background:linear-gradient(135deg,#1089ad,#05688a)}
@media(max-width:1180px){.manual-spot-form{grid-template-columns:1fr;padding:10px}.field--wide{grid-column:auto}.field textarea{height:52px}}
</style>
