<script setup lang="ts">
import { useFillPage } from '@/composables/useFillPage'
import MapBackgroundControl from '@/components/collection/CollectionBasemapControl.vue'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import LandOverviewFrame from '@/components/land-supervision/LandOverviewFrame.vue'
import { ArrowLeft, ArrowRight, Upload, Refresh, Location, Delete, Plus, MapLocation } from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import { drawForestryScope, listForestryScopes, getForestryScope, deleteForestryScope, type ForestryScope } from '@/api/forestry-scopes'
import type { LandGeometry, LandTopicObject } from '@/types/land-supervision'
import LandSceneMap from '@/components/land-supervision/LandSceneMap.vue'
import LandShpUploadDialog from '@/components/land-supervision/LandShpUploadDialog.vue'
import NavigationQrDialog from '@/workspace-components/spot-identification/NavigationQrDialog.vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import { geometryLocation } from '@/utils/geometry-location'
import '@/styles/land-supervision.scss'

const user=useUserStore(),rows=shallowRef<ForestryScope[]>([]),selected=ref<ForestryScope>(),checked=ref<string[]>([])
const mapPanel = ref<HTMLElement>()
const listClosed = ref(false)
const propertiesClosed = ref(false)
const narrow = ref(false)
watch(mapPanel, (panel, _, onCleanup) => {
  if (!panel) return
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return
    narrow.value = entry.contentRect.width < 660
  })
  observer.observe(panel)
  onCleanup(() => observer.disconnect())
})
// 窄屏只展开一侧，优先保留正在查看或绘制的对象。
watch(narrow, value => {
  if (!value || listClosed.value || propertiesClosed.value) return
  if (selected.value || drawing.value || draft.value) listClosed.value = true
  else propertiesClosed.value = true
})
watch(propertiesClosed, closed => {
  if (narrow.value && !closed) listClosed.value = true
})
function toggleList() {
  listClosed.value = !listClosed.value
  if (narrow.value && !listClosed.value) propertiesClosed.value = true
}
const mapRef=ref<InstanceType<typeof LandSceneMap>>()
const drawing=ref(false), draft=ref<LandGeometry>()
const scopeName = ref(''), remark = ref(''), success = ref(''), saveError = ref('')
function startScope() {
  propertiesClosed.value = false
  selectionVersion++
  selected.value = undefined
  detailError.value = ''
  draft.value = undefined
  mapRef.value?.start('region')
}
function cancelCreation() {
  mapRef.value?.stop()
  draft.value = undefined
  scopeName.value = remark.value = ''
}
function drawn(kind: 'region' | 'plot', geometry: GeoJSON.Polygon) {
  if (kind === 'region') {
    draft.value = geometry as LandGeometry
    propertiesClosed.value = false
  }
}
async function saveScope() {
  const dept = user.activeDeptId
  if (!dept || busy.value || !canWrite.value || !draft.value || !scopeName.value.trim()) return
  busy.value = true
  saveError.value = ''
  try {
    const created = await drawForestryScope(dept, scopeName.value, draft.value, remark.value)
    if (!alive || dept !== user.activeDeptId) return
    selected.value = created
    focus.value = created.geometry || draft.value
    cancelCreation()
    success.value = '监管范围已新增'
    keyword.value = ''
    await load()
    const index = rows.value.findIndex(item => item.id === created.id)
    if (index >= 0) pageNum.value = Math.floor(index / pageSize.value) + 1
  } catch (reason) {
    saveError.value = reason instanceof Error ? reason.message : '监管范围保存失败'
  } finally {
    busy.value = false
  }
}
const keyword=ref(''),loading=ref(false),busy=ref(false),error=ref(''),detailError=ref(''),uploadOpen=ref(false),deleteCandidate=ref<ForestryScope>()
const focus=shallowRef<LandGeometry>()
const canWrite=computed(()=>user.hasPermission('special-analysis'))
/** 删除监管范围仅系统管理员和当前部门管理员可操作；普通用户保留查看与导航能力。 */
const canDelete=computed(()=>user.currentUser?.role==='ADMIN'||user.isActiveDepartmentAdmin)
const selectedLocation=computed(()=>{
  const geometry=geometryLocation(selected.value?.geometry)
  if(geometry)return geometry
  const lng=Number(selected.value?.lng),lat=Number(selected.value?.lat)
  return Number.isFinite(lng)&&Number.isFinite(lat)&&Math.abs(lng)<=180&&Math.abs(lat)<=90?{lng,lat}:undefined
})
const navigationTarget=ref<{longitude:number;latitude:number;address:string}>()
function navigate(){
  const location=selectedLocation.value
  if(!location||!selected.value)return
  navigationTarget.value={longitude:location.lng,latitude:location.lat,address:selected.value.name?.trim()||selected.value.objectNo||'监管范围'}
}
watch(()=>selected.value?.id,()=>{navigationTarget.value=undefined})
const filtered=computed(()=>rows.value.filter(item=>`${item.name} ${item.objectNo||''} ${item.regionCode||''}`.toLowerCase().includes(keyword.value.trim().toLowerCase())))
const pageNum=ref(1),pageSize=ref(12), scopeRecords=ref<HTMLElement>()
useFillPage(scopeRecords, pageNum, pageSize, () => filtered.value.length, undefined, ':scope > article')
const pageCount=computed(()=>Math.max(1,Math.ceil(filtered.value.length/pageSize.value)))
const pageRows=computed(()=>filtered.value.slice((pageNum.value-1)*pageSize.value,pageNum.value*pageSize.value))
watch(keyword,()=>{pageNum.value=1})
watch(pageCount,count=>{if(pageNum.value>count)pageNum.value=count})
const checkedSet=computed(()=>new Set(checked.value))
const mapObjects=computed<LandTopicObject[]>(()=>rows.value.flatMap(item=>item.geometry&&checkedSet.value.has(item.id)?[{id:item.id,name:item.name,geometry:item.geometry,objectType:'SCOPE' as const}]:[]))
const missing=computed(()=>rows.value.filter(item=>!item.geometry).length)
const attributes=computed(()=>{try{const value=JSON.parse(selected.value?.propsJson||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?Object.entries(value):[]}catch{return []}})
let alive=true,version=0,selectionVersion=0
function fitAll() {
  void nextTick(() => mapRef.value?.fitObjects())
}
async function choose(id:string){
  const item=rows.value.find(item=>item.id===id);if(!item||busy.value||drawing.value||draft.value)return
  propertiesClosed.value = false
  const request=++selectionVersion;selected.value=item;detailError.value='';if(item.geometry)focus.value=item.geometry
  try{const detail=await getForestryScope(user.activeDeptId||'',id);if(alive&&request===selectionVersion){selected.value={...item,...detail,geometry:detail.geometry||item.geometry};if(selected.value.geometry)focus.value=selected.value.geometry}}
  catch(reason){if(alive&&request===selectionVersion)detailError.value=reason instanceof Error?reason.message:'属性读取失败'}
}
async function load(refresh = true) {
  const request = ++version
  const deptId = user.activeDeptId || ''
  loading.value = true
  error.value = ''
  let displayed = false
  function show(items: ForestryScope[]) {
    if (!alive || request !== version || deptId !== (user.activeDeptId || '') || rows.value === items) return
    const hidden = new Set(displayed ? rows.value.filter(item => !checkedSet.value.has(item.id)).map(item => item.id) : [])
    rows.value = items
    checked.value = displayed && !checked.value.length ? [] : items.filter(item => !hidden.has(item.id)).map(item => item.id)
    displayed = true
    if (!selected.value && items.some(item => item.geometry)) fitAll()
  }
  try {
    const result = await listForestryScopes(deptId, {
      account: user.currentUser, refresh, onPreview: items => { if (!rows.value.length || !refresh || items.some(item => item.geometry)) show(items) },
    })
    if (!alive || request !== version || deptId !== (user.activeDeptId || '')) return
    if (selected.value && !result.some(item => item.id === selected.value?.id)) {
      selectionVersion++
      selected.value = undefined
    }
    show(result)
    if (selected.value && refresh) await choose(selected.value.id)
  } catch (reason) {
    if (alive && request === version) error.value = reason instanceof Error ? reason.message : '监管范围读取失败'
  } finally {
    if (alive && request === version) loading.value = false
  }
}
async function remove(){
  if(!deleteCandidate.value||busy.value||!canDelete.value)return
  busy.value=true;detailError.value=''
  try{await deleteForestryScope(user.activeDeptId||'',deleteCandidate.value.id);selectionVersion++;selected.value=undefined;deleteCandidate.value=undefined;await load()}
  catch(reason){deleteCandidate.value=undefined;detailError.value=reason instanceof Error?reason.message:'删除失败'}finally{busy.value=false}
}
void load(false)
onBeforeUnmount(()=>{alive=false;version++;selectionVersion++})
</script>
<template>
  <section class="land-topic land-regulatory-topic forestry-scopes" aria-label="林业监管对象">
    <p v-if="error" class="land-error" role="alert">{{ error }}</p>
    <LandOverviewFrame v-model:collapsed="propertiesClosed" class="scope-layout"
                       :class="{ 'list-closed': listClosed }" drawer-label="对象属性">
      <template #toolbar>
        <nav class="land-map-toolbar" aria-label="监管对象地图工具栏">
          <MapBackgroundControl v-if="mapRef?.map" :map="mapRef.map"/>
          <button class="primary" :disabled="!canWrite||!user.activeDeptId||loading||busy||drawing||!!draft" @click="startScope"><Plus/>新增监管范围</button>
          <button class="primary" :disabled="!canWrite||busy||drawing||!!draft" @click="uploadOpen=true"><Upload/>上传监管范围</button>
          <button :disabled="loading||busy||drawing||!!draft" @click="load()"><Refresh/>刷新</button>
        </nav>
      </template>
      <template #default="{ collapsed, host }">
        <button class="scope-list-toggle" type="button" :aria-expanded="!listClosed"
                :aria-label="listClosed ? '展开监管对象列表' : '收起监管对象列表'"
                :title="listClosed ? '展开监管对象列表' : '收起监管对象列表'" @click="toggleList">
          <ArrowRight v-if="listClosed" /><ArrowLeft v-else />
        </button>
        <aside class="land-left-panel land-panel scope-list" :inert="listClosed" :aria-hidden="listClosed"><input v-model="keyword" placeholder="搜索名称、编号、区划" aria-label="搜索监管对象"/><label class="scope-all"><input type="checkbox" :checked="rows.length>0&&checked.length===rows.length" :indeterminate="checked.length>0&&checked.length<rows.length" @change="checked=($event.target as HTMLInputElement).checked?rows.map(item=>item.id):[]"/>显示全部范围<button @click="fitAll"><Location/>定位全部</button></label>
          <div ref="scopeRecords" class="scope-records" :aria-busy="loading"><p v-if="loading && !rows.length">正在读取监管范围…</p><p v-else-if="!rows.length">暂无监管范围</p><p v-else-if="!filtered.length">没有匹配的监管对象</p><article v-for="item in pageRows" :key="item.id" :class="{selected:selected?.id===item.id}"><input v-model="checked" type="checkbox" :value="item.id" :aria-label="`显示${item.name}`"/><button @click="choose(item.id)"><b>{{ item.name }}</b><small>{{ item.objectNo }} · {{ item.area==null?'面积未返回':(item.area/(2000/3)).toFixed(2)+'亩' }}</small></button></article></div>
          <footer v-if="filtered.length" class="scope-pagination" aria-label="监管范围分页">
            <div class="page-record-count">
              <span>共 <b>{{ filtered.length }}</b> 条记录</span>
              <span>每页显示 <b>{{ pageSize }}</b> 条</span>
            </div>
            <div class="scope-page-controls">
              <button type="button" :disabled="pageNum <= 1" @click="pageNum--">上一页</button>
              <span aria-live="polite"><b>{{ pageNum }}</b> / {{ pageCount }}</span>
              <button type="button" :disabled="pageNum >= pageCount" @click="pageNum++">下一页</button>
            </div>
          </footer>
        </aside>
        <main ref="mapPanel" class="land-map-panel scope-map"><LandSceneMap :background-controls="true" ref="mapRef" :draft="draft" :regions="[]" :objects="mapObjects" :tasks="[]" :selected-object-id="selected?.id" :focus="focus" @select-object="choose" @drawing="drawing=$event" @drawn="drawn"/></main>
        <p v-if="loading && rows.length" class="scope-map-warning">正在更新监管范围…</p><p v-else-if="missing && !error" class="scope-map-warning">{{ missing }} 个对象缺少有效边界，请检查源数据。</p>
        <aside class="land-right-panel" :inert="collapsed" :aria-hidden="collapsed">
          <div class="land-panel scope-properties">
          <form v-if="draft || drawing" class="scope-create" @submit.prevent="saveScope">
            <header><h2>新增监管范围</h2><button type="button" :disabled="busy" @click="cancelCreation">取消</button></header>
            <template v-if="drawing">
              <p>在地图上点击至少三个顶点，右键完成，Esc 取消。</p>
              <footer><button type="button" class="primary" @click="mapRef?.finish()">完成绘制</button></footer>
            </template>
            <template v-else>
              <label>范围名称<input v-model="scopeName" required :disabled="busy" placeholder="请输入监管范围名称" /></label>
              <label>备注<textarea v-model="remark" rows="4" :disabled="busy" placeholder="选填" /></label>
              <footer>
                <button type="button" :disabled="busy" @click="startScope">重新绘制</button>
                <button class="primary" type="submit" :disabled="busy || !scopeName.trim()">{{ busy ? '正在保存…' : '保存监管范围' }}</button>
              </footer>
            </template>
          </form>
          <template v-else><header><h2>对象属性</h2><button v-if="selected" aria-label="关闭对象属性" @click="selected=undefined;selectionVersion++">×</button></header><p v-if="detailError" class="land-error" role="alert">{{ detailError }}</p><template v-if="selected"><h3>{{ selected.name }}</h3><dl><dt>对象编号</dt><dd>{{ selected.objectNo||selected.id }}</dd><dt>面积</dt><dd>{{ selected.area==null?'—':(selected.area/(2000/3)).toFixed(2)+' 亩' }}</dd><dt>所属区划</dt><dd>{{ selected.regionCode||'—' }}</dd><dt>数据来源</dt><dd>{{ selected.sourceDesc||selected.sourceType||'—' }}</dd><dt>创建时间</dt><dd>{{ selected.createTime?.replace('T',' ')||'—' }}</dd><template v-for="[key,value] in attributes" :key="key"><dt>{{ key }}</dt><dd>{{ typeof value==='object'?JSON.stringify(value):value??'—' }}</dd></template></dl><p v-if="selected.remark">{{ selected.remark }}</p><footer><button type="button" class="scope-navigate" :disabled="!selectedLocation" @click="navigate"><MapLocation aria-hidden="true"/>导航</button><button v-if="canDelete" type="button" class="danger" :disabled="busy" @click="deleteCandidate=selected"><Delete/>删除</button></footer></template><p v-else>请选择地图范围或列表中的监管对象。</p></template>
          </div>
        </aside>
        <OperationToast v-model="success" type="success" />
        <OperationToast v-model="saveError" type="error" />
        <NavigationQrDialog v-if="navigationTarget" :target="navigationTarget" @close="navigationTarget=undefined" />
        <LandShpUploadDialog :host="host" :open="uploadOpen" scene-code="FOREST_LAW_ENFORCE" purpose="SCOPE" @close="uploadOpen=false" @imported="load()"/>
        <StatusConfirmDialog :open="!!deleteCandidate" action="delete" subject="监管对象" :target="deleteCandidate?.name || ''" description="确认后该专题监管对象将被删除，并从地图和列表移除；原始上传数据集保留。" :busy="busy" @cancel="deleteCandidate=undefined" @confirm="remove" />
      </template>
    </LandOverviewFrame>
  </section>
</template>
<style scoped>
.scope-create input,.scope-create textarea{box-sizing:border-box;width:100%;font:inherit;resize:vertical}.scope-create label{display:grid;gap:6px;margin:12px 0}.scope-create input,.scope-create textarea{padding:8px;background:#0b293b;color:#e3f3fa;border:1px solid #426d82;border-radius:5px}.forestry-scopes{display:flex;flex-direction:column;min-height:0;gap:var(--ui-panel-gap);padding:var(--ui-panel-gap)}
.scope-list{display:flex;flex-direction:column;gap:12px;min-height:0}.scope-all{display:flex;align-items:center;gap:5px;font-size:12px}.scope-all button{margin-left:auto;padding:5px}.scope-records{flex:1;min-height:0;overflow:auto;scrollbar-width:none}.scope-records article{display:flex;align-items:center;gap:8px;border:1px solid #6cb6d337;border-radius:8px;margin-bottom:8px;padding:8px}.scope-records article.selected{border-color:#52d7e5;background:#18596a}.scope-records article>button{min-width:0;flex:1;display:grid;gap:5px;text-align:left;border:0;background:transparent;padding:2px;overflow-wrap:anywhere}.scope-records small{font-size:11px;color:#a3c5d5}.scope-properties{overflow:auto;scrollbar-width:none}.scope-properties header{display:flex;justify-content:space-between;align-items:center}.scope-properties h2{font-size:15px;margin:0}.scope-properties h3{font-size:14px;overflow-wrap:anywhere}.scope-properties dl{display:grid;grid-template-columns:85px minmax(0,1fr);gap:10px 8px;font-size:12px}.scope-properties dt{color:#a5c9d5}.scope-properties dd{margin:0;overflow-wrap:anywhere;color:#e0f5fa}.scope-properties footer{display:flex;gap:8px}.scope-properties footer button{height:36px;padding:0 16px;font-size:13px;font-weight:500;white-space:nowrap;border-radius:8px;transition:background 160ms ease,box-shadow 160ms ease,border-color 160ms ease}.scope-properties footer button svg{margin-right:0}.scope-properties footer button.scope-navigate{gap:6px;color:#fff;background:linear-gradient(135deg,#147fa1,#1bb3c9);border-color:#55cede;box-shadow:0 3px 14px #11b7d238}.scope-properties footer button.scope-navigate:hover:not(:disabled){background:linear-gradient(135deg,#1993b8,#2bc6d9);border-color:#8ce7f4;box-shadow:0 4px 18px #11b7d255}.scope-properties footer button.scope-navigate svg{width:16px;height:16px;margin:0;filter:drop-shadow(0 1px 2px #04445559)}.scope-properties footer button.danger{color:#fff;background:#c2574e;border-color:#e07d74}.scope-properties footer button.danger:hover:not(:disabled){background:#d2655b}.scope-properties svg,.scope-all svg{width:15px;height:15px;vertical-align:middle;margin-right:4px}
.scope-records{scrollbar-width:thin;scrollbar-color:#4c879c #0a2635;padding-right:3px}
.scope-records::-webkit-scrollbar{width:7px}
.scope-records::-webkit-scrollbar-track{background:#0a2635;border-radius:5px}
.scope-records::-webkit-scrollbar-thumb{background:#4c879c;border:1px solid #0a2635;border-radius:5px}
.scope-pagination {
  display: grid;
  flex: none;
  padding-top: 10px;
  border-top: 1px solid var(--ui-divider);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.scope-pagination .page-record-count {
  display: flex;
  justify-content: space-between;
  margin: 0;
}
.scope-page-controls {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
  color: var(--ui-muted);
}
.scope-page-controls b { color: #68e6ff; }
.scope-page-controls button { padding: 5px 10px; font: inherit; border-radius: 6px; }
.scope-page-controls button:first-child { justify-self: start; }
.scope-page-controls button:last-child { justify-self: end; }
.scope-layout {
  --list-width: min(clamp(250px, 18vw, 300px), 100% - 84px);
  --list-edge: calc(var(--list-width) + var(--gap));
  --legend-space: 0px;
}
.scope-layout.list-closed { --list-edge: 0px; }
.scope-layout:has(.land-map-legend) { --legend-space: 120px; }
.scope-map :deep(.land-map-legend) { max-height: 108px; overflow: auto; }
.scope-layout .scope-list {
  position: absolute;
  inset: var(--gap) auto calc(var(--legend-space) + var(--gap)) var(--gap);
  width: var(--list-width);
  z-index: 600;
  background: var(--ui-glass, #103745ed);
  backdrop-filter: blur(16px);
  box-shadow: 0 6px 24px #00142140;
  transition: transform var(--ui-panel-motion);
}
.list-closed .scope-list { transform: translateX(calc(-100% - var(--gap))); pointer-events: none; }
.scope-layout .scope-list-toggle {
  position: absolute;
  z-index: 610;
  left: var(--list-edge);
  top: calc(var(--gap) + 10px);
  width: 24px;
  height: 44px;
  padding: 0;
  background: #103745ee;
  border-radius: 0 7px 7px 0;
  border-left: none;
  transition: left var(--ui-panel-motion);
}
.scope-list-toggle svg { width: 12px; }
.forestry-scopes .scope-layout .land-right-panel { grid-template-rows: minmax(0, 1fr); }
.forestry-scopes .scope-layout :deep(.overview-actions) {
  max-width: calc(100% - var(--list-edge) - var(--edge) - 70px);
}
.scope-map-warning {
  position: absolute;
  left: 50%;
  bottom: var(--gap);
  transform: translateX(-50%);
  background: #132e3eef;
  padding: 8px;
  color: #ffc77e;
  font-size: 12px;
  pointer-events: none;
}
@container (max-width: 1260px) {
  .forestry-scopes .scope-layout :deep(.overview-actions) { left: var(--gap); right: auto; max-width: calc(100% - 2 * var(--gap)); }
  .forestry-scopes .scope-layout :is(.scope-list, .land-right-panel) { top: 74px; }
  .forestry-scopes .scope-layout .scope-list-toggle,
  .forestry-scopes .scope-layout :deep(.overview-drawer-toggle) { top: 84px; }
}
@container (max-width: 660px) {
  .forestry-scopes .scope-layout :is(.scope-list, .land-right-panel) { top: 124px; }
  .forestry-scopes .scope-layout .scope-list-toggle,
  .forestry-scopes .scope-layout :deep(.overview-drawer-toggle) { top: 134px; }
}
</style>
