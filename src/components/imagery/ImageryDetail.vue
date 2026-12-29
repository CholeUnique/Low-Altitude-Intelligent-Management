<script setup lang="ts">
import { verifyServiceBoundary } from '@/utils/service-boundary'
import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue'
import { imageryApi, type ImageRecord,type ImageSpot,type SpotResult } from '@/api/imagery'
import { parseBoundary } from '@/utils/imagery-boundary'
import PanelListPager from '@/components/PanelListPager.vue'
import ImageryPreview from './ImageryPreview.vue'

const props=defineProps<{record:ImageRecord;deptId?:string}>()
const emit=defineEmits<{close:[];error:[message:string]}>()
const boundary=computed(()=>{try{return parseBoundary(props.record.boundaryGeojson)}catch{return undefined}})
const loading=ref(false),result=shallowRef<SpotResult>(),spot=shallowRef<ImageSpot>(),page=ref(1)
const kinds={ABNORMAL:'识别图斑',UPLOAD_FEATURE:'上传要素',TOPIC_OBJECT:'专题对象'}
const controller=new AbortController()
const syncStatus=ref('正在核对…')
onMounted(async()=>{
  if (!boundary.value) { syncStatus.value='影像边界缺失或格式异常'; return }
  const issue=await verifyServiceBoundary(props.record.mapServiceId,boundary.value)
  if (!controller.signal.aborted) syncStatus.value=issue || '与地图服务一致'
})
async function query(){
  loading.value=true
  try{
    result.value=await imageryApi.spots(props.record.id,props.deptId,controller.signal)
    page.value=1;spot.value=undefined
  }catch(e){if(!controller.signal.aborted)emit('error',e instanceof Error?e.message:'相交查询失败')}
  finally{loading.value=false}
}
onBeforeUnmount(()=>controller.abort())
</script>
<template>
  <ElDialog class="im-dialog" :model-value="true" title="影像详情" width="min(1060px,96vw)" top="6vh" append-to-body @close="emit('close')">
    <div class="im-columns detail">
      <section><ImageryPreview :boundary="boundary" :image="record" :spot="spot"/></section>
      <section>
        <h3>{{record.name}}</h3>
        <dl>
          <dt>影像日期</dt><dd>{{ record.imageryTime || '未标注' }}</dd>
          <dt>影像编号</dt><dd>{{record.id}}</dd>
          <dt>覆盖面积</dt><dd>{{record.area==null?'—':Number(record.area).toLocaleString()+' ㎡'}}</dd>
          <dt>分辨率</dt><dd>{{record.gsd==null?'—':record.gsd+' 米/像素'}}</dd>
          <dt>地图服务</dt><dd>{{record.serviceType}} · {{record.mapServiceId??'未关联'}}</dd>
          <dt>覆盖边界</dt><dd :class="{bad:syncStatus!=='与地图服务一致'}">{{ syncStatus }}</dd>
          <dt>服务地址</dt><dd>{{record.serviceUrl}}</dd>
          <dt>备注</dt><dd>{{record.remark||'—'}}</dd>
        </dl>
        <div class="im-line"><strong>相交图斑 {{result?.meta.total??''}}</strong><button :disabled="loading" @click="query">{{loading?'查询中…':result?'重新查询':'查询相交图斑'}}</button></div>
        <p v-if="result?.meta.truncated">结果已截断，仅列出返回的 {{result.items.length}} 条</p>
        <p v-if="result && !result.items.length">未查到相交图斑</p>
        <template v-if="result">
          <button v-for="item in result.items.slice((page-1)*5,page*5)" :key="item.spotKind+item.spotId" class="spot" :class="{selected:spot===item}" @click="spot=spot===item?undefined:item">
            <small>{{kinds[item.spotKind]}}</small><span>{{item.name||item.spotNo||item.spotId}}</span><small>{{item.foundTime?.slice(0,10)}}</small>
          </button>
          <PanelListPager v-if="result.items.length>5" v-model="page" :total="result.items.length" :size="5"/>
        </template>
      </section>
    </div>
  </ElDialog>
</template>
<style scoped>
.detail>section:first-child{min-height:360px}
h3,dd{margin:0;overflow-wrap:anywhere}
dl{display:grid;grid-template-columns:78px 1fr;gap:10px;padding:14px 0;border-block:1px solid var(--ui-divider)}
dt{color:var(--ui-muted)}
.detail button.spot{display:flex;align-items:center;gap:10px;width:100%;margin:5px 0;text-align:left}
.spot span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.detail button.selected{background:var(--ui-selected);border-color:var(--ui-accent)}
</style>
