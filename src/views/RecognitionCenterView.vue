<script setup lang="ts">
import SidebarCollapseButton from '@/components/SidebarCollapseButton.vue'
import SidebarSubmenu from '@/components/SidebarSubmenu.vue'
import { useSidebarCollapse } from '@/composables/useSidebarCollapse'
import '@/styles/collapsible-sidebar.css'
const sidebarCollapsed=useSidebarCollapse()
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Cpu, DocumentChecked, Files, MapLocation } from '@element-plus/icons-vue'
import SpotIdentificationPanel from '@/workspace-components/spot-identification/SpotIdentificationPanel.vue'
import GeneralSpotReviewPanel from '@/workspace-components/spot-identification/GeneralSpotReviewPanel.vue'
import FlightTaskReviewPanel from '@/workspace-components/spot-identification/FlightTaskReviewPanel.vue'
import AlgorithmRepositoryView from '@/views/AlgorithmRepositoryView.vue'
import DataResultsView from '@/views/DataResultsView.vue'
import GeographicTopicsView from '@/views/GeographicTopicsView.vue'
import LandSupervisionTopicView from '@/views/LandSupervisionTopicView.vue'
import LandRecognitionView from '@/views/LandRecognitionView.vue'
import SupplyMonitorTopic from '@/views/SupplyMonitorTopic.vue'
import SceneTaskMapView from '@/views/SceneTaskMapView.vue'
import ForestryScopeView from '@/views/ForestryScopeView.vue'
import EngineeringFacilitiesOverview from '@/views/EngineeringFacilitiesOverview.vue'
import EngineeringFacilitiesDashboard from '@/views/EngineeringFacilitiesDashboard.vue'
import EngineeringFacilityLedger from '@/views/EngineeringFacilityLedger.vue'
import { isAgricultureTopicDepartment, isNaturalResourcesTopicDepartment, isLandSupervisionTopic, resolveLandSceneCode } from '@/utils/topic-access'
import { type LandSceneCode } from '@/types/land-supervision'
import { getGovernanceTaskPage, toPatrolTask, type GovernanceTask } from '@/api/governance-task'
import { getBizSceneList } from '@/api/scene'
import type { PortalTask, WorkspaceNodeConfig } from '@/types'
import { useUserStore } from '@/stores/user'
import { FACILITIES_TOPIC_ID, useGeographicTopicsStore } from '@/stores/geographic-topics'

type RecognitionMode = 'spots' | 'algorithms' | 'data' | 'topics'
type DataTab = 'collection' | 'recognition'
type RecognitionAnalysisMode = 'flight' | 'scene' | 'task-review'

const route = useRoute()
const router = useRouter()
const user = useUserStore()
const topicStore = useGeographicTopicsStore()
const topicsExpanded = ref(true)
const enabledSceneCodes = ref<Set<string>>()
const sceneStatusLoading = ref(false), sceneStatusError = ref('')
let sceneStatusVersion = 0
const naturalSceneTopicIds = new Set(['ILLEGAL_LAND_EARLY_WARN','STOCK_ILLEGAL_LAND_RECTIFY','LAND_RECLAMATION_SUPERVISE','LAND_SUPPLY_POST_SUPERVISE','FOREST_LAW_ENFORCE'])
const visibleTopics = computed(() => topicStore.topics.filter(item => !naturalSceneTopicIds.has(item.id) || enabledSceneCodes.value?.has(item.id)))
const selectedTopic = computed(() => {
  const requested = resolveLandSceneCode(route.query.topic) || route.query.topic
  return requested ? visibleTopics.value.find(item => item.id === requested) : visibleTopics.value[0]
})
const canUseTopics = computed(()=>(isAgricultureTopicDepartment(user)||isNaturalResourcesTopicDepartment(user))&&user.hasPermission('special-analysis'))
const mapTopic=computed(()=>selectedTopic.value?.id===FACILITIES_TOPIC_ID?{...selectedTopic.value,name:'工程设施地图'}:selectedTopic.value)
const facilityPage = computed(()=>route.query.view==='map'?'map':route.query.view==='ledger'?'ledger':'overview')
const isMonitorTopic = (id:string) => id === 'LAND_RECLAMATION_SUPERVISE' || id === 'LAND_SUPPLY_POST_SUPERVISE'
const isSceneMapTopic = (id:string) => id === 'FOREST_LAW_ENFORCE' || isMonitorTopic(id)
const recognitionModes: RecognitionMode[] = ['algorithms', 'spots', 'data', 'topics']
const recognitionNavItems = computed(() => [
  { key: 'spots' as const, icon: DocumentChecked, label: '任务研判', permission: 'smart-recognition' as const },
  { key: 'algorithms' as const, icon: Cpu, label: '算法分析', permission: 'algorithm-analysis' as const },
  ...(canUseTopics.value?[{key:'topics' as const,icon:MapLocation,label:'专题分析',permission:'special-analysis' as const}]:[]),
  { key: 'data' as const, icon: Files, label: '数据管理', permission: 'data-management' as const },
].filter((item) => user.hasPermission(item.permission)))
const dataNavItems: Array<{ key: DataTab; label: string; disabled?: boolean }> = [
  { key: 'collection', label: '采集数据' },
  { key: 'recognition', label: '识别成果', disabled: true },
]
const mode = computed<RecognitionMode>(() => recognitionModes.includes(route.params.tab as RecognitionMode) ? route.params.tab as RecognitionMode : 'spots')
watch([mode,()=>user.activeDeptId,()=>user.currentUser?.id,()=>user.organizationId,canUseTopics],async([current,deptId,, ,allowed])=>{
  const request=++sceneStatusVersion
  enabledSceneCodes.value=undefined;sceneStatusError.value='';sceneStatusLoading.value=false
  if(current!=='topics'||!allowed||!isNaturalResourcesTopicDepartment(user))return
  sceneStatusLoading.value=true
  try{
    const scenes=await getBizSceneList({deptId,status:1})
    if(request===sceneStatusVersion)enabledSceneCodes.value=new Set(scenes.filter(scene=>scene.status===1).map(scene=>scene.sceneCode))
  }catch(reason){if(request===sceneStatusVersion)sceneStatusError.value=reason instanceof Error?reason.message:'场景状态读取失败'}
  finally{if(request===sceneStatusVersion)sceneStatusLoading.value=false}
},{immediate:true})
const recognitionAnalysisItems = [
  { key: 'flight' as const, label: 'AI线索发现', disabled: false },
  { key: 'scene' as const, label: '场景异常识别', disabled: false },
  { key: 'task-review' as const, label: '核查任务研判', disabled: false },
]
const firstRecognitionMode: RecognitionAnalysisMode = 'flight'
function recognitionModeFromRoute(): RecognitionAnalysisMode {
  const rawQueryMode = typeof route.query.analysis === 'string' ? route.query.analysis : ''
  const queryMode = rawQueryMode === 'general' ? 'task-review' : rawQueryMode
  return recognitionAnalysisItems.find((item) => item.key === queryMode && !item.disabled)?.key || firstRecognitionMode
}
// 兼容主分支已有的 analysis 链接；新版专题导航使用独立的 dataTab 参数。
const activeDataTab = computed<DataTab>(() => dataNavItems.find(item => item.key === (route.query.dataTab ?? route.query.analysis) && !item.disabled)?.key || 'collection')
const activeRecognitionMode = ref<RecognitionAnalysisMode>(recognitionModeFromRoute())
const governanceTasks = ref<GovernanceTask[]>([])
const tasks = ref<PortalTask[]>([])
const selectedId = ref('')
const loading = ref(false)
const error = ref('')
let taskLoadVersion = 0
const selected = computed(() => tasks.value.find(item => item.id === selectedId.value))
const spotNode: WorkspaceNodeConfig = { key: 'spot-identification', name: '图斑识别', shortName: '图斑识别', order: 3, module: 'governance' }
async function loadTasks() {
  const request = ++taskLoadVersion
  const deptId = user.activeDeptId
  loading.value = true
  error.value = ''
  try {
    const first = await getGovernanceTaskPage({ pageNum: 1, pageSize: 100, deptId })
    const allTasks = [...first.records]
    const actualPageSize = Math.max(1, first.records.length || first.pageSize || 100)
    const pageCount = Math.ceil(first.total / actualPageSize)
    for (let pageNum = 2; pageNum <= pageCount; pageNum += 1) {
      const page = await getGovernanceTaskPage({ pageNum, pageSize: 100, deptId })
      allTasks.push(...page.records)
    }
    if (request !== taskLoadVersion || deptId !== user.activeDeptId) return
    governanceTasks.value = allTasks
    tasks.value = allTasks.map((item) => toPatrolTask(item))
    if (!tasks.value.some((task) => task.id === selectedId.value)) selectedId.value = tasks.value[0]?.id || ''
  } catch (e) {
    if (request !== taskLoadVersion) return
    governanceTasks.value = []
    tasks.value = []
    selectedId.value = ''
    error.value = e instanceof Error ? e.message : '任务列表加载失败'
  } finally {
    if (request === taskLoadVersion) loading.value = false
  }
}
function setMode(nextMode: RecognitionMode) {
  if(nextMode==='topics'){
    if(!canUseTopics.value)return
    if(mode.value==='topics'){topicsExpanded.value=!topicsExpanded.value;return}
    if(selectedTopic.value)selectTopic(selectedTopic.value.id);else void router.push({name:'recognition',params:{tab:'topics'}});return
  }
  if(mode.value!==nextMode)void router.push({name:'recognition',params:{tab:nextMode}})
}
function setDataTab(tab: DataTab) {
  if(!dataNavItems.some(item=>item.key===tab&&!item.disabled))return
  void router.push({name:'recognition',params:{tab:'data'},query:{dataTab:tab}})
}
function selectTopic(id: string, view:'overview'|'map'|'ledger'='overview') {
  if(!canUseTopics.value)return
  topicsExpanded.value=true
  void router.push({name:'recognition',params:{tab:'topics'},query:{topic:id,...(id===FACILITIES_TOPIC_ID?{view}: {})}})
}
function selectLandPage(id:string, recognition=false){
  void router.push({name:'recognition',params:{tab:'topics'},query:{topic:id,...(recognition?{view:'recognition'}:{})}})
}
watch(() => route.query.topic, () => { if (mode.value === 'topics') topicsExpanded.value = true })
watch(() => user.activeDeptId, () => {
  if(mode.value==='topics')void router.replace(canUseTopics.value?{name:'recognition',params:{tab:'topics'}}:{name:'recognition',params:{tab:'data'}})
})
function setRecognitionMode(nextMode: RecognitionAnalysisMode) {
  const target = recognitionAnalysisItems.find((item) => item.key === nextMode)
  if (!target || target.disabled) return
  activeRecognitionMode.value = nextMode
  if (mode.value === 'spots' && route.query.analysis !== nextMode) {
    void router.push({
      name: 'recognition',
      params: { tab: 'spots' },
      query: { ...route.query, analysis: nextMode },
    })
  }
}
watch([mode, () => route.query.analysis], ([nextMode]) => {
  if (nextMode === 'spots') {
    const resolved = recognitionModeFromRoute()
    activeRecognitionMode.value = resolved
    if (route.query.analysis !== resolved) void router.replace({ name: 'recognition', params: { tab: 'spots' }, query: { ...route.query, analysis: resolved } })
  }
}, { immediate: true })
watch([mode, () => route.query.view, () => selectedTopic.value?.id, () => user.activeDeptId], ([next, view, topic]) => {
  if (next === 'spots' || (next === 'topics' && view === 'recognition' && topic && isSceneMapTopic(topic))) void loadTasks()
}, {immediate:true})
</script>
<template>
  <div class="recognition-page" :data-map-labels="mode==='topics'?'layer':undefined">
    <main :style="sidebarCollapsed?{gridTemplateColumns:'64px minmax(0,1fr)'}:undefined">
      <aside class="app-sidebar" :class="{'is-collapsed':sidebarCollapsed}">
        <nav>
          <template v-for="item in recognitionNavItems" :key="item.key">
            <div v-if="item.key==='topics'" class="topic-menu-row topic-primary-row">
              <button title="专题分析" aria-label="专题分析" class="topic-primary-button sidebar-nav-button" :class="{active:mode==='topics'}" :aria-expanded="mode==='topics'&&topicsExpanded" @click="setMode('topics')"><i aria-hidden="true"><MapLocation /></i><span><b>专题分析</b></span><em>›</em></button>
            </div>
            <button v-else :title="item.label" :aria-label="item.label" class="primary-nav-button sidebar-nav-button" :class="{ active: mode === item.key }" @click="setMode(item.key)"><i aria-hidden="true">
                <component :is="item.icon" />
              </i><span><b>{{ item.label }}</b></span><em>›</em></button>
            <SidebarSubmenu v-if="item.key==='topics'&&mode==='topics'&&topicsExpanded" :collapsed="sidebarCollapsed"><div class="recognition-task-submenu topic-root-menu" aria-label="专题分析目录">
              <template v-for="topic in visibleTopics" :key="topic.id">
                <button class="task-button" :class="{selected:selectedTopic?.id===topic.id,'land-topic-button':isLandSupervisionTopic(topic.id)||isSceneMapTopic(topic.id)}" :title="topic.name" :aria-label="topic.name" :aria-current="selectedTopic?.id===topic.id&&topic.id!==FACILITIES_TOPIC_ID?'page':undefined" @click="selectTopic(topic.id)"><b>{{ topic.name }}</b></button>
                <div v-if="topic.id===FACILITIES_TOPIC_ID&&selectedTopic?.id===topic.id" class="topic-scene-menu facility-submenu" aria-label="工程设施管理">
                  <button :class="{selected:facilityPage==='overview'}" :aria-current="facilityPage==='overview'?'page':undefined" @click="selectTopic(topic.id,'overview')">工程设施总览</button>
                  <button :class="{selected:facilityPage==='map'}" :aria-current="facilityPage==='map'?'page':undefined" @click="selectTopic(topic.id,'map')">工程设施地图</button>
                  <button :class="{selected:facilityPage==='ledger'}" :aria-current="facilityPage==='ledger'?'page':undefined" @click="selectTopic(topic.id,'ledger')">设施台账</button>
                </div>
                <div v-if="(isLandSupervisionTopic(topic.id)||isSceneMapTopic(topic.id))&&selectedTopic?.id===topic.id" class="topic-scene-menu" aria-label="专题页面">
                  <button :class="{selected:route.query.view!=='recognition'&&route.query.view!=='objects'}" @click="selectLandPage(topic.id)">专题总览</button>
                  <button v-if="topic.id==='FOREST_LAW_ENFORCE'" :class="{selected:route.query.view==='objects'}" @click="router.push({name:'recognition',params:{tab:'topics'},query:{topic:topic.id,view:'objects'}})">监管对象</button>
                  <button :class="{selected:route.query.view==='recognition'}" @click="selectLandPage(topic.id,true)">分析管理</button>
                </div>
              </template>
            </div></SidebarSubmenu>
            <SidebarSubmenu v-if="item.key === 'spots' && mode === 'spots'" :collapsed="sidebarCollapsed"><div
              class="recognition-task-submenu recognition-analysis-submenu">
              <button v-for="analysis in recognitionAnalysisItems" :key="analysis.key" class="task-button"
                :class="{ selected: activeRecognitionMode === analysis.key, unavailable: analysis.disabled }"
                :disabled="analysis.disabled" @click="setRecognitionMode(analysis.key)"><b>{{ analysis.label
                  }}</b></button>
            </div></SidebarSubmenu>
            <SidebarSubmenu v-if="item.key === 'data' && mode === 'data'" :collapsed="sidebarCollapsed"><div
              class="recognition-task-submenu recognition-data-submenu">
              <button v-for="tab in dataNavItems" :key="tab.key" class="task-button" :class="{selected:activeDataTab===tab.key,unavailable:tab.disabled}" :disabled="tab.disabled" @click="setDataTab(tab.key)"><b>{{ tab.label }}</b></button>
            </div></SidebarSubmenu>
          </template>
        </nav>
      <SidebarCollapseButton/></aside>
      <section class="recognition-content">
        <SpotIdentificationPanel v-if="mode === 'spots' && activeRecognitionMode === 'scene'" :task="selected"
          :tasks="governanceTasks" :selected-task-id="selectedId" :task-loading="loading" :task-error="error"
          :scene-name="selected?.sceneId" :node="spotNode" @select-task="selectedId = $event" />
        <GeneralSpotReviewPanel v-else-if="mode === 'spots' && activeRecognitionMode === 'task-review'" />
        <FlightTaskReviewPanel v-else-if="mode === 'spots' && activeRecognitionMode === 'flight'" />
        <AlgorithmRepositoryView v-else-if="mode === 'algorithms'" embedded />
        <EngineeringFacilitiesDashboard v-else-if="mode==='topics'&&canUseTopics&&selectedTopic&&selectedTopic.id===FACILITIES_TOPIC_ID&&facilityPage==='overview'" />
        <EngineeringFacilitiesOverview v-else-if="mode==='topics'&&canUseTopics&&selectedTopic&&selectedTopic.id===FACILITIES_TOPIC_ID&&facilityPage==='map'" />
        <EngineeringFacilityLedger v-else-if="mode==='topics'&&canUseTopics&&selectedTopic&&selectedTopic.id===FACILITIES_TOPIC_ID&&facilityPage==='ledger'" />
        <SupplyMonitorTopic v-else-if="mode==='topics'&&canUseTopics&&selectedTopic&&isMonitorTopic(selectedTopic.id)&&route.query.view==='monitor'" :key="`monitor:${user.activeDeptId}:${selectedTopic.id}`" :scene-code="selectedTopic.id as 'LAND_RECLAMATION_SUPERVISE' | 'LAND_SUPPLY_POST_SUPERVISE'" @back="selectLandPage(selectedTopic.id)" />
        <SpotIdentificationPanel v-else-if="mode==='topics'&&canUseTopics&&selectedTopic&&isSceneMapTopic(selectedTopic.id)&&route.query.view==='recognition'" :key="`scene-spots:${user.activeDeptId}:${selectedTopic.id}`" :scoped-scene-code="selectedTopic.id" :tasks="governanceTasks.filter(task => task.sceneCode === selectedTopic?.id)" :task-loading="loading" :task-error="error" />
        <ForestryScopeView v-else-if="mode==='topics'&&canUseTopics&&selectedTopic?.id==='FOREST_LAW_ENFORCE'&&route.query.view==='objects'" :key="`forest-scopes:${user.activeDeptId}`" />
        <SceneTaskMapView v-else-if="mode==='topics'&&canUseTopics&&selectedTopic&&isSceneMapTopic(selectedTopic.id)" :key="`${user.activeDeptId}:${selectedTopic.id}`" :scene-code="selectedTopic.id" @monitor="router.push({name:'recognition',params:{tab:'topics'},query:{topic:selectedTopic.id,view:'monitor'}})" />
        <LandRecognitionView v-else-if="mode==='topics'&&canUseTopics&&selectedTopic&&isLandSupervisionTopic(selectedTopic.id)&&route.query.view==='recognition'" :key="`recognition:${user.activeDeptId}:${selectedTopic.id}`" :scene-code="selectedTopic.id as LandSceneCode" />
        <LandSupervisionTopicView v-else-if="mode==='topics'&&canUseTopics&&selectedTopic&&isLandSupervisionTopic(selectedTopic.id)" :key="`${user.activeDeptId}:${selectedTopic.id}`" :scene-code="selectedTopic.id as LandSceneCode" />
        <GeographicTopicsView v-else-if="mode==='topics'&&canUseTopics&&mapTopic" :topic="mapTopic" />
        <div v-else-if="mode==='topics'&&canUseTopics" class="topic-status" role="status">{{ sceneStatusLoading ? '正在读取场景状态…' : sceneStatusError ? `场景状态读取失败：${sceneStatusError}，请稍后重新进入专题分析。` : '当前专题未启用或不可用。' }}</div>
        <DataResultsView v-else embedded :active-tab="activeDataTab" />
      </section>
    </main>
  </div>
</template>
<style scoped lang="scss">
.topic-status{padding:24px;color:#a9c9d8;font-size:14px}
.topic-primary-button{min-width:0}.facility-submenu{margin-left:12px}

.topic-menu-row {
  display: grid;
  grid-template-columns: minmax(0,1fr);
  align-items: center;
  gap: 0;
  min-width: 0
}

.topic-primary-row>.topic-primary-button{grid-area:1 / 1}

.topic-scene-menu {
  display: grid;
  gap: 4px;
  min-width: 0;
  margin: 5px 0 8px 14px;
  padding-left: 9px;
  border-left: 1px solid #276079
}

.topic-scene-menu button {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 8px 7px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: #9ec3d3;
  text-align: left;
  font: inherit;
  font-size: 12px;
  cursor: pointer
}

.topic-scene-menu button:hover {
  background: #15445d;
  color: #fff
}

.topic-scene-menu button.selected {
  color: #8eeeff;
  background: #0b3952;
  border-color: #20637f
}















.recognition-page {
  width: 100%;
  height: 100dvh;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #e8eef3
}

.recognition-page main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr)
}

.recognition-page aside {
  min-height: 0;
  overflow: auto;
  padding: 15px 12px;
  background: linear-gradient(180deg, #06243e 0%, #031c33 100%);
  color: #d8edf4;
  border-right: 1px solid #0b4969;
  box-shadow: inset -1px 0 #021426
}

.recognition-page aside nav {
  display: grid;
  gap: 9px
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button) {
  position: relative;
  z-index: 1;
  width: 100%;
  min-height: 52px;
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) 12px;
  align-items: center;
  gap: 10px;
  padding: 8px 9px;
  border: 1px solid transparent;
  border-radius: 4px;
  color: #abc6d3;
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: border-color .18s, background .18s, box-shadow .18s, color .18s
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button)::after {
  position: absolute;
  right: 10px;
  bottom: -5px;
  left: 10px;
  border-bottom: 1px solid #0d3d59;
  content: ''
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button):hover {
  color: #eafaff;
  background: #0a2d48
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button)>i {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  color: #61bfd6;
  background: #093b57;
  border: 1px solid #0c5776;
  border-radius: 5px;
  font-style: normal;
  font-size: 19px
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button) span,
.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button) b {
  display: block;
  min-width: 0
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button) b {
  overflow: hidden;
  color: inherit;
  font-size: 17px;
  text-overflow: ellipsis;
  white-space: nowrap
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button)>em {
  display: grid;
  place-items: center;
  line-height: 1;
  color: #668fa1;
  font-size: 22px;
  font-style: normal;
  opacity: 1;
  transition: color .18s ease
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button).active {
  color: #fff;
  border-color: #1686a8;
  background: #082f4c;
  box-shadow: none
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button).active::before {
  display: none
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button).active>i {
  color: #e8fdff;
  background: #075a78;
  border-color: #1686a8
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button).active>em {
  color: #48d9eb
}

.recognition-task-submenu {
  display: grid;
  gap: 4px;
  margin: 2px 3px 1px 17px;
  padding: 7px 0 5px 10px;
  border-left: 1px solid #15516c
}

.recognition-task-submenu>small {
  margin: 0 0 4px;
  color: #7fa8b8;
  font-size: 12px;
  font-weight: 600
}

.recognition-page aside .recognition-task-submenu .task-button {
  min-height: 36px;
  display: block;
  margin: 0;
  padding: 7px 8px;
  color: #8fadb9;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 4px;
  cursor: pointer;
  text-align: left;
  font-size: 14px;
  font-weight: 500
}

.recognition-page aside .recognition-task-submenu .task-button:hover {
  color: #fff;
  background: #0a304b
}

.recognition-page aside .recognition-task-submenu .task-button.selected {
  color: #fff;
  border-color: #1686a8;
  background: #082f4c;
  box-shadow: none
}

.task-button b,
.task-button span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap
}

.task-button b::before {
  margin-right: 6px;
  content: '•';
  color: #22d4ee
}

.task-button span {
  margin-top: 3px;
  color: #678b9a;
  font-size: 12px
}

.recognition-page aside .recognition-task-submenu p {
  margin: 0;
  padding: 6px 2px;
  color: #ffb7b7;
  font-size: 12px
}

.recognition-content {
  min-width: 0;
  min-height: 0;
  overflow: hidden
}

.recognition-content>:deep(.governance-page),
.recognition-content>:deep(.algorithm-page),
.recognition-content>:deep(.results-page) {
  height: 100%;
  min-height: 0
}

.empty {
  height: 100%;
  display: grid;
  place-items: center;
  color: #6c8596;
  background: #f5f8fa
}

@media(max-width:1200px) {
  .recognition-page main {
    grid-template-columns: 250px minmax(0, 1fr)
  }

  .recognition-page aside {
    padding: 12px 8px
  }

  .recognition-page aside nav :is(.primary-nav-button,.topic-primary-button) {
    grid-template-columns: 34px minmax(0, 1fr) 9px;
    gap: 7px
  }
}

.recognition-page aside {
  overflow-x: hidden
}

.recognition-page aside nav,
.recognition-task-submenu {
  min-width: 0
}

.recognition-page aside .recognition-task-submenu .task-button {
  width: 100%;
  min-width: 0;
  box-sizing: border-box
}

.task-button b {
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
  line-height: 1.45
}

.task-button span {
  max-width: 100%
}

.recognition-data-submenu {
  padding-top: 4px
}

.recognition-page aside .recognition-data-submenu .task-button {
  min-height: 32px
}

.recognition-data-submenu .task-button b::before {
  content: '•'
}

.recognition-page aside .recognition-data-submenu .task-button.unavailable {
  color: #577889;
  cursor: not-allowed;
  opacity: .58
}

.recognition-page aside .recognition-data-submenu .task-button.unavailable:hover {
  color: #577889;
  background: transparent
}

.recognition-analysis-submenu {
  padding-top: 5px
}

.recognition-page aside .recognition-analysis-submenu .task-button {
  min-height: 38px
}

.recognition-page aside .recognition-analysis-submenu .task-button.unavailable {
  color: #577889;
  cursor: not-allowed;
  opacity: .58
}

.recognition-page aside .recognition-analysis-submenu .task-button.unavailable:hover {
  color: #577889;
  background: transparent
}

.recognition-analysis-submenu .task-button span {
  padding-left: 13px
}

.recognition-analysis-submenu .task-button b::before {
  content: '•'
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button)>i {
  color: #9bd7e9;
  background: linear-gradient(145deg, #114762, #0b354e);
  border-color: #226682;
  border-radius: 8px;
  box-shadow: inset 0 1px #ffffff12;
  transition: background .18s, border-color .18s, color .18s;
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button)>i svg {
  width: 19px;
  height: 19px;
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button):hover>i {
  color: #e9faff;
  background: linear-gradient(145deg, #17607e, #0d4462);
  border-color: #4aacc8;
}

.recognition-page aside nav :is(.primary-nav-button,.topic-primary-button).active>i {
  color: #fff;
  background: linear-gradient(145deg, #1685a6, #0e617f);
  border-color: #63cae2;
}
</style>
