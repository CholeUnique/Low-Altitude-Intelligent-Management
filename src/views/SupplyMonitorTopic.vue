<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import TaskRangeMap from '@/components/TaskRangeMap.vue'
import { monitorPage, monitorCreate, monitorRanges, saveMonitorRange, type MonitorTask, type MonitorSceneCode } from '@/api/monitor'
import { getTaskWorkflow } from '@/api/task-workflow'
import { myTaskWorkState } from '@/utils/task-workflow-state'
import { canManageReclamationTask } from '@/composables/useTaskWorkbenchAccess'
import { defaultMonitorNodes } from '@/utils/monitor-node-defaults'
import { monitorErrorMessage, monitorNodeTime } from '@/utils/monitor-time'
import SpotDateTimePicker from '@/workspace-components/spot-identification/SpotDateTimePicker.vue'

const router = useRouter(), user = useUserStore()
const props = defineProps<{ sceneCode: MonitorSceneCode }>()
const sceneName = computed(() => props.sceneCode === 'LAND_RECLAMATION_SUPERVISE' ? '土地复垦全流程监管' : '土地供后巡查与履约分析')
const emit = defineEmits<{ back: [] }>()
const tasks = ref<MonitorTask[]>([]), total = ref(0), page = ref(1), ranges = ref<Array<{ id: string | number; name: string; objectNo?: string }>>([])
const accessibleTasks = ref(new Set<string>())
let accessVersion = 0
const busy = ref(false), error = ref(''), creating = ref(false), name = ref(''), rangeId = ref(''), rangeName = ref(''), drawing = ref(false)
const coordinates = ref<[number, number][]>([])
const nodes = ref(defaultMonitorNodes(props.sceneCode))
const canDraw = computed(() => user.currentUser?.role === 'ADMIN' || user.isActiveDepartmentAdmin)
const intervalInvalid = computed(() => nodes.value.some((n, i) => i > 0 && n.time && nodes.value[i - 1]?.time && new Date(n.time).getTime() - new Date(nodes.value[i - 1]!.time).getTime() <= 7 * 86400000))
async function load() {
  busy.value = true; error.value = ''; const request = ++accessVersion; accessibleTasks.value = new Set()
  try {
    const [list, first] = await Promise.all([monitorPage(page.value, user.activeDeptId, props.sceneCode), monitorRanges(1, user.activeDeptId, props.sceneCode)])
    tasks.value = list.records || []; total.value = Number(list.total || 0)
    const userId = String(user.currentUser?.id || '')
    if (userId && user.currentUser?.role !== 'ADMIN') {
      const checks = await Promise.all(tasks.value.map(async task => {
        try { return (props.sceneCode === 'LAND_RECLAMATION_SUPERVISE' ? await canManageReclamationTask(String(task.id), userId, user.currentUser?.role, user.activeDeptId) : myTaskWorkState(await getTaskWorkflow(String(task.id)), userId)) ? String(task.id) : undefined }
        catch { return undefined }
      }))
      if (request === accessVersion && userId === String(user.currentUser?.id || '')) accessibleTasks.value = new Set(checks.filter((id): id is string => Boolean(id)))
    }
    const all = [...(first.records || [])]
    for (let p = 2; all.length < Number(first.total || 0); p++) { const next = await monitorRanges(p, user.activeDeptId, props.sceneCode); if (!next.records?.length) break; all.push(...next.records) }
    ranges.value = all
  } catch (e) { error.value = e instanceof Error ? e.message : '读取监测数据失败' } finally { busy.value = false }
}
function newTask() { creating.value = true; name.value = ''; rangeId.value = ''; rangeName.value = ''; coordinates.value = []; drawing.value = false; nodes.value = defaultMonitorNodes(props.sceneCode); error.value = '' }
async function create() {
  if (busy.value) return
  if (!name.value.trim() || !nodes.value.length || nodes.value.some(n => !n.name.trim() || !monitorNodeTime(n.time)) || intervalInvalid.value) { error.value = '请填写任务名称和所有节点名称、有效时间，并确保相邻节点间隔超过 7 天。'; return }
  if (!rangeId.value && (!drawing.value || !rangeName.value.trim() || coordinates.value.length < 3)) { error.value = '请选择已有范围，或绘制至少三个点并填写范围名称。'; return }
  if (drawing.value && !rangeId.value && !canDraw.value) { error.value = '绘制范围需要管理员或部门管理员权限。'; return }
  busy.value = true; error.value = ''
  try {
    if (!rangeId.value) {
      const ring = [...coordinates.value, coordinates.value[0]!]
      const range = await saveMonitorRange(rangeName.value.trim(), JSON.stringify({ type: 'Polygon', coordinates: [ring] }), user.activeDeptId, props.sceneCode)
      rangeId.value = String(range.id); ranges.value.push({ id: range.id, name: rangeName.value.trim() }); drawing.value = false
    }
    await monitorCreate({ deptId: user.activeDeptId, sceneCode: props.sceneCode, name: name.value.trim(), topicObjectId: rangeId.value, nodes: nodes.value.map(n => ({ name: n.name.trim(), nodeTime: monitorNodeTime(n.time)! })) })
    creating.value = false; page.value = 1
    await load()
  } catch (e) { error.value = monitorErrorMessage(e, '创建失败，请重试'); if (rangeId.value) error.value += '；范围已保存，可直接重试创建任务。' } finally { busy.value = false }
}
function open(task: MonitorTask) { if (user.currentUser?.role !== 'ADMIN' && accessibleTasks.value.has(String(task.id))) void router.push({ name: 'workspace', params: { sceneId: props.sceneCode, taskId: String(task.id) } }) }
async function changePage(delta: number) { page.value += delta; await load() }
watch([() => user.currentUser?.id, () => user.currentUser?.role, () => user.activeDeptId], () => void load(), { immediate: true })
onBeforeUnmount(() => { accessVersion++ })
</script>

<template>
  <div class="monitor-topic">
    <header><div><h2>{{ sceneName }}</h2><p>设置监测范围和时间节点，查看各期匹配的无人机照片。</p></div><div class="header-actions"><button type="button" :disabled="busy" @click="emit('back')">返回专题地图</button><button type="button" :disabled="busy" @click="newTask">新建监测任务</button></div></header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section v-if="!creating" class="panel"><h3>监测任务</h3><p v-if="busy">正在读取…</p><p v-else-if="!tasks.length">暂无监测任务</p><table v-else><thead><tr><th>任务名称</th><th>监测范围</th><th>操作</th></tr></thead><tbody><tr v-for="task in tasks" :key="task.id"><td>{{ task.name }}</td><td>{{ task.topicObjectName || '—' }}</td><td><button v-if="accessibleTasks.has(String(task.id))" type="button" @click="open(task)">查看</button></td></tr></tbody></table><footer><span>共 {{ total }} 条 · 第 {{ page }} 页</span><button :disabled="busy || page <= 1" @click="changePage(-1)">上一页</button><button :disabled="busy || page * 20 >= total" @click="changePage(1)">下一页</button></footer></section>
    <section v-else class="panel form"><h3>新建监测任务</h3><label>任务名称<input v-model.trim="name" maxlength="200" /></label><label>监测范围<select v-model="rangeId" :disabled="drawing"><option value="">请选择已有范围</option><option v-for="range in ranges" :key="range.id" :value="String(range.id)">{{ range.name }} {{ range.objectNo || '' }}</option></select></label><button v-if="canDraw" type="button" @click="drawing = !drawing; rangeId = ''; coordinates = []">{{ drawing ? '选择已有范围' : '绘制新范围' }}</button><p v-else>新建范围需由管理员或部门管理员操作。</p><template v-if="drawing"><label>范围名称<input v-model.trim="rangeName" maxlength="100" /></label><p>在地图上依次点击绘制边界，单击鼠标右键完成绘制。</p><TaskRangeMap v-model:coordinates="coordinates" editable /></template><h3>监测时间节点</h3><p>相邻节点间隔必须超过 7 天。</p><div v-for="(node, i) in nodes" :key="i" class="node"><input v-model.trim="node.name" :aria-label="`节点 ${i + 1} 名称`" /><SpotDateTimePicker v-model="node.time" :aria-label="`节点 ${i + 1} 时间`" /><button type="button" :disabled="nodes.length <= 1" @click="nodes.splice(i, 1)">移除</button></div><p v-if="intervalInvalid" class="error">请按时间顺序设置节点，相邻时间间隔须超过 7 天。</p><div class="actions"><button @click="nodes.push({ name: `监测节点 ${nodes.length + 1}`, time: '' })">添加节点</button><button :disabled="busy" @click="create">{{ busy ? '创建中…' : '创建任务' }}</button><button :disabled="busy" @click="creating = false; error = ''">取消</button></div></section>
  </div>
</template>
<style scoped>
.monitor-topic{height:100%;overflow:auto;padding:16px;color:#d7edf7;background:#102f47}.monitor-topic header{display:flex;justify-content:space-between;align-items:center;gap:16px}.header-actions{display:flex;gap:8px;flex-wrap:wrap}.monitor-topic h2,.monitor-topic h3{margin:0 0 10px}.monitor-topic p{color:#a6c6d6;font-size:13px}.panel{margin-top:16px;padding:18px;border:1px solid #31596e;border-radius:8px;background:#173b52}.monitor-topic button{padding:8px 14px;border:1px solid #4785a0;border-radius:4px;color:#dff6ff;background:#17698d;cursor:pointer}.monitor-topic button:disabled{opacity:.5;cursor:not-allowed}.form label{display:grid;gap:7px;margin:12px 0}.form input,.form select{box-sizing:border-box;width:100%;padding:9px;border:1px solid #426a7c;border-radius:4px;color:#e5f7ff;background:#0d2b40;font:inherit}.form :deep(.task-range-map){height:360px;margin:12px 0}.node{display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin:8px 0}.actions,footer{display:flex;align-items:center;gap:8px;margin-top:16px}footer span{margin-right:auto}table{width:100%;border-collapse:collapse}td,th{padding:12px;border-bottom:1px solid #325970;text-align:left}.error{color:#ffaaaa!important}@media(max-width:800px){.node{grid-template-columns:1fr}}
</style>
