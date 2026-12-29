<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { imageryApi, type ImageRecord,type ImageryStatus,type DomSource,type Job } from '@/api/imagery'
import { importDefaults, serviceHint } from '@/utils/imagery-catalog'
import { getMapServiceTypeOptions, listMapServices, type MapServiceItem } from '@/api/map-service'
import { extractionKey, parseBoundary, type Boundary, type createBoundaryCache, type VerifiedPreview } from '@/utils/imagery-boundary'
import SpotDateTimePicker from '@/workspace-components/spot-identification/SpotDateTimePicker.vue'
import PanelListPager from '@/components/PanelListPager.vue'
import ImageryPreview from './ImageryPreview.vue'

const props=defineProps<{boundaryCache:ReturnType<typeof createBoundaryCache>;record?:ImageRecord;publish:boolean;importing:boolean;deptId?:string|number;flags:Map<string, "SUCCEEDED"|"RUNNING">}>()
const emit=defineEmits<{close:[];saved:[id:ImageRecord['id'] | undefined, expected:Boundary | undefined];accepted:[job:Job,name:string,ids:string[]];error:[message:string]}>()
const record=props.record
const form=reactive({
  name:record?.name||'', serviceType:record?.serviceType||'XYZ_TILE', serviceUrl:record?.serviceUrl||'',
  imageryTime:record?.imageryTime||'', mapServiceName:'', remark:record?.remark||'',status:1 as ImageryStatus,
})
const services=ref<MapServiceItem[]>([]),loadingServices=ref(false),serviceError=ref(false)
const current=ref<string>(),confirmed=ref(false),repeat=ref(false),drawing=ref(false)
const service=computed(()=>services.value.find(s=>String(s.id)===current.value))
const servicePreview=ref(false)
watch(()=>[form.serviceUrl,form.serviceType,form.remark],()=>{servicePreview.value=false},{flush:'sync'})
function canCopy(item:MapServiceItem){
  return !!item.serviceUrl&&!item.serviceUrl.includes('/api/v1/imagery/tile/')&&item.masterStatus!==0
}
async function loadServices(){
  loadingServices.value=true;serviceError.value=false
  try{
    const data=await listMapServices({deptId:props.deptId,dataType:'IMAGERY'})
    services.value=data.filter(item=>item.dataType==='IMAGERY')
  }catch{serviceError.value=true}
  finally{loadingServices.value=false}
}
function chooseService(){
  const item=service.value
  if(!item||!canCopy(item))return
  confirmed.value=false
  Object.assign(form,importDefaults(item))
  try{text.value=JSON.stringify(parseBoundary(item.boundaryGeojson))}catch{text.value=''}
  servicePreview.value=true
}
const manual=ref(!props.publish), text=ref(record?.boundaryGeojson||'')
const types=ref(['XYZ_TILE','ARCGIS_MAPSERVER','WMS','WMTS','TMS'].map(code=>({code,name:code})))
const selected=ref<DomSource[]>([]), rows=ref<DomSource[]>([]), page=ref(1),total=ref(0),search=ref('')
const busy=ref(false),loading=ref(false),extracting=ref(false), preview=shallowRef<VerifiedPreview>()
const cached=ref(false),elapsed=ref(0)
let clock:number|undefined
const autoKey=computed(()=>!manual.value&&selected.value.length?extractionKey(selected.value):undefined)
let keyword='',request:AbortController|undefined,extraction:AbortController|undefined
const ids=computed(()=>selected.value.map(s=>s.assetFileId))
const boundary=computed(()=>{
  if(preview.value)return preview.value.geometry
  if(manual.value)try{return parseBoundary(text.value)}catch{return undefined}
})
const invalid=computed(()=>manual.value && text.value.trim() && !boundary.value)
const image=computed(()=>!props.publish&&servicePreview.value&&form.serviceUrl.trim()
  ?{name:'影像预览',status:1 as const,serviceType:form.serviceType,remark:form.remark,id:record?.id??current.value??'preview',serviceUrl:form.serviceUrl.trim()}:undefined)

const previewSources=computed(()=>selected.value.map(item=>{
  const serviceUrl=item.serviceUrl?.trim()||''
  const matched=services.value.find(s=>s.serviceUrl===serviceUrl)
  const type=/\/dom-tms\//i.test(serviceUrl)?'TMS':(/\/MapServer\/?(\?|$)/i.test(serviceUrl)?'ARCGIS_MAPSERVER':'XYZ_TILE')
  return {
    id:item.assetFileId,name:item.assetName||'文件 '+item.assetFileId,reference:item.boundingGeojson,
    status:1 as const,serviceType:matched?.type||type,serviceUrl,remark:matched?.remark,
  }
}))
function drawn(value:Boundary){manual.value=true;text.value=JSON.stringify(value)}
function flag(file:DomSource){return props.flags.get(String(file.assetFileId))}
function hint(file:DomSource){return serviceHint(file,services.value)}
const duplicate=computed(()=>selected.value.some(item=>!!flag(item)||!!hint(item)))
const conflict=computed(()=>props.importing&&services.value.some(s=>s.name===(form.mapServiceName.trim()||form.name.trim())))
const blocked=computed(()=>drawing.value||busy.value||!form.name.trim()||
  (!props.publish&&!record&&(!boundary.value||!form.serviceUrl.trim()||form.serviceUrl.length>500))||
  (props.importing&&(!confirmed.value||!service.value||!canCopy(service.value)||conflict.value))||
  (props.publish&&(loadingServices.value||loading.value||extracting.value||!preview.value||selected.value.some(item=>flag(item)==='RUNNING')||(duplicate.value&&!repeat.value))))
watch([ids,duplicate],()=>{repeat.value=false},{flush:'sync'})
const report=(e:unknown)=>emit('error',e instanceof Error ? e.message : '操作失败，请重试')
function toggle(source:DomSource) {
  if (ids.value.includes(source.assetFileId)) selected.value=selected.value.filter(s=>s.assetFileId!==source.assetFileId)
  else if (selected.value.length<10 && source.localExists && flag(source)!=='RUNNING'){
    selected.value.push(source)
  }
}
async function list(){
  request?.abort()
  const controller=request=new AbortController()
  loading.value=true
  try {
    const data=await imageryApi.sources({keyword:keyword||undefined,pageNum:page.value,pageSize:6},controller.signal)
    if (controller.signal.aborted) return
    rows.value=data.records;total.value=Number(data.total)
    const available=selected.value.flatMap(item=>{
      const row=rows.value.find(r=>r.assetFileId===item.assetFileId)
      if(!row)return [item]
      if(!row.localExists)return []
      return [extractionKey([item])===extractionKey([row])?item:row]
    })
    if(available.length!==selected.value.length||available.some((item,i)=>item!==selected.value[i]))selected.value=available
  } catch(e){if(!controller.signal.aborted){rows.value=[];report(e)}}
  finally {if(!controller.signal.aborted) loading.value=false}
}
function query(){keyword=search.value.trim();page.value=1;void list()}
function selection(){return {assetFileIds:ids.value,...(manual.value?{boundary:parseBoundary(text.value)}:{})}}
function stopExtraction(){
  extraction?.abort()
  extraction=undefined
  window.clearInterval(clock)
  extracting.value=false
}
watch([ids,text,manual],()=>{
  stopExtraction()
  preview.value=autoKey.value?props.boundaryCache.get(autoKey.value):undefined
  cached.value=!!preview.value
},{flush:'sync'})
async function extract(){
  if(!ids.value.length||extracting.value||drawing.value) return
  const key=autoKey.value
  if(key)props.boundaryCache.invalidate(key)
  const controller=extraction=new AbortController()
  preview.value=undefined;cached.value=false;extracting.value=true
  const start=performance.now()
  elapsed.value=0
  clock=window.setInterval(()=>{elapsed.value=Math.floor((performance.now()-start)/1000)},1000)
  try{
    const result=await imageryApi.preview(selection(),controller.signal)
    if(controller.signal.aborted)return
    const verified={...result,geometry:parseBoundary(result.boundaryGeojson)}
    if(key)props.boundaryCache.set(key,verified)
    preview.value=verified
  }catch(e){if(!controller.signal.aborted)report(e)}
  finally{if(extraction===controller)stopExtraction()}
}
async function save(){
  if(blocked.value)return
  busy.value=true
  try{
    const common={name:form.name.trim(),imageryTime:form.imageryTime||undefined,mapServiceName:form.mapServiceName.trim()||undefined,remark:form.remark.trim()}
    if(props.publish){
      if(!preview.value || !ids.value.length) throw new Error('请先预览所选成果的边界')
      const job=await imageryApi.publish({...common,...selection(),status:form.status})
      if(job?.jobId==null) throw new Error('未返回发布任务编号，请核对任务状态')
      emit('accepted',job,common.name,ids.value.map(String))
      return
    }
    const service={serviceType:form.serviceType,serviceUrl:form.serviceUrl.trim()}
    if (!service.serviceUrl) throw new Error('请填写影像服务地址')
    if(record){
      const changed=text.value===(record.boundaryGeojson||'')?undefined:parseBoundary(text.value)
      if (record.imageryTime && !common.imageryTime) throw new Error('编辑时无法清空影像日期，请重新选择日期')
      await imageryApi.update({id:record.id,
        name:common.name===record.name?undefined:common.name,
        imageryTime:common.imageryTime===record.imageryTime?undefined:common.imageryTime,
        mapServiceName:common.mapServiceName,
        remark:common.remark===(record.remark||'').trim()?undefined:common.remark,
        ...(service.serviceUrl===record.serviceUrl?{}:{serviceUrl:service.serviceUrl}),
        ...(service.serviceType===record.serviceType?{}:{serviceType:service.serviceType}),
        ...(changed?{boundary:changed}:{})})
      emit('saved',record.id,changed)
    }else {
      const expected=parseBoundary(text.value)
      const saved=await imageryApi.add({...common,...service,boundary:expected,status:form.status})
      emit('saved',saved?.id,expected)
    }
  }catch(e){report(e)}finally{busy.value=false}
}
onMounted(()=>{
  if(props.importing||props.publish)void loadServices()
  if(props.publish)void list()
  else void getMapServiceTypeOptions().then(res=>{if(res.serviceTypes?.length)types.value=res.serviceTypes}).catch(()=>{})
})
onBeforeUnmount(()=>{request?.abort();stopExtraction()})
</script>
<template>
  <ElDialog class="im-dialog im-editor" :model-value="true" :title="publish?'发布本地影像':importing?'从地图服务导入':record?'编辑影像':'登记影像服务'" append-to-body
    width="min(1100px,96vw)" align-center :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy&&!drawing" @close="emit('close')">
    <form class="im-form" @submit.prevent="save">
      <fieldset class="im-columns" :disabled="busy">
        <section v-if="importing" class="import-bar">
          <ElSelect v-model="current" class="system-select" popper-class="system-select-options" aria-label="选择影像地图服务" filterable
            :loading="loadingServices" :disabled="drawing||busy" placeholder="搜索并选择已有影像服务" no-data-text="当前部门暂无影像地图服务" @change="chooseService">
            <ElOption v-for="item in services" :key="item.id" :value="String(item.id)" :disabled="!canCopy(item)"
              :label="item.name+' · '+item.id+(canCopy(item)?'':item.masterStatus===0?'（已停用）':'（不可复制）')"/>
          </ElSelect>
          <button v-if="serviceError" type="button" @click="loadServices">服务列表加载失败，重试</button>
          <small v-else>切换服务将重新填入名称、地址、类型、日期及有效边界。请核对服务时间是否为实际影像日期。</small>
          <small v-if="service&&form.serviceUrl.length>500" class="bad">服务地址超过 500 字，请调整地址后登记。</small>
          <small v-if="service&&!boundary" class="bad">未读取到有效边界，请在地图绘制或粘贴 GeoJSON。</small>
          <small v-if="service && (service.remark?.length??0)>255" class="bad">原备注超过 255 字，未复制。请核对瓦片配置。</small>
        </section>
        <section v-if="publish" class="sources">
          <div class="im-line"><strong>DOM 建模成果</strong><span>已选 {{ selected.length }} / 10</span></div>
          <div class="im-line"><input v-model="search" placeholder="搜索建模成果名称" aria-label="搜索建模成果" maxlength="100" @keydown.enter.prevent="query"/><button type="button" @click="query">查询</button></div>
          <div class="choices">
            <label v-for="source in rows" :key="source.assetFileId" :class="{chosen:ids.includes(source.assetFileId)}">
              <input type="checkbox" :checked="ids.includes(source.assetFileId)" :disabled="loading || drawing || !source.localExists || flag(source)==='RUNNING'&&!ids.includes(source.assetFileId) || selected.length>=10&&!ids.includes(source.assetFileId)" @change="toggle(source)">
              <span>{{source.assetName || '未命名成果'}} <em v-if="flag(source)||hint(source)">{{flag(source)==='RUNNING'?'发布中':flag(source)?'已发布':hint(source)}}</em><small>{{source.assetCreateTime?.slice(0,10)}}　文件 {{source.assetFileId}}</small></span>
              <small>{{source.localExists?(source.fileSize/1048576).toFixed(1)+' MB':'文件缺失'}}</small>
            </label>
            <p v-if="!rows.length">{{ loading?'正在加载…':'暂无已下载的 DOM 成果' }}</p>
          </div>
          <PanelListPager :model-value="page" :size="6" :total="total" @update:model-value="page=$event;list()"/>
          <small>发布标识依据本机记录。{{serviceError?'地图服务比对暂不可用。':'同名或同址仅供核对。'}}</small>
          <div v-if="selected.length" class="chips"><button v-for="(item,i) in selected" :key="item.assetFileId" type="button" :disabled="drawing" :title="'移除 '+item.assetName" @click="toggle(item)">{{i+1}} · {{item.assetName || item.assetFileId}} ×</button></div>
          <div class="im-line"><label><input v-model="manual" type="checkbox" :disabled="drawing"> 自定义边界</label><button type="button" :disabled="!ids.length||extracting||drawing||loading" @click="extract">{{extracting?(manual?'核验中…':'提取中…'):manual?'核验边界':preview?'重新提取':'提取并预览边界'}}</button></div>
          <textarea v-if="manual" v-model="text" :disabled="drawing" aria-label="手填影像边界" placeholder="WGS84 GeoJSON 面或多面，替代自动提取" rows="3"/>
          <small>单个成果直接发布，多个按选择顺序合并。自动提取支持 EPSG:4549。</small>
        </section>
        <section class="fields">
          <label>影像名称 *<input v-model.trim="form.name" maxlength="100" required placeholder="输入易于识别的影像名称"></label>
          <div class="pair">
            <label>影像日期<SpotDateTimePicker v-model="form.imageryTime" date-only aria-label="影像日期" placeholder="请选择日期"/></label>
            <label v-if="!record">展示状态<select v-model="form.status"><option :value="1">展示</option><option :value="0">隐藏</option></select></label>
            <label v-else>服务类型<select v-model="form.serviceType"><option v-if="!types.some(t=>t.code===record?.serviceType)" :value="record.serviceType">{{record.serviceType}}</option><option v-for="t in types" :key="t.code" :value="t.code">{{t.name}}</option></select></label>
          </div>
          <label>关联地图服务名称<input v-model="form.mapServiceName" maxlength="100" :placeholder="record?'改名时默认同步影像名称':'默认与影像同名'"></label>
          <small v-if="conflict" class="bad">关联地图服务名称已存在，请填写新名称。</small>
          <label v-if="!publish&&!record">服务类型<select v-model="form.serviceType"><option v-if="!types.some(t=>t.code===form.serviceType)" :value="form.serviceType">{{form.serviceType}}</option><option v-for="t in types" :key="t.code" :value="t.code">{{t.name}}</option></select></label>
          <label v-if="!publish">服务地址 *<input v-model.trim="form.serviceUrl" required maxlength="500" placeholder="XYZ 模板或地图服务地址"></label>
          <label v-if="!publish">覆盖边界（WGS84 GeoJSON）{{record?'':'*'}}<textarea v-model="text" :disabled="drawing" :required="!record" rows="3" placeholder="粘贴 Polygon 或 MultiPolygon 几何对象"/></label>
          <small v-if="invalid" class="bad">请检查经纬度、面类型及首尾坐标是否闭合</small>
          <label>备注<textarea v-model="form.remark" :maxlength="publish?500:255" rows="1" placeholder="可选"/></label>
          <div v-if="publish" class="im-line">
            <strong>发布前预览</strong>
            <span v-if="extracting" class="extract-status" role="status">{{manual?'正在核验自定义边界':'正在提取 '+selected.length+' 份成果的边界'}}<span aria-hidden="true"> · {{elapsed}} 秒</span></span>
            <span v-else-if="preview">{{cached?'已复用 · ':''}}{{preview.manualBoundary?'自定义边界':preview.tifCount+' 个分块'}} · {{ Number(preview.area).toLocaleString() }} ㎡</span>
          </div>
          <small v-if="publish">{{!selected.length?'勾选建模成果后，地图将自动定位到所选范围。':selected.length===1?'预览所选成果的在线影像。':'已选 '+selected.length+' 份成果，按勾选顺序叠加，后选的影像显示在上层。'}}</small>
        </section>
        <section class="map-area" :class="{mini:publish}">
          <div v-if="!publish" class="im-line">
            <strong>覆盖范围</strong><button type="button" :disabled="!form.serviceUrl.trim()||drawing" @click="servicePreview=!servicePreview">{{servicePreview?'关闭影像':'预览服务影像'}}</button>
          </div>
          <ImageryPreview editable :image="image" :boundary="boundary" :sources="publish?previewSources:undefined" :show-reference="extracting&&!manual" :disabled="busy||extracting" @drawing="drawing=$event" @draw="drawn"/>
          <small>{{drawing?'单击添加顶点，右键完成，Esc 取消。':'绘制完成后将替换原边界。'}}{{publish&&manual&&!preview?' 自定义边界需核验后才能发布。':''}}</small>
        </section>
      </fieldset>
      <div class="im-footer">
        <label v-if="importing" class="ack"><input v-model="confirmed" type="checkbox" :disabled="!service||busy">确认新建独立服务副本，原服务不变。部门授权和所属期需另行配置。</label>
        <label v-else-if="publish&&duplicate" class="ack"><input v-model="repeat" type="checkbox" :disabled="busy">已核对发布记录或相似服务，确认仍需发布</label>
        <small v-else>{{publish?'发布成功后自动注册地图服务':'保存后同步关联地图服务'}}</small><button type="button" :disabled="busy" @click="emit('close')">取消</button>
        <button class="primary" type="submit" :disabled="blocked">{{busy?'正在提交…':publish?'确认发布':importing?'创建副本并登记':'保存'}}</button></div>
    </form>
  </ElDialog>
</template>
<style scoped>
.sources,.fields{display:flex;flex-direction:column;gap:8px;min-width:0}
.fields label{display:grid;gap:4px;min-width:0}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.im-columns{border:0;margin:0;min-width:0;row-gap:10px}
.import-bar,.ack{grid-column:1/-1;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.import-bar .system-select{width:min(420px,100%)}

.im-form .ack{margin-right:auto;display:flex;align-items:center;color:#ffd08a;background:#e7a23612;padding:9px;border-radius:7px;font-size:13px}
.map-area{display:grid;grid-template-rows:auto minmax(300px,1fr) auto;gap:8px}
@media(min-width:961px){
  .sources{grid-row:1/3}
  .sources .choices{flex:1;align-content:start;min-height:180px}
  .mini{grid-column:2;grid-template-rows:minmax(clamp(230px,30vh,360px),1fr) auto}
}
@media(max-width:960px){.mini{grid-template-rows:290px auto}}
.choices em{font:12px var(--ui-font);color:#ffc77c;white-space:nowrap}
.choices label:has(input:disabled){cursor:default;opacity:.68}
.choices{display:grid;gap:5px;max-height:clamp(200px,34vh,410px);overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
.choices label{display:flex;align-items:center;gap:10px;min-width:0;padding:9px;background:var(--ui-input);border:1px solid var(--ui-divider);border-radius:8px;cursor:pointer}
.choices label.chosen{background:var(--ui-selected);border-color:var(--ui-accent)}
.choices span{flex:1;overflow-wrap:anywhere}
.choices small{display:block}
.chips{display:flex;gap:5px;flex-wrap:wrap}
.im-form .chips button[type=button]{max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;height:26px;font-size:12px}
.im-form .bad{color:#ffad8d}
.extract-status{color:var(--ui-accent);font-variant-numeric:tabular-nums;font-size:13px}
</style>
