<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Upload, Refresh, Location, Delete, Picture } from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import { listForestryScopes, getForestryScope, deleteForestryScope, type ForestryScope } from '@/api/forestry-scopes'
import { listEnabledMapServices, type MapServiceItem } from '@/api/map-service'
import { topicRole } from '@/utils/geographic-topic'
import type { LandGeometry, LandTopicObject } from '@/types/land-supervision'
import LandSceneMap from '@/components/land-supervision/LandSceneMap.vue'
import LandShpUploadDialog from '@/components/land-supervision/LandShpUploadDialog.vue'
import '@/styles/land-supervision.scss'

const user=useUserStore(),rows=ref<ForestryScope[]>([]),selected=ref<ForestryScope>(),checked=ref<string[]>([])
const keyword=ref(''),loading=ref(false),busy=ref(false),error=ref(''),detailError=ref(''),uploadOpen=ref(false),deleteCandidate=ref<ForestryScope>()
const focus=ref<LandGeometry>(),services=ref<MapServiceItem[]>([]),imageId=ref('')
const imagery=computed(()=>services.value.find(item=>String(item.id)===imageId.value))
const canWrite=computed(()=>user.hasPermission('special-analysis'))
const filtered=computed(()=>rows.value.filter(item=>`${item.name} ${item.objectNo||''} ${item.regionCode||''}`.toLowerCase().includes(keyword.value.trim().toLowerCase())))
const mapObjects=computed<LandTopicObject[]>(()=>rows.value.flatMap(item=>item.geometry&&checked.value.includes(item.id)?[{id:item.id,name:item.name,geometry:item.geometry,objectType:'SCOPE' as const}]:[]))
const missing=computed(()=>rows.value.filter(item=>!item.geometry).length)
const attributes=computed(()=>{try{const value=JSON.parse(selected.value?.propsJson||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?Object.entries(value):[]}catch{return []}})
let alive=true,version=0,selectionVersion=0
function fitAll(){const coordinates=mapObjects.value.flatMap(item=>item.geometry.type==='Polygon'?[item.geometry.coordinates]:item.geometry.coordinates);focus.value=coordinates.length?{type:'MultiPolygon',coordinates}:undefined}
async function choose(id:string){
  const item=rows.value.find(item=>item.id===id);if(!item||busy.value)return
  const request=++selectionVersion;selected.value=item;detailError.value='';if(!checked.value.includes(id))checked.value.push(id);if(item.geometry)focus.value=item.geometry
  try{const detail=await getForestryScope(user.activeDeptId||'',id);if(alive&&request===selectionVersion){selected.value={...item,...detail,geometry:detail.geometry||item.geometry};if(selected.value.geometry)focus.value=selected.value.geometry}}
  catch(reason){if(alive&&request===selectionVersion)detailError.value=reason instanceof Error?reason.message:'属性读取失败'}
}
async function load(){
  const request=++version;loading.value=true;error.value=''
  try{const result=await listForestryScopes(user.activeDeptId||'');if(!alive||request!==version)return;rows.value=result;checked.value=result.map(item=>item.id);if(selected.value&&!result.some(item=>item.id===selected.value?.id)){selectionVersion++;selected.value=undefined}fitAll();if(selected.value)await choose(selected.value.id)}
  catch(reason){if(alive&&request===version)error.value=reason instanceof Error?reason.message:'监管范围读取失败'}
  finally{if(alive&&request===version)loading.value=false}
}
async function remove(){
  if(!deleteCandidate.value||busy.value||!canWrite.value)return
  busy.value=true;detailError.value=''
  try{await deleteForestryScope(user.activeDeptId||'',deleteCandidate.value.id);selectionVersion++;selected.value=undefined;deleteCandidate.value=undefined;await load()}
  catch(reason){detailError.value=reason instanceof Error?reason.message:'删除失败'}finally{busy.value=false}
}
void load()
void listEnabledMapServices(user.activeDeptId).then(items=>{if(alive)services.value=items.filter(item=>topicRole(item,[])==='imagery')}).catch(()=>{})
onBeforeUnmount(()=>{alive=false;version++;selectionVersion++})
</script>
<template>
  <section class="land-topic land-regulatory-topic forestry-scopes" aria-label="林业监管对象">
    <p v-if="error" class="land-error" role="alert">{{ error }}</p>
    <div class="scope-layout">
      <aside class="land-panel scope-list"><input v-model="keyword" placeholder="搜索名称、编号、区划" aria-label="搜索监管对象"/><label class="scope-all"><input type="checkbox" :checked="rows.length>0&&checked.length===rows.length" :indeterminate="checked.length>0&&checked.length<rows.length" @change="checked=($event.target as HTMLInputElement).checked?rows.map(item=>item.id):[]"/>显示全部范围<button @click="fitAll"><Location/>定位全部</button></label>
        <div class="scope-records" :aria-busy="loading"><p v-if="loading">正在读取监管范围…</p><p v-else-if="!rows.length">暂无监管范围</p><p v-else-if="!filtered.length">没有匹配的监管对象</p><article v-for="item in filtered" :key="item.id" :class="{selected:selected?.id===item.id}"><input v-model="checked" type="checkbox" :value="item.id" :aria-label="`显示${item.name}`"/><button @click="choose(item.id)"><b>{{ item.name }}</b><small>{{ item.objectNo }} · {{ item.area==null?'面积未返回':(item.area/(2000/3)).toFixed(2)+'亩' }}</small></button></article></div>
      </aside>
      <main class="scope-map"><LandSceneMap :regions="[]" :objects="mapObjects" :tasks="[]" :selected-object-id="selected?.id" :focus="focus" :imagery="imagery" @select-object="choose"/><nav class="land-map-toolbar" aria-label="监管对象地图工具栏"><label><Picture/>背景影像<ElSelect v-model="imageId" :empty-values="[null,undefined]" class="system-select land-imagery-select" popper-class="system-select-options" aria-label="监管范围背景影像"><ElOption value="" label="天地图底图"/><ElOption v-for="item in services" :key="String(item.id)" :value="String(item.id)" :label="item.name"/></ElSelect></label><button class="primary" :disabled="!canWrite||busy" @click="uploadOpen=true"><Upload/>上传监管范围 SHP</button><button :disabled="loading||busy" @click="load"><Refresh/>刷新</button></nav><p v-if="missing" class="scope-map-warning">{{ missing }} 个对象缺少有效边界，请检查源数据。</p></main>
      <aside class="land-panel scope-properties"><header><h2>对象属性</h2><button v-if="selected" aria-label="关闭对象属性" @click="selected=undefined;selectionVersion++">×</button></header><p v-if="detailError" class="land-error" role="alert">{{ detailError }}</p><template v-if="selected"><h3>{{ selected.name }}</h3><dl><dt>对象编号</dt><dd>{{ selected.objectNo||selected.id }}</dd><dt>面积</dt><dd>{{ selected.area==null?'—':(selected.area/(2000/3)).toFixed(2)+' 亩' }}</dd><dt>所属区划</dt><dd>{{ selected.regionCode||'—' }}</dd><dt>数据来源</dt><dd>{{ selected.sourceDesc||selected.sourceType||'—' }}</dd><dt>创建时间</dt><dd>{{ selected.createTime?.replace('T',' ')||'—' }}</dd><template v-for="[key,value] in attributes" :key="key"><dt>{{ key }}</dt><dd>{{ typeof value==='object'?JSON.stringify(value):value??'—' }}</dd></template></dl><p v-if="selected.remark">{{ selected.remark }}</p><footer><button :disabled="!selected.geometry" @click="focus=selected.geometry"><Location/>定位</button><button :disabled="!canWrite||busy" @click="deleteCandidate=selected"><Delete/>删除</button></footer></template><p v-else>请选择地图范围或列表中的监管对象。</p></aside>
    </div>
    <LandShpUploadDialog :open="uploadOpen" scene-code="FOREST_LAW_ENFORCE" purpose="SCOPE" @close="uploadOpen=false" @imported="load"/>
    <Teleport to="body"><div v-if="deleteCandidate" class="land-dialog-mask"><section class="land-dialog" role="dialog" aria-modal="true" aria-label="删除林业监管对象"><header><h2>删除监管对象</h2></header><p>确认删除“{{ deleteCandidate.name }}”？删除该专题监管对象后将从地图和列表移除，原始上传数据集保留。</p><p v-if="detailError" class="land-error" role="alert">{{ detailError }}</p><footer><button :disabled="busy" @click="deleteCandidate=undefined">取消</button><button :disabled="busy" @click="remove">{{ busy?'正在删除…':'确认删除' }}</button></footer></section></div></Teleport>
  </section>
</template>
<style scoped>
.forestry-scopes{display:flex;flex-direction:column;min-height:0;gap:12px;padding:12px}.scope-layout{display:grid;grid-template-columns:250px minmax(0,1fr) 280px;gap:12px;flex:1;min-height:0}.scope-list{display:flex;flex-direction:column;gap:12px;min-height:0}.scope-all{display:flex;align-items:center;gap:5px;font-size:12px}.scope-all button{margin-left:auto;padding:5px}.scope-records{flex:1;min-height:0;overflow:auto;scrollbar-width:none}.scope-records article{display:flex;align-items:center;gap:8px;border:1px solid #6cb6d337;border-radius:8px;margin-bottom:8px;padding:8px}.scope-records article.selected{border-color:#52d7e5;background:#18596a}.scope-records article>button{min-width:0;flex:1;display:grid;gap:5px;text-align:left;border:0;background:transparent;padding:2px;overflow-wrap:anywhere}.scope-records small{font-size:11px;color:#a3c5d5}.scope-map{position:relative;min-width:0;min-height:350px;overflow:hidden;border-radius:12px;border:1px solid #75b8d145}.scope-map-warning{position:absolute;left:12px;bottom:40px;z-index:500;background:#132e3eef;padding:8px;color:#ffc77e;font-size:12px}.scope-properties{overflow:auto;scrollbar-width:none}.scope-properties header{display:flex;justify-content:space-between;align-items:center}.scope-properties h2{font-size:15px;margin:0}.scope-properties h3{font-size:14px;overflow-wrap:anywhere}.scope-properties dl{display:grid;grid-template-columns:85px minmax(0,1fr);gap:10px 8px;font-size:12px}.scope-properties dt{color:#a5c9d5}.scope-properties dd{margin:0;overflow-wrap:anywhere;color:#e0f5fa}.scope-properties footer{display:flex;gap:8px}.scope-properties svg,.scope-all svg{width:15px;height:15px;vertical-align:middle;margin-right:4px}@media(max-width:1200px){.scope-layout{grid-template-columns:210px minmax(0,1fr)}.scope-properties{grid-column:1/-1;max-height:300px}}@media(max-width:700px){.forestry-scopes{overflow:auto}.scope-layout{display:flex;flex-direction:column}.scope-list{max-height:350px}.scope-map{min-height:450px}}
</style>
