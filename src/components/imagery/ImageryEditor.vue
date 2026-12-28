<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { imageryApi, type ImageRecord,type ImageryStatus,type DomSource,type Job,type Preview } from '@/api/imagery'
import { getMapServiceTypeOptions } from '@/api/map-service'
import { parseBoundary } from '@/utils/imagery-boundary'
import SpotDateTimePicker from '@/workspace-components/spot-identification/SpotDateTimePicker.vue'
import PanelListPager from '@/components/PanelListPager.vue'
import ImageryPreview from './ImageryPreview.vue'

const props=defineProps<{record?:ImageRecord;publish:boolean}>()
const emit=defineEmits<{close:[];saved:[];accepted:[job:Job,name:string];error:[message:string]}>()
const record=props.record
const form=reactive({
  name:record?.name||'', serviceType:record?.serviceType||'XYZ_TILE', serviceUrl:record?.serviceUrl||'',
  imageryTime:record?.imageryTime||'', mapServiceName:'', remark:record?.remark||'',status:1 as ImageryStatus,
})
const manual=ref(!props.publish), text=ref(record?.boundaryGeojson||'')
const types=ref(['XYZ_TILE','ARCGIS_MAPSERVER','WMS','WMTS','TMS'].map(code=>({code,name:code})))
const selected=ref<DomSource[]>([]), rows=ref<DomSource[]>([]), page=ref(1),total=ref(0),search=ref('')
const busy=ref(false),loading=ref(false),extracting=ref(false), preview=ref<Preview>()
let keyword='',request:AbortController|undefined,extraction:AbortController|undefined
const ids=computed(()=>selected.value.map(s=>s.assetFileId))
const boundary=computed(()=>{
  try {return parseBoundary(props.publish?preview.value?.boundaryGeojson:text.value)}catch{return undefined}
})
const invalid=computed(()=>manual.value && text.value.trim() && !props.publish && !boundary.value)
const report=(e:unknown)=>emit('error',e instanceof Error ? e.message : '操作失败，请重试')
function toggle(source:DomSource) {
  if (ids.value.includes(source.assetFileId)) selected.value=selected.value.filter(s=>s.assetFileId!==source.assetFileId)
  else if (selected.value.length<10 && source.localExists) selected.value.push(source)
}
async function list(){
  request?.abort()
  const controller=request=new AbortController()
  loading.value=true
  try {
    const data=await imageryApi.sources({keyword:keyword||undefined,pageNum:page.value,pageSize:6},controller.signal)
    if (controller.signal.aborted) return
    rows.value=data.records;total.value=Number(data.total)
    const available=selected.value.filter(item=>!rows.value.some(row=>row.assetFileId===item.assetFileId && !row.localExists))
    if(available.length!==selected.value.length) selected.value=available
  } catch(e){if(!controller.signal.aborted){rows.value=[];report(e)}}
  finally {if(!controller.signal.aborted) loading.value=false}
}
function query(){keyword=search.value.trim();page.value=1;void list()}
function selection(){return {assetFileIds:ids.value,...(manual.value?{boundary:parseBoundary(text.value)}:{})}}
watch([ids,text,manual],()=>{
  extraction?.abort();extracting.value=false;preview.value=undefined
},{flush:'sync'})
async function extract(){
  if(!ids.value.length) return
  const controller=extraction=new AbortController()
  extracting.value=true
  try{
    const result=await imageryApi.preview(selection(),controller.signal)
    if(controller.signal.aborted) return
    parseBoundary(result.boundaryGeojson)
    preview.value=result
  }catch(e){if(!controller.signal.aborted)report(e)}
  finally{if(!controller.signal.aborted)extracting.value=false}
}
async function save(){
  if(busy.value || !form.name.trim())return
  busy.value=true
  try{
    const common={name:form.name.trim(),imageryTime:form.imageryTime||undefined,mapServiceName:form.mapServiceName.trim()||undefined,remark:form.remark.trim()}
    if(props.publish){
      if(!preview.value || !ids.value.length) throw new Error('请先预览所选成果的边界')
      const job=await imageryApi.publish({...common,...selection(),status:form.status})
      if(job?.jobId==null) throw new Error('未返回发布任务编号，请核对任务状态')
      emit('accepted',job,common.name)
      return
    }
    const service={serviceType:form.serviceType,serviceUrl:form.serviceUrl.trim()}
    if (!service.serviceUrl) throw new Error('请填写影像服务地址')
    if(record){
      if (record.imageryTime && !common.imageryTime) throw new Error('编辑时无法清空影像日期，请重新选择日期')
      await imageryApi.update({id:record.id,
        name:common.name===record.name?undefined:common.name,
        imageryTime:common.imageryTime===record.imageryTime?undefined:common.imageryTime,
        mapServiceName:common.mapServiceName,
        remark:common.remark===(record.remark||'').trim()?undefined:common.remark,
        ...(service.serviceUrl===record.serviceUrl?{}:{serviceUrl:service.serviceUrl}),
        ...(service.serviceType===record.serviceType?{}:{serviceType:service.serviceType}),
        ...(text.value===(record.boundaryGeojson||'')?{}:{boundary:parseBoundary(text.value)})})
    }else await imageryApi.add({...common,...service,boundary:parseBoundary(text.value),status:form.status})
    emit('saved')
  }catch(e){report(e)}finally{busy.value=false}
}
onMounted(()=>{
  if(props.publish)void list()
  else void getMapServiceTypeOptions().then(res=>{if(res.serviceTypes?.length)types.value=res.serviceTypes}).catch(()=>{})
})
onBeforeUnmount(()=>{request?.abort();extraction?.abort()})
</script>
<template>
  <ElDialog class="im-dialog" :model-value="true" :title="publish?'发布本地影像':record?'编辑影像':'登记影像服务'" append-to-body
    width="min(1100px,96vw)" top="5vh" :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy" @close="emit('close')">
    <form class="im-form" @submit.prevent="save">
      <div class="im-columns">
        <section v-if="publish" class="sources">
          <div class="im-line"><strong>DOM 建模成果</strong><span>已选 {{ selected.length }} / 10</span></div>
          <div class="im-line"><input v-model="search" placeholder="搜索建模成果名称" aria-label="搜索建模成果" maxlength="100" @keydown.enter.prevent="query"/><button type="button" @click="query">查询</button></div>
          <div class="choices">
            <label v-for="source in rows" :key="source.assetFileId" :class="{chosen:ids.includes(source.assetFileId)}">
              <input type="checkbox" :checked="ids.includes(source.assetFileId)" :disabled="loading || !source.localExists || selected.length>=10&&!ids.includes(source.assetFileId)" @change="toggle(source)">
              <span>{{source.assetName || '未命名成果'}}<small>{{source.assetCreateTime?.slice(0,10)}}　文件 {{source.assetFileId}}</small></span>
              <small>{{source.localExists?(source.fileSize/1048576).toFixed(1)+' MB':'文件缺失'}}</small>
            </label>
            <p v-if="!rows.length">{{ loading?'正在加载…':'暂无已下载的 DOM 成果' }}</p>
          </div>
          <PanelListPager :model-value="page" :size="6" :total="total" @update:model-value="page=$event;list()"/>
          <div class="chips"><button v-for="(item,i) in selected" :key="item.assetFileId" type="button" :title="item.assetName" @click="toggle(item)">{{i+1}} · {{item.assetName || item.assetFileId}} ×</button></div>
          <div class="im-line"><label><input v-model="manual" type="checkbox"> 手填边界</label><button type="button" :disabled="!ids.length||extracting" @click="extract">{{extracting?'提取中…':'预览边界'}}</button></div>
          <textarea v-if="manual" v-model="text" aria-label="手填影像边界" placeholder="WGS84 GeoJSON 面或多面，替代自动提取" rows="3"/>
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
          <label v-if="!publish&&!record">服务类型<select v-model="form.serviceType"><option v-for="t in types" :key="t.code" :value="t.code">{{t.name}}</option></select></label>
          <label v-if="!publish">服务地址 *<input v-model.trim="form.serviceUrl" required maxlength="500" placeholder="XYZ 模板或地图服务地址"></label>
          <label v-if="!publish">覆盖边界（WGS84 GeoJSON）{{record?'':'*'}}<textarea v-model="text" :required="!record" rows="5" placeholder="粘贴 Polygon 或 MultiPolygon 几何对象"/></label>
          <small v-if="invalid" class="bad">请检查经纬度、面类型及首尾坐标是否闭合</small>
          <label>备注<textarea v-model="form.remark" :maxlength="publish?500:255" rows="2" placeholder="可选"/></label>
          <div v-if="publish" class="im-line"><strong>边界预览</strong><span v-if="preview">{{preview.manualBoundary?'手填边界':preview.tifCount+' 个分块'}} · {{ Number(preview.area).toLocaleString() }} ㎡</span></div>
          <div v-if="publish" class="mini"><ImageryPreview :boundary="boundary"/></div>
        </section>
        <section v-if="!publish"><ImageryPreview :boundary="boundary"/></section>
      </div>
      <div class="im-footer"><small>{{publish?'发布成功后自动注册地图服务':'保存后同步关联地图服务'}}</small><button type="button" :disabled="busy" @click="emit('close')">取消</button>
        <button class="primary" type="submit" :disabled="busy||!form.name.trim()||(publish&&!preview)">{{busy?'正在提交…':publish?'确认发布':'保存'}}</button></div>
    </form>
  </ElDialog>
</template>
<style scoped>
.sources,.fields{display:flex;flex-direction:column;gap:10px;min-width:0}
.fields label{display:grid;gap:6px;min-width:0}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.mini{height:clamp(210px,26vh,320px)}
.choices{display:grid;gap:5px}
.choices label{display:flex;align-items:center;gap:10px;min-width:0;padding:9px;background:var(--ui-input);border:1px solid var(--ui-divider);border-radius:8px;cursor:pointer}
.choices label.chosen{background:var(--ui-selected);border-color:var(--ui-accent)}
.choices span{flex:1;overflow-wrap:anywhere}
.choices small{display:block}
.chips{display:flex;gap:5px;flex-wrap:wrap}
.chips button{max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;height:26px;font-size:12px}
.im-form .bad{color:#ffad8d}
</style>
