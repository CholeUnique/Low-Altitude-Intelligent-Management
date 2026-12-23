<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import FilterActions from '@/components/FilterActions.vue'
import { useRoute, useRouter } from 'vue-router'
import TaskCenterLayout from '@/layouts/TaskCenterLayout.vue'
import TaskLocationPreview from '@/components/TaskLocationPreview.vue'
import TaskRangeThumbnail from '@/components/TaskRangeThumbnail.vue'
import TaskWorkflowProgress from '@/components/task-center/TaskWorkflowProgress.vue'
import OperationToast from '@/components/OperationToast.vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import { deleteAdminResource } from '@/api/admin-resources'
import { collectPages } from '@/api/pagination'
import { getTaskWorkflow } from '@/api/task-workflow'
import { monitorDetail } from '@/api/monitor'
import { projectTaskListWorkflow } from '@/utils/task-list-workflow'
import { reclamationMonitorProgress, reclamationMonitorState, type ReclamationMonitorState } from '@/utils/reclamation-monitor-status'
import { getGovernanceTaskDetail, getGovernanceTaskGeometry, getGovernanceTaskPage } from '@/api/governance-task'
import { getDepartmentList, getDeptUserPage, type DepartmentInfo, type UserOption } from '@/api/account-management'
import { getSceneDictionary } from '@/api/scene'
import { useUserStore } from '@/stores/user'
import type { GovernanceTask, GovernanceTaskStatus, TaskGeometryFeatureCollection } from '@/api/governance-task'
import type { SceneDictionaryItem } from '@/api/scene'
import { distinctMonitorScenes, findOrganizationScene, isTaskVisibleForOrganization } from '@/utils/scene-visibility'
import { isMonitorScene } from '@/utils/monitor-scene'
import { facilityTaskGeometry, isFacilityTask } from '@/utils/facility-task'

const router = useRouter()
const route = useRoute()
const user = useUserStore()
const actionNotice = ref('')
const actionError = ref('')
const deleteTarget = ref<GovernanceTask>()
const deleteBusy = ref(false)
/** 任务列表允许系统管理员和当前部门管理员删除任务；普通用户不显示删除入口。 */
const canDeleteTasks = computed(() => user.currentUser?.role === 'ADMIN' || user.isActiveDepartmentAdmin)
const keyword = ref('')
const status = ref<GovernanceTaskStatus | ''>('')
const priority = ref<number | ''>('')
const parentDeptId = ref('')
const childDeptId = ref('')
const handlerFilter = ref('')
const projectedTasks = ref<GovernanceTask[]>([])
const departmentHandlers = ref<UserOption[]>([])
const handlerLoading = ref(false), handlerError = ref('')
const handlerReadErrors = ref<Record<string,boolean>>({})
const departments = ref<DepartmentInfo[]>([])
const departmentLoading = ref(false)
const departmentError = ref('')
const loginParentDeptId = ref(''), loginChildDeptId = ref('')
const sceneFilter = ref(typeof route.query.sceneId === 'string' ? route.query.sceneId : '')
const draftFilters = reactive<{ keyword: string; status: GovernanceTaskStatus | ''; priority: number | ''; parentDeptId: string; childDeptId: string; handlerFilter: string; sceneFilter: string }>({ keyword: '', status: '', priority: '', parentDeptId: '', childDeptId: '', handlerFilter: '', sceneFilter: sceneFilter.value })
const initialSceneCode = typeof route.query.sceneCode === 'string' ? route.query.sceneCode : ''
const currentPage = ref(1)
const gotoPage = ref('1')
const taskRows = ref<GovernanceTask[]>([])
const taskTotal = ref(0)
const taskLoading = ref(false)
const taskError = ref('')
const workflowError = ref('')
const monitorStates = ref<Record<string, ReclamationMonitorState | 'error'>>({})
const sceneOptions = ref<SceneDictionaryItem[]>([])
const sceneLoading = ref(true)
const sceneError = ref('')
const taskRangeGeometries = ref<Record<string, TaskGeometryFeatureCollection>>({})
const taskRangePreviewLoading = ref(false)
let latestRequest = 0
let latestSceneRequest = 0
let latestRangePreviewRequest = 0

function handlerKey(task: GovernanceTask) { return task.currentHandlerId ? `id:${task.currentHandlerId}` : task.currentHandlerName ? `name:${task.currentHandlerName}` : '' }
const handlerOptions = computed(() => {
  const people=new Map(projectedTasks.value.filter(task=>handlerKey(task)).map(task=>[handlerKey(task),{key:handlerKey(task),name:task.currentHandlerName || `处理人 #${task.currentHandlerId}`}]))
  departmentHandlers.value.forEach(person=>people.set(`id:${person.id}`,{key:`id:${person.id}`,name:`${person.realName || person.nickname || person.username}（${person.username}）`}))
  return [...people.values()].sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'))
})
function handlerName(task:GovernanceTask){return handlerReadErrors.value[task.id] ? '读取失败' : task.currentHandlerName || (task.currentHandlerId ? `#${task.currentHandlerId}` : '—')}

const selectedScene = computed(() => sceneOptions.value.find((scene) => scene.id === sceneFilter.value))
const selectedOrganizationSceneId = computed(() => selectedScene.value
  ? findOrganizationScene(user.organization, selectedScene.value.code, selectedScene.value.name)?.id
  : undefined)
const rootDepartments = computed(() => {
  const ids = new Set(departments.value.map((item) => item.id))
  return departments.value.filter((item) => !item.parentId || item.parentId === '0' || !ids.has(item.parentId))
})
/**
 * 所属部门筛选只列二级部门（一级部门下的直接子部门）。
 * 一级部门已由当前登录身份确定，不需要再选；三级及以下不进入筛选项。
 */
const childDepartments = computed(() => {
  const rootId = loginParentDeptId.value || draftFilters.parentDeptId
  if (!rootId) return []
  const roots = new Set(rootDepartments.value.map((item) => item.id))
  return departments.value.filter((item) => {
    // 归属必须精确等于当前一级部门，避免把更深层级当成二级部门列出。
    if (item.parentId !== rootId) return false
    // 该部门本身不能再是一级部门（防止数据自引用）。
    return !roots.has(item.id)
  })
})
const selectedDeptId = computed(() => childDeptId.value || parentDeptId.value || user.activeDeptId)
const tableElement = ref<HTMLElement>()
const requestPageSize = ref(7)
let tableObserver: ResizeObserver | undefined
let latestHandlerRequest = 0
const pageCount = computed(() => Math.max(1, Math.ceil(taskTotal.value / requestPageSize.value)))
const paginationItems = computed<(number | 'ellipsis')[]>(() => {
  const total = pageCount.value
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  const numbers = new Set([1, total, currentPage.value - 2, currentPage.value - 1, currentPage.value, currentPage.value + 1, currentPage.value + 2])
  const pages = [...numbers].filter((page) => page > 0 && page <= total).sort((a, b) => a - b)
  return pages.flatMap((page, index) => index && page - pages[index - 1]! > 1 ? ['ellipsis', page] : [page]) as (number | 'ellipsis')[]
})

function setPage(page: number) {
  currentPage.value = Math.min(Math.max(1, page), pageCount.value)
  gotoPage.value = String(currentPage.value)
}

function applyGoToPage() {
  const page = Number.parseInt(gotoPage.value, 10)
  setPage(Number.isFinite(page) ? page : currentPage.value)
}

function formatTime(value?: string) {
  return value ? value.replace('T', ' ').replace(/\.\d{3}Z?$/, '') : '-'
}

function taskStatusClass(task: GovernanceTask) {
  if (isMonitorScene(task.sceneCode)) {
    const state = monitorStates.value[task.id]
    if (state === 'pending' || state === 'paused') return 'pending'
    if (state === 'monitoring') return 'running'
    if (state === 'error' || state === 'unavailable') return 'failed'
    return ''
  }
  if (task.taskStatus === 5) return 'done'
  if (task.taskStatus === 0 || task.taskStatus === 2) return 'pending'
  if (task.taskStatus === 3 || task.taskStatus === 4) return 'failed'
  return 'running'
}
function monitorStateLabel(task: GovernanceTask) {
  const state = monitorStates.value[task.id]
  if (state === 'pending') return '任务创建'
  if (state === 'monitoring') return '监测中'
  if (state === 'paused') return '暂停监测'
  if (state === 'completed') return '已完成'
  return state === 'error' ? '监测状态读取失败' : state === 'unavailable' ? '暂无监测状态' : '监测状态读取中'
}
function monitorProgressTask(task: GovernanceTask): GovernanceTask {
  const state = monitorStates.value[task.id]
  return reclamationMonitorProgress(task, !state || state === 'error' ? 'unavailable' : state)
}
function listDisplayTask(task: GovernanceTask): GovernanceTask {
  return { ...task, taskStatusDesc: task.taskStatusDesc === '待执行' ? '任务创建' : task.taskStatusDesc,
    workflow: task.workflow?.map(node => node.name === '待执行' ? { ...node, name: '任务创建' } : node) }
}
async function loadMonitorStates(tasks: GovernanceTask[], requestId: number) {
  const candidates = tasks.filter(task => isMonitorScene(task.sceneCode))
  let next = 0
  await Promise.all(Array.from({ length: Math.min(2, candidates.length) }, async () => {
    while (next < candidates.length && requestId === latestRequest) {
      const task = candidates[next++]!
      try {
        const result = await monitorDetail(task.id)
        if (requestId !== latestRequest) return
        const state = reclamationMonitorState(task, result.monitorNodes || [])
        monitorStates.value = { ...monitorStates.value, [task.id]: state }
      } catch {
        if (requestId === latestRequest) monitorStates.value = { ...monitorStates.value, [task.id]: 'error' }
      }
    }
  }))
}

function hasTaskRangeGeometry(geometry: TaskGeometryFeatureCollection) {
  return geometry.features.some((feature) => Boolean(feature.geometry?.type && feature.geometry.coordinates))
}

async function loadTaskRangePreview(task: GovernanceTask) {
  try {
    const geometry = await getGovernanceTaskGeometry(task.id, undefined, false, task.deptId)
    if (hasTaskRangeGeometry(geometry) || !isFacilityTask(task)) return geometry
  } catch {
    if (!isFacilityTask(task)) throw new Error('任务范围读取失败')
  }
  // 工程设施上报通常关联的是设施点、线、面，不一定另存一份任务范围。
  // 任务详情已在权限范围内内嵌设施摘要，列表以其真实几何作为缩略图回退。
  const detail = await getGovernanceTaskDetail(task.id)
  return facilityTaskGeometry(detail)
}

async function loadTaskRangePreviews(tasks: GovernanceTask[], taskRequestId: number) {
  const previewRequestId = ++latestRangePreviewRequest
  taskRangePreviewLoading.value = Boolean(tasks.length)
  taskRangeGeometries.value = {}
  const results = await Promise.allSettled(tasks.map(async (task) => [
    task.id,
    await loadTaskRangePreview(task),
  ] as const))
  if (taskRequestId !== latestRequest || previewRequestId !== latestRangePreviewRequest) return
  const geometries: Record<string, TaskGeometryFeatureCollection> = {}
  results.forEach((result) => {
    if (result.status !== 'fulfilled') return
    const [taskId, geometry] = result.value
    if (hasTaskRangeGeometry(geometry)) geometries[taskId] = geometry
  })
  taskRangeGeometries.value = geometries
  taskRangePreviewLoading.value = false
}

function filteredTaskRecords(apiRecords: GovernanceTask[], filterStatus = true, filterHandler = true) {
  const normalizedKeyword = keyword.value.trim().toLocaleLowerCase()
  const selectedPriority = priority.value === '' ? undefined : Number(priority.value)
  return apiRecords.filter((task) =>
    isTaskVisibleForOrganization(user.organization, task, selectedDeptId.value)
    && (selectedPriority === undefined || task.priority === selectedPriority)
    && (!filterHandler || !handlerFilter.value || handlerKey(task) === handlerFilter.value)
    && (!filterStatus || status.value === '' || task.taskStatus === status.value)
    && (!normalizedKeyword || `${task.name} ${task.taskNo} ${task.sceneName} ${task.deptName}`.toLocaleLowerCase().includes(normalizedKeyword))
    && (!selectedScene.value || task.sceneCode === selectedScene.value.code
      || (!distinctMonitorScenes(task.sceneCode, selectedScene.value.code) && selectedOrganizationSceneId.value && findOrganizationScene(user.organization, task.sceneCode, task.sceneName)?.id === selectedOrganizationSceneId.value)))
}

function applyTaskRecords(records: GovernanceTask[], requestId: number) {
  const visibleRecords = filteredTaskRecords(records)
  taskTotal.value = visibleRecords.length
  if (currentPage.value > Math.max(1, Math.ceil(visibleRecords.length / requestPageSize.value))) setPage(1)
  const start = (currentPage.value - 1) * requestPageSize.value
  taskRows.value = visibleRecords.slice(start, start + requestPageSize.value)
  void loadMonitorStates(taskRows.value, requestId)
  void loadTaskRangePreviews(taskRows.value, requestId)
}

async function loadTasks() {
  const requestId = ++latestRequest
  taskLoading.value = true
  taskError.value = ''
  workflowError.value = ''
  monitorStates.value = {}
  try {
    const selectedPriority = priority.value === '' ? undefined : Number(priority.value)
    const records = await collectPages((pageNum, pageSize) => getGovernanceTaskPage({
      // 场景编码在统计接口和任务接口之间不完全一致，先取当前部门任务，
      // 再以统一场景映射在前端筛选，避免点击统计卡片后查不到任务。
      pageNum,
      pageSize,
      keyword: keyword.value || undefined,
      // 当前处理人交给后端按工作流节点筛选，减少需要逐条读取流程的任务量；
      // 仅有姓名没有 ID 的选项（name: 前缀）无法转成 ID，仍由前端本地兜底过滤。
      currentHandlerId: handlerFilter.value.startsWith('id:') ? handlerFilter.value.slice(3) : undefined,
      // 流程已启动时业务 taskStatus 可能仍为 0，状态筛选须在合并流程后执行。
      priority: selectedPriority,
      deptId: selectedDeptId.value,
      organizationId: user.organizationId,
    }))
    if (requestId !== latestRequest) return
    // 后端切换部门后仍可能返回历史跨单位任务；前端按当前单位场景再做一层隔离。
    const candidates = filteredTaskRecords(records, false, false)
    const projected = [...candidates]
    const failures: string[] = []
    const failedHandlers: Record<string,boolean> = {}
    let next = 0
    await Promise.all(Array.from({ length: Math.min(6, candidates.length) }, async () => {
      while (next < candidates.length && requestId === latestRequest) {
        const index = next++
        const task = candidates[index]!
        // 监测类任务不启动工作流，进度由监测节点投影，不按流程读取。
        if (isMonitorScene(task.sceneCode)) continue
        try { projected[index] = projectTaskListWorkflow(task, await getTaskWorkflow(task.id)) }
        catch (error) { failedHandlers[task.id]=true; failures.push(`${task.taskNo}：${error instanceof Error ? error.message : '读取失败'}`) }
      }
    }))
    if (requestId !== latestRequest) return
    if (failures.length) workflowError.value = `部分任务流程读取失败，相关任务暂按业务状态显示：${failures.join('；')}`
    handlerReadErrors.value=failedHandlers
    projectedTasks.value = projected
    applyTaskRecords(projected, requestId)
  } catch (error) {
    if (requestId !== latestRequest) return
    projectedTasks.value = []; handlerReadErrors.value={}
    applyTaskRecords([], requestId)
    taskError.value = error instanceof Error ? error.message : '真实任务加载失败，请重试。'
  } finally {
    if (requestId === latestRequest) taskLoading.value = false
  }
}

async function loadSceneDictionary() {
  const requestId = ++latestSceneRequest
  sceneLoading.value = true
  sceneError.value = ''
  try {
    const scenes = await getSceneDictionary(user.organization.scenes, user.activeDeptId)
    if (requestId !== latestSceneRequest) return
    sceneOptions.value = scenes
    if (!sceneFilter.value && initialSceneCode) {
      sceneFilter.value = (sceneOptions.value.find(scene => scene.code === initialSceneCode)
        || sceneOptions.value.find(scene => !distinctMonitorScenes(scene.code, initialSceneCode)
          && findOrganizationScene(user.organization, scene.code, scene.name)?.id
            === findOrganizationScene(user.organization, initialSceneCode)?.id))?.id || ''
    }
  } catch (error) {
    if (requestId !== latestSceneRequest) return
    sceneOptions.value = []
    sceneError.value = error instanceof Error ? error.message : '场景字典加载失败，请稍后重试。'
  } finally {
    if (requestId === latestSceneRequest) sceneLoading.value = false
  }
}

async function loadDepartments() {
  departmentLoading.value = true
  departmentError.value = ''
  try {
    // /dept/list 传入 deptId 时返回的是以该部门为根的子树，找不到真正的祖先。
    // 先不带 deptId 取完整部门树，才能正确回溯到一级部门；失败再退回按当前部门查询。
    let list: DepartmentInfo[] = []
    try {
      list = await getDepartmentList()
    } catch {
      list = await getDepartmentList({ deptId: user.activeDeptId })
    }
    departments.value = list
    // 登录身份对应的一级部门：沿 parentId 一路向上，而不是取“列表里没有父节点的那条”。
    const byId = new Map(list.map(item => [item.id, item]))
    const loginDept = byId.get(String(user.activeDeptId || ''))
      || list.find(item => item.name === user.currentUser?.deptName)
    let root = loginDept
    const visited = new Set<string>()
    while (root?.parentId && root.parentId !== '0' && !visited.has(root.id)) {
      visited.add(root.id)
      const parent = byId.get(root.parentId)
      if (!parent) break
      root = parent
    }
    loginParentDeptId.value = root?.id || String(user.activeDeptId || '')
    // 登录部门本身就是二级部门时默认选中它；更深的层级归到其所属二级部门，一级部门则不限。
    let secondLevel = loginDept
    while (secondLevel && secondLevel.parentId && secondLevel.parentId !== loginParentDeptId.value) {
      const parent = byId.get(secondLevel.parentId)
      if (!parent || parent.id === secondLevel.id) { secondLevel = undefined; break }
      secondLevel = parent
    }
    loginChildDeptId.value = secondLevel && secondLevel.id !== loginParentDeptId.value ? secondLevel.id : ''
    parentDeptId.value = loginParentDeptId.value
    childDeptId.value = loginChildDeptId.value
  } catch (error) {
    departments.value = []
    loginParentDeptId.value = String(user.activeDeptId || '')
    loginChildDeptId.value = ''
    parentDeptId.value = loginParentDeptId.value
    childDeptId.value = ''
    departmentError.value = error instanceof Error ? error.message : '部门列表加载失败'
  } finally {
    departmentLoading.value = false
  }
}

async function loadHandlers(deptId?: string) {
  const version = ++latestHandlerRequest
  departmentHandlers.value = []
  handlerError.value = ''
  if (!deptId) { handlerLoading.value = false; return }
  handlerLoading.value = true
  try {
    const people = await collectPages((pageNum, pageSize) => getDeptUserPage({ deptId, pageNum, pageSize, includeChild: true }))
    if (version === latestHandlerRequest) departmentHandlers.value = people
  } catch (error) {
    if (version === latestHandlerRequest) handlerError.value = error instanceof Error ? error.message : '处理人列表读取失败'
  } finally { if (version === latestHandlerRequest) handlerLoading.value = false }
}


function openTask(task: GovernanceTask) {
  router.push(`/tasks/${task.id}`)
}
function requestDeleteTask(task: GovernanceTask) {
  if (!canDeleteTasks.value || deleteBusy.value || taskLoading.value) return
  actionNotice.value = ''
  actionError.value = ''
  deleteTarget.value = task
}
function cancelDeleteTask() {
  if (!deleteBusy.value) deleteTarget.value = undefined
}
async function confirmDeleteTask() {
  const task = deleteTarget.value
  if (!task || deleteBusy.value || !canDeleteTasks.value) return
  deleteBusy.value = true
  actionNotice.value = ''
  actionError.value = ''
  try {
    // 走管理后台的删除接口：逻辑删除并写入删除人/删除时间，任务才会进入可恢复的回收站。
    await deleteAdminResource('task', String(task.id), String(task.deptId || selectedDeptId.value || user.activeDeptId || ''))
    deleteTarget.value = undefined
    actionNotice.value = `任务“${task.name}”已移入回收站`
    await loadTasks()
  } catch (reason) {
    deleteTarget.value = undefined
    actionError.value = reason instanceof Error ? reason.message : '删除任务失败，请稍后重试。'
  } finally {
    deleteBusy.value = false
  }
}
function applyFilters() {
  keyword.value = draftFilters.keyword; status.value = draftFilters.status; priority.value = draftFilters.priority
  sceneFilter.value = draftFilters.sceneFilter; parentDeptId.value = draftFilters.parentDeptId; childDeptId.value = draftFilters.childDeptId; handlerFilter.value = draftFilters.handlerFilter
  currentPage.value = 1
  void loadTasks()
}
function resetFilters() { Object.assign(draftFilters, { keyword: '', status: '', priority: '', parentDeptId: loginParentDeptId.value, childDeptId: loginChildDeptId.value, handlerFilter: '', sceneFilter: '' }); applyFilters() }
// 一级部门不可选，始终跟随登录身份；只需保证子部门在其范围内。
watch(() => draftFilters.parentDeptId, () => {
  if (!childDepartments.value.some((item) => item.id === draftFilters.childDeptId)) draftFilters.childDeptId = ''
})
watch(loginParentDeptId, (rootId) => {
  draftFilters.parentDeptId = rootId
  if (!childDepartments.value.some((item) => item.id === draftFilters.childDeptId)) draftFilters.childDeptId = ''
})
watch([currentPage, requestPageSize], () => {
  if (tableElement.value) tableElement.value.scrollTop = 0
  applyTaskRecords(projectedTasks.value, latestRequest)
})
watch(() => draftFilters.childDeptId || draftFilters.parentDeptId || user.activeDeptId, (deptId, oldDeptId) => {
  if (oldDeptId !== undefined && deptId !== oldDeptId) draftFilters.handlerFilter = ''
  void loadHandlers(deptId)
}, {immediate:true})
watch([() => user.organizationId, () => user.activeDeptId], async () => {
  // 切换单位后不能保留上一个部门的场景编码，否则会导致列表为空或串场景。
  sceneFilter.value = ''
  currentPage.value = 1
  await Promise.all([loadSceneDictionary(), loadDepartments()])
  Object.assign(draftFilters, { sceneFilter: sceneFilter.value, parentDeptId: parentDeptId.value, childDeptId: childDeptId.value, handlerFilter: '' })
  void loadTasks()
})
watch(pageCount, () => setPage(currentPage.value))

onMounted(async () => {
  if(tableElement.value){
    tableObserver=new ResizeObserver(()=>{
      const table=tableElement.value
      if(!table)return
      const row=table.querySelector('.task-table-row:not(.task-table-head)')?.getBoundingClientRect().height || 68
      if(table.clientHeight)requestPageSize.value=Math.max(1,Math.ceil(table.clientHeight/row))
    })
    tableObserver.observe(tableElement.value)
  }
  await Promise.all([loadSceneDictionary(), loadDepartments()])
  Object.assign(draftFilters, { sceneFilter: sceneFilter.value, parentDeptId: parentDeptId.value, childDeptId: childDeptId.value })
  void loadTasks()
})
onBeforeUnmount(()=>{latestRequest++;latestRangePreviewRequest++;latestHandlerRequest++;tableObserver?.disconnect()})
</script>

<template>
  <TaskCenterLayout hide-heading class="task-list-page" title="任务列表" :subtitle="`${user.organization.name} · ${sceneFilter ? selectedScene?.name || '已选场景' : '全部场景'}`">
    <OperationToast v-model="actionNotice" type="success" />
    <OperationToast v-model="actionError" type="error" />
    <section class="task-filters">
      <label class="search-filter">
        <span class="search-box"><i class="search-box__icon" aria-hidden="true"></i><input aria-label="搜索任务" class="ui-filter-search" v-model="draftFilters.keyword" placeholder="任务名称、编号" @keyup.enter="applyFilters" /></span>
      </label>
      <label><ElSelect aria-label="所属场景" :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.sceneFilter" :disabled="sceneLoading"><ElOption value="" :label="String(sceneLoading ? '场景字典加载中…' : '全部场景')" /><ElOption v-for="scene in sceneOptions" :key="scene.id" :value="scene.id" :label="String(scene.shortName)" /></ElSelect></label>
      <label><ElSelect aria-label="任务状态" :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.status"><ElOption value="" label="全部状态" /><ElOption :value="0" label="任务创建" /><ElOption :value="1" label="执行中" /><ElOption :value="2" label="待核查" /><ElOption :value="3" label="已失败" /><ElOption :value="4" label="已取消" /><ElOption :value="5" label="已完成" /></ElSelect></label>
      <label><div class="department-filter department-filter--single">
          <!-- 一级部门由当前登录身份决定，不在筛选栏显示；这里只筛选其下的二级部门。 -->
          <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.childDeptId" aria-label="所属二级部门" :disabled="departmentLoading || !childDepartments.length">
            <ElOption value="" label="全部二级部门" />
            <ElOption v-for="item in childDepartments" :key="item.id" :value="item.id" :label="String(item.name)" />
          </ElSelect>
        </div>
      </label>
      <label><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.handlerFilter" aria-label="当前处理人筛选" :disabled="taskLoading || handlerLoading"><ElOption value="" :label="String(handlerLoading ? '人员加载中…' : '全部处理人')" /><ElOption v-for="person in handlerOptions" :key="person.key" :value="person.key" :label="String(person.name)" /></ElSelect></label>
      <label><ElSelect aria-label="优先级" :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.priority"><ElOption value="" label="全部优先级" /><ElOption :value="2" label="高" /><ElOption :value="1" label="中" /><ElOption :value="0" label="低" /></ElSelect></label>
          <FilterActions @query="applyFilters" @reset="resetFilters" />
    </section>
    <p v-if="sceneError" class="scene-dictionary-error">场景字典加载失败：{{ sceneError }}。请检查登录状态与网络后刷新页面。</p>
    <p v-if="departmentError" class="scene-dictionary-error">部门列表加载失败：{{ departmentError }}。筛选将使用当前登录部门。</p>
    <p v-if="handlerError" class="scene-dictionary-error" role="alert">处理人列表加载失败：{{ handlerError }} <button type="button" @click="loadHandlers(selectedDeptId)">重试</button></p>
    <p v-if="workflowError" class="scene-dictionary-error" role="alert">{{ workflowError }}</p>

    <section class="task-table">
      <div class="task-table-row task-table-head">
        <span>序号</span><span>任务名称</span><span>所属场景</span><span>当前状态</span><span>创建时间</span><span>当前处理人</span><span>创建单位 / 负责人</span><span>任务范围</span><span>任务进度</span><span>操作</span>
      </div>
      <div ref="tableElement" class="task-table-body">
        <div v-for="(task, index) in taskRows" :key="task.id" class="task-table-row">
          <span class="task-sequence">{{ (currentPage-1)*requestPageSize+index+1 }}</span><span class="task-name"><b :title="task.name">{{ task.name }}</b><small :title="task.taskNo">{{ task.taskNo }}</small></span>
          <span><em class="scene-tag">{{ task.sceneName }}</em></span>
          <span><em class="status-tag" :class="taskStatusClass(task)" :title="isMonitorScene(task.sceneCode) ? monitorStateLabel(task) : listDisplayTask(task).taskStatusDesc">{{ isMonitorScene(task.sceneCode) ? monitorStateLabel(task) : listDisplayTask(task).taskStatusDesc }}</em></span>
          <span class="task-created" :title="formatTime(task.createTime)">{{ formatTime(task.createTime) }}</span>
          <span class="task-handler" :title="handlerName(task)">{{ handlerName(task) }}</span>
          <span class="task-owner"><b>{{ task.deptName }}</b><small v-if="task.assigneeName || task.assigneeId">{{ task.assigneeName || `负责人 #${task.assigneeId}` }}</small></span>
          <span class="task-range">
            <ElPopover v-if="taskRangeGeometries[task.id]" trigger="hover" placement="left" :width="350" :show-after="180" :hide-after="150" :persistent="false" popper-class="task-location-popover"><template #reference><button class="task-range-preview-trigger" :aria-label="`查看${task.name}的位置和坐标`"><TaskRangeThumbnail :geo-json="taskRangeGeometries[task.id]!" /></button></template><template #default><TaskLocationPreview :geo-json="taskRangeGeometries[task.id]" :title="task.name" /></template></ElPopover>
            <i v-else class="range-thumb range-thumb--empty" :title="taskRangePreviewLoading ? '正在读取真实任务范围' : '暂无任务范围'">{{ taskRangePreviewLoading ? '…' : '—' }}</i>
          </span>
          <span><template v-if="isMonitorScene(task.sceneCode)"><TaskWorkflowProgress v-if="monitorStates[task.id] && monitorStates[task.id] !== 'unavailable' && monitorStates[task.id] !== 'error'" :task="monitorProgressTask(task)" compact /><span v-else>{{ monitorStateLabel(task) }}</span></template><TaskWorkflowProgress v-else :task="listDisplayTask(task)" compact /></span>
          <span class="task-actions"><button type="button" @click="openTask(task)">查看</button><button v-if="canDeleteTasks" type="button" class="task-action-delete" :disabled="deleteBusy || taskLoading" title="移入回收站" :aria-label="`删除任务 ${task.name}`" @click="requestDeleteTask(task)">删除</button></span>
        </div>
        <div v-if="taskLoading" class="empty-tasks">正在加载真实任务数据…</div>
        <div v-if="taskError" class="empty-tasks task-load-error">{{ taskError }}</div>
        <div v-else-if="!taskRows.length" class="empty-tasks">当前筛选条件下暂无任务</div>
      </div>
    </section>
    <footer class="task-pagination"><span class="page-record-count">共 <b>{{ taskTotal }}</b> 条记录　每页显示 <b>{{ requestPageSize }}</b> 条</span><div class="page-controls"><button :disabled="currentPage === 1" @click="setPage(currentPage - 1)">‹</button><template v-for="(item, index) in paginationItems" :key="`${item}-${index}`"><span v-if="item === 'ellipsis'">…</span><button v-else :class="{ active: currentPage === item }" @click="setPage(item)">{{ item }}</button></template><button :disabled="currentPage === pageCount" @click="setPage(currentPage + 1)">›</button><label>前往 <input v-model="gotoPage" inputmode="numeric" @keyup.enter="applyGoToPage" @blur="applyGoToPage" /> 页</label></div></footer>
    <StatusConfirmDialog :open="!!deleteTarget" action="delete" subject="任务" :target="deleteTarget ? `${deleteTarget.name}（${deleteTarget.taskNo}）` : ''" description="确认后该任务将移入回收站，可在后台「任务管理」中恢复；若任务已有成果数据，需先清理成果后才能删除。" :busy="deleteBusy" @cancel="cancelDeleteTask" @confirm="confirmDeleteTask" />
  </TaskCenterLayout>
</template>

<style scoped lang="scss">

.task-filters { height: 58px; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)) auto; gap: 10px; align-items: end; padding: 7px 10px; background: linear-gradient(90deg,#04233d,#031a30); border: 1px solid #0c5278; }.task-filters label { display: grid; gap: 4px; color: #7fa7b7; font-size: 14px; }.task-filters select,.task-filters input { height: 29px; padding: 0 8px; color: #bfe3ed; background: #03182d; border: 1px solid #124e70; outline: 0; font-size: 14px; }.search-box { height: 29px; display: flex; align-items: center; gap: 7px; padding: 0 9px; color: #5bd9eb; background: #03182d; border: 1px solid #155a7e; }.search-box input { flex: 1; border: 0; padding: 0; }.filter-action { align-self: end; height: 29px; white-space: nowrap; }
.task-table { margin-top: 6px; border: 1px solid #0b5278; background: #031a30; }.task-table-row { min-height: 61px; display: grid; grid-template-columns: 1.45fr .85fr .65fr 1fr .7fr .9fr 1.35fr 1.05fr; align-items: center; border-bottom: 1px solid #0a405e; }.task-table-row>span { min-width: 0; padding: 6px 8px; color: #8eb4c2; font-size: 14px; }.task-table-head { min-height: 34px; color: #a9cfdb; background: #074166; }.task-name b,.task-name small,.task-owner b,.task-owner small,.task-table-row>span>small { display: block; }.task-name b,.task-owner b { overflow: hidden; color: #d0edf4; font-size: 16px; text-overflow: ellipsis; white-space: nowrap; }.task-name small,.task-owner small,.task-table-row>span>small { margin-top: 4px; color: #557f91; font-size: 12px; }.scene-tag,.status-tag { padding: 4px 6px; color: #70e4f1; background: #07516c; border: 1px solid #0b718c; font-style: normal; font-size: 12px; }.status-tag.done { color: #51eab8; border-color: #16795f; background: #075643; }.status-tag.pending { color: #ffd06c; border-color: #93691b; background: #63470d; }.range-thumb { width: 42px; height: 29px; float: left; margin-right: 5px; background: linear-gradient(145deg,#156c78,#173c4d); border: 1px solid #167492; }.range-thumb--empty { display: grid; place-items: center; color: #5e8ca1; font-style: normal; font-size: 16px; }.workflow-mini { display: flex; align-items: center; gap: 5px; }.workflow-mini i { width: 10px; height: 10px; border: 1px solid #38647a; border-radius: 50%; }.workflow-mini i.done { background: #20d8b0; border-color: #20d8b0; }.workflow-mini i.active { background: #168ff0; border-color: #58baff; box-shadow: 0 0 6px #168ff0; }.task-actions { display: flex; gap: 5px; }.task-actions button { padding: 5px 8px; color: #bdeeff; background: #087dd4; border: 1px solid #259ef0; font-size: 12px; cursor: pointer; }.task-actions button+button { background: #063354; }.empty-tasks { padding: 60px; color: #628ca0; text-align: center; }
.task-pagination { display: flex; justify-content: space-between; align-items: center; padding: 12px 8px; color: #7199aa; font-size: 14px; }.task-pagination button { width: 24px; height: 24px; margin-left: 4px; color: #74a7bb; background: #04213b; border: 1px solid #145170; }.task-pagination button.active { color: white; background: #087ee0; border-color: #25a1f0; }

/* Repository-inspired controls, card rhythm, and readable task records. */
.task-filters { height: 84px; grid-template-columns: repeat(3, minmax(0, 1fr)) 220px minmax(0, 1fr) auto; gap: 14px; align-items: end; padding: 14px 18px; border-color: #0d79b9; border-radius: 5px; background: #071d3de0; box-shadow: inset 0 0 24px #0563aa20; }.task-filters label { gap: 6px; color: #b3d5ef; font-size: 15px; }.task-filters select,.task-filters label>input,.search-box { height: 36px; border-color: #238dd1; border-radius: 4px; font-size: 15px; }.task-filters select,.task-filters label>input { padding-inline: 10px; }.search-box { gap: 9px; padding-inline: 12px; }.search-box input { height: 100%; padding: 0; border: 0; background: transparent; }.task-filters .filter-action { height: 36px; padding-inline: 18px; font-size: 15px; }
.task-table { margin-top: 12px; overflow: hidden; border-color: #1477b2; border-radius: 5px; background: #071d3de0; }.task-table-row { min-height: 72px; grid-template-columns: 1.35fr 1.1fr .65fr .8fr .75fr .75fr 2.05fr 1.1fr; }.task-table-row>span { padding: 8px 10px; color: #b6d4e4; font-size: 15px; }.task-table-head { min-height: 42px; color: #d8efff; background: linear-gradient(90deg, #074b78, #06365f); font-size: 18px; }.task-name b,.task-owner b { font-size: 18px; }.task-name small,.task-owner small,.task-table-row>span>small { font-size: 13px; }.task-created { white-space: nowrap; }.task-range { display: flex; align-items: center; gap: 7px; }.task-range .range-thumb { float: none; flex: 0 0 auto; margin: 0; }.task-range small { margin-top: 0; }.scene-tag,.status-tag { padding: 5px 8px; border-radius: 3px; font-size: 13px; }.scene-tag { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }.flight-association { display: inline-block; white-space: nowrap; }.range-thumb { width: 45px; height: 31px; }.task-actions { gap: 7px; }.task-actions button { padding: 7px 9px; border-radius: 3px; font-size: 13px; }
.workflow-mini { position: relative; min-width: 0; display: grid; align-items: start; gap: 0; padding-top: 2px; }.workflow-step { position: relative; min-width: 0; display: grid; grid-template-rows: 19px auto; justify-items: center; color: #7598ad; }.workflow-step:not(:first-child)::before { content: ""; position: absolute; z-index: 0; top: 8px; right: calc(50% + 8.5px); width: calc(100% - 17px); height: 2px; background: #3c6680; }.workflow-step.done::before { background: #20d8b0; box-shadow: 0 0 5px #20d8b088; }.workflow-step.active::before { background: linear-gradient(90deg, #20d8b0, #239eff); }.workflow-step i { position: relative; z-index: 1; width: 17px; height: 17px; display: grid; place-items: center; border: 2px solid #6589a2; border-radius: 50%; color: #fff; background: #09233d; font-size: 12px; font-style: normal; line-height: 1; }.workflow-step.done i { border-color: #21dbb1; background: #21dbb1; box-shadow: 0 0 7px #21dbb188; }.workflow-step.active i { border-color: #5bc9ff; background: #168ff0; box-shadow: 0 0 8px #168ff0; }.workflow-step small { width: calc(100% - 2px); margin-top: 4px; overflow: hidden; color: inherit; font-size: 12px; line-height: 1.15; text-align: center; text-overflow: ellipsis; white-space: nowrap; }.workflow-step.done small,.workflow-step.active small { color: #d3f3ff; }
.task-pagination { padding: 16px 4px; color: #a9c6db; font-size: 15px; }.task-pagination button { width: 31px; height: 31px; border-radius: 4px; font-size: 14px; }
.task-pagination b { color: #37cbff; }.task-pagination select { min-height: 31px; margin: 0 5px; padding: 0 26px 0 9px; border: 1px solid #28587f; border-radius: 4px; color: #e7f7ff; background: #0b294a; font-size: 14px; }.task-pagination button:disabled { opacity: .4; cursor: not-allowed; }.page-controls { display: flex; align-items: center; }.page-controls label { margin-left: 18px; }.page-controls input { width: 38px; height: 29px; margin: 0 4px; border: 1px solid #2d6693; border-radius: 3px; color: white; background: #0a2949; font-size: 14px; text-align: center; }
.scene-dictionary-error { margin: 8px 2px 0; color: #ffb3a7; font-size: 13px; }

.task-date-filter { width: 220px !important; min-width: 220px; }.task-date-filter.el-date-editor { height: 36px; background: transparent; border: 0; border-radius: 4px; box-shadow: none; }.task-date-filter .el-input__wrapper { min-height: 36px; padding: 0 10px; background: #03182d; border: 1px solid #238dd1; border-radius: 4px; box-shadow: inset 0 0 12px #086ba51c; }.task-date-filter.el-date-editor:hover .el-input__wrapper,.task-date-filter.el-date-editor.is-focus .el-input__wrapper { border-color: #41b7f0; box-shadow: 0 0 0 1px #41b7f044, inset 0 0 12px #086ba51c; }.task-date-filter .el-input__inner,.task-date-filter .el-input__prefix,.task-date-filter .el-input__suffix,.task-date-filter .el-input__icon { color: #bfe3ed; }.task-date-filter .el-input__inner::placeholder { color: #7496a8; }.task-date-filter .el-input__clear { color: #6fa9c0; }.task-date-filter .el-input__clear:hover { color: #63e0f1; }
:global(.task-date-popper.el-picker__popper) { color: #c8ecf7; background: #052540; border: 1px solid #168bbd; border-radius: 5px; box-shadow: 0 10px 30px #00111ee0, inset 0 0 24px #0878b21f; }
:global(.task-date-popper .el-picker-panel) { color: #c8ecf7; background: transparent; }
:global(.task-date-popper .el-picker-panel__content) { margin: 10px 14px; }
:global(.task-date-popper .el-date-picker__header) { margin: 12px; }
:global(.task-date-popper .el-date-picker__header-label),:global(.task-date-popper .el-picker-panel__icon-btn) { color: #d7f7ff; }
:global(.task-date-popper .el-picker-panel__icon-btn:hover),:global(.task-date-popper .el-date-picker__header-label:hover) { color: #4fddfa; }
:global(.task-date-popper .el-date-table th) { color: #70aebe; border-bottom-color: #146184; }
:global(.task-date-popper .el-date-table td),:global(.task-date-popper .el-date-table td.available) { color: #bfe5ef; }
:global(.task-date-popper .el-date-table td.prev-month),:global(.task-date-popper .el-date-table td.next-month) { color: #47788d; }
:global(.task-date-popper .el-date-table td.available:hover) { color: #fff; }
:global(.task-date-popper .el-date-table td.available:hover .el-date-table-cell__text) { background: #0d6d9c; }
:global(.task-date-popper .el-date-table td.today .el-date-table-cell__text) { color: #54e4f7; }
:global(.task-date-popper .el-date-table td.current:not(.disabled) .el-date-table-cell__text) { color: #001a2c; background: #3dd6ed; box-shadow: 0 0 9px #35d9ef99; }
:global(.task-date-popper .el-date-table-cell) { height: 34px; }
:global(.task-date-popper .el-date-table-cell__text) { width: 28px; height: 28px; line-height: 28px; }
:global(.task-date-popper .el-picker__popper-arrow::before) { background: #052540; border-color: #168bbd; }
.task-progress { display: flex; align-items: center; gap: 8px; color: #88adc1; }.task-progress i { width: 10px; height: 10px; border: 1px solid #6589a2; border-radius: 50%; }.task-progress.running i { background: #168ff0; border-color: #5bc9ff; box-shadow: 0 0 7px #168ff0; }.task-progress.done i { background: #21dbb1; border-color: #21dbb1; }.task-progress.pending i { background: #d59a24; border-color: #ffc85a; }.task-progress.failed i { background: #ff6574; border-color: #ff8d99; }.task-progress small { font-size: 13px; }.task-actions button:disabled { opacity: .45; cursor: not-allowed; }
@media (max-height: 820px) { .task-table-row { min-height: 51px; }.task-filters { height: auto; } }
/* Tables keep their data columns readable; horizontal overflow belongs to the table, not the page. */
.task-table { overflow: auto; }
.task-table-row { min-width: 1000px; }
@media (max-width: 1180px) {
  .task-filters { height: auto; grid-template-columns: repeat(3, minmax(0,1fr)); align-items: end; }.task-filters .search-box { grid-column: span 3; }
  .task-pagination { gap: 10px; flex-wrap: wrap; }.page-controls { flex-wrap: wrap; }
}

/* TaskCenterLayout light, compact list treatment. */




.task-filters { height: auto; grid-template-columns: 1.35fr repeat(4, minmax(150px, 1fr)); gap: 12px; padding: 14px 16px; background: #fff; border: 1px solid #e1e7ed; border-radius: 6px; box-shadow: 0 2px 10px #2449690a; }
.task-filters label { color: #65788b; font-size: 12px; }
.task-filters select, .task-filters input, .search-box { height: 34px; color: #32485e; background: #fff; border-color: #d8e0e7; border-radius: 4px; font-size: 12px; }
.task-filters select { color-scheme: light; }
.task-filters select option { color: #32485e; background: #fff; }
.task-filters select:not(:disabled):hover,
.task-filters select:not(:disabled):focus-visible {
  color: #fff !important;
  background-color: #176f9f !important;
  border-color: #2aa9df !important;
}
.search-box { box-sizing: border-box; color: #7e91a4; transition: border-color .18s ease, box-shadow .18s ease; }
.search-box:focus-within { border-color: #329bd0; box-shadow: 0 0 0 2px #329bd01c; }
.search-box__icon { position: relative; width: 13px; height: 13px; flex: 0 0 13px; box-sizing: border-box; border: 1.5px solid #7e91a4; border-radius: 50%; }
.search-box__icon::after { content: ''; position: absolute; right: -4px; bottom: -2px; width: 5px; height: 1.5px; border-radius: 2px; background: #7e91a4; transform: rotate(45deg); transform-origin: left center; }
.search-box input { min-width: 0; width: 100%; box-sizing: border-box; outline: 0; }
.search-box input::placeholder { color: #8999a8; transition: opacity .15s ease; }
.search-box input:focus::placeholder { opacity: 0; }
.department-filter { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
/* 一级部门由登录身份确定且不显示，筛选栏只保留二级部门下拉。 */
.department-filter--single { grid-template-columns: minmax(0, 1fr); }
.department-filter select { min-width: 0; width: 100%; }
.task-table { margin-top: 14px; border-color: #dfe6ec; background: #fff; border-radius: 6px; box-shadow: 0 2px 10px #2449690a; }
.task-table-row { min-height: 62px; border-bottom-color: #edf1f4; }
.task-table-row > span { color: #5f7184; font-size: 12px; }
.task-table-head { min-height: 40px; color: #526579; background: #f5f8fa; }
.task-name b, .task-owner b { color: #32485e; font-size: 15px; }
.task-name small, .task-owner small, .task-table-row > span > small { color: #99a6b2; font-size: 12px; }
.scene-tag { color: #397cae; background: #edf6fc; border-color: #c6e1f3; }
.status-tag { max-width: 100%; box-sizing: border-box; display: inline-block; color: #367eb5; background: #edf6fc; border-color: #c6e1f3; line-height: 1.4; white-space: normal; overflow-wrap: anywhere; }
.task-table-row > span:nth-child(4) { min-width: 0; overflow: hidden; white-space: normal; }
.status-tag.done { color: #258965; background: #eaf7f1; border-color: #bfe7d7; }
.status-tag.pending { color: #b4772d; background: #fff6e8; border-color: #f0d6ad; }
.task-actions button { color: #277ebd; background: #fff; border-color: #bcd8eb; border-radius: 4px; }
.task-actions button:hover { color: #fff; background: #2789cf; border-color: #2789cf; }
.task-pagination { color: #758699; }
.task-pagination b { color: #2c85c6; }
.task-pagination button { color: #617488; background: #fff; border-color: #d6dfe7; }
.task-pagination button.active { color: #fff; background: #318ed3; border-color: #318ed3; }
.page-controls input { color: #344a60; background: #fff; border-color: #d6dfe7; }
.empty-tasks { color: #95a2af; }
.scene-dictionary-error { color: #b75a5a; }





@media (max-width: 1320px) {
  .task-filters { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.task-list-page .search-box{min-width:0;overflow:hidden;height:34px;border:1px solid #d8e0e7;background:#fff;align-items:center}.task-list-page .search-box input{height:100%;min-width:0;flex:1;align-self:stretch;background:transparent;border:0;border-radius:0;padding:0;box-shadow:none}

.task-list-page .task-filters :deep(.filter-actions){grid-column:auto}
</style>

<style scoped>
.task-list-page :deep(.task-center-content){display:flex;flex-direction:column;overflow:hidden}
.task-list-page :deep(.content-heading){min-height:64px;flex:none;padding-inline:20px}
.task-list-page :deep(.content-body){display:flex;flex:1;min-height:0;flex-direction:column;padding:12px 18px}
.task-filters{flex:none;gap:8px;padding:10px 12px}
.task-table{display:flex;flex-direction:column;flex:1;min-height:0;margin-top:10px;overflow:auto}
.task-table-row{flex:1;min-height:48px;max-height:62px}
.task-list-page .task-table-row>span{padding:2px 8px}
.task-table-row{box-sizing:border-box}
.task-table-row>span{overflow:hidden}
.task-owner small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.status-tag{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.task-table-head{flex:none;min-height:36px;height:36px}
.task-table-head>span{font-size:14px;line-height:1.2}
.task-pagination{flex:none;padding:8px 0;gap:8px}
@media(max-height:740px){.task-list-page :deep(.content-heading){min-height:54px}.task-list-page :deep(.content-body){padding-block:8px}.task-filters{padding-block:7px}.task-table-row:not(.task-table-head){min-height:43px}.task-pagination{padding-block:5px}}
.task-list-page .search-box{min-width:0;overflow:hidden;height:34px;border:1px solid #d8e0e7;background:#fff;align-items:center}.task-list-page .search-box input{height:100%;min-width:0;flex:1;align-self:stretch;background:transparent;border:0;border-radius:0;padding:0;box-shadow:none}
</style>

<style scoped>
/* 注意：任务表格的列宽与表头布局以 src/styles/system/_tasks.scss 为准。
   那里的选择器带 #app 前缀（ID 级特异性），会压过本文件的 `.task-list-page ...` 规则，
   所以不要在这里改 grid-template-columns，改了也不会生效。 */
.task-list-page .task-filters{grid-template-columns:minmax(130px,1.1fr) minmax(100px,.9fr) minmax(90px,.8fr) minmax(170px,1.4fr) minmax(100px,.9fr) minmax(76px,.65fr)}
.task-list-page .task-filters select{min-width:0;width:100%}
#app .task-list-page .task-table{display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden}
#app .task-list-page .task-table-body{flex:1;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
/* 九列：名称/场景/单位按内容弹性，状态/处理人/时间/范围/操作给足最小宽，进度拿走剩余空间。 */
.task-list-page .task-table-head{flex:0 0 36px;height:36px;min-height:36px;max-height:36px}
.task-list-page .task-table-row>span{padding:4px 5px;font-size:12px;line-height:16px;white-space:normal;overflow-wrap:anywhere}
.task-list-page .task-name b,.task-list-page .task-owner b{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:normal;font-size:14px;line-height:18px}
.task-list-page .task-name small,.task-list-page .task-owner small{font-size:12px;line-height:16px;margin-top:2px}
.task-list-page .task-handler{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;color:#327bac}
.task-list-page .status-tag,.task-list-page .scene-tag{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;max-width:100%;overflow:hidden;white-space:normal;overflow-wrap:anywhere;text-overflow:clip;font-size:12px;line-height:16px;padding:3px 4px}
.task-list-page .task-actions button{padding:4px 5px;font-size:12px;white-space:nowrap}
.task-list-page .task-created{font-size:12px;line-height:16px}
.task-list-page .task-table-head>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.task-list-page .task-table-row>span:nth-child(4){white-space:normal}
@media(max-width:1100px){.task-list-page .task-filters{grid-template-columns:repeat(3,minmax(0,1fr))}.task-list-page .task-filters .search-box{grid-column:auto}}
</style>

<style scoped>.task-range-preview-trigger{padding:0;border:0;background:transparent;cursor:zoom-in}.task-sequence{font-variant-numeric:tabular-nums;text-align:center}</style>
