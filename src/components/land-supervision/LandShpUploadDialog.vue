<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import TopicImageFields from '@/components/TopicImageFields.vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import type { MapServiceItem } from '@/api/map-service'
import { Upload } from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import { ApiBusinessError } from '@/api/client'
import { datasetImages,uploadLandShp,importLandDataset,savedLandDatasets,deleteLandDataset,verifyLandDatasetPlacement,type LandShpSceneCode,type LandUploadDataset } from '@/api/land-shp-upload'
import { LAND_WARNING_SCENE } from '@/types/land-supervision'

const props=defineProps<{open:boolean;host?:HTMLElement;sceneCode:LandShpSceneCode;purpose?:'SCOPE';services?:MapServiceItem[]}>()
const emit=defineEmits<{close:[];imported:[count:number]}>()
const user=useUserStore(),warning=computed(()=>props.sceneCode===LAND_WARNING_SCENE)
const scope=computed(()=>props.purpose==='SCOPE')
const uploadTitle=computed(()=>scope.value?'上传监管范围':warning.value?'上传疑似问题图斑':'上传已确认问题图斑')
const files=ref<File[]>([]),name=ref('')
const dataset=ref<LandUploadDataset>(),saved=ref<LandUploadDataset[]>([]),step=ref(''),busy=ref(false),error=ref(''),note=ref(''),uncertain=ref(false)
const before=ref(''),after=ref('')
const images=computed(()=>{
  if(scope.value)return
  if(before.value===after.value||![before.value,after.value].every(id=>props.services?.some(item=>String(item.id)===id)))return
  return {beforeImageId:before.value,afterImageId:after.value}
})
const deleteCandidate=ref<LandUploadDataset>()
const datasetImported=computed(()=>!!(dataset.value?.convertTime||dataset.value?.hasTopicObjects))
const context=computed(()=>`${user.currentUser?.id}:${user.activeDeptId}:${props.sceneCode}:${props.purpose||'ISSUE'}`)
watch(context,()=>{before.value=after.value='';files.value=[];dataset.value=undefined;saved.value=[];uncertain.value=false;deleteCandidate.value=undefined;error.value='';note.value='';name.value=''})
async function readSaved(){
  const captured=context.value
  try{const result=await savedLandDatasets(user.activeDeptId||'',props.sceneCode);if(captured!==context.value)return;saved.value=result.records.filter(item=>item.topicCode===props.sceneCode);if(dataset.value){const latest=saved.value.find(item=>String(item.id)===dataset.value!.id);if(latest?.convertTime||latest?.hasTopicObjects){dataset.value={...latest,id:String(latest.id)};uncertain.value=false;note.value='该数据集已有专题图斑／导入记录，请查看对象列表核对。'}}}
  catch(reason){if(captured===context.value)error.value='已保存数据读取失败：'+(reason instanceof Error?reason.message:String(reason))}
}
watch(()=>props.open,open=>{if(open)void readSaved();else deleteCandidate.value=undefined},{immediate:true})
function choose(event:Event){
  if(busy.value||dataset.value||uncertain.value)return
  const input=event.target as HTMLInputElement
  files.value=Array.from(input.files||[])
  input.value=''
  error.value='';note.value=''
  const shp=files.value.find(file=>/\.shp$/i.test(file.name))
  if(shp&&!name.value.trim())name.value=shp.name.replace(/\.shp$/i,'').slice(0,100)
}
async function submit(){
  if(busy.value)return
  if(datasetImported.value){note.value='该数据集已导入当前专题，请点击“完成”返回地图。';return}
  if(uncertain.value||dataset.value?.importStateUnknown){error.value='导入状态尚未确认，请先刷新已保存数据，避免重复导入。';return}
  if(!scope.value&&!images.value){error.value='请选择不同的前期和后期影像。';return}
  if(!dataset.value&&!files.value.length){error.value='请先选择 Shapefile 文件组。';return}
  busy.value=true;error.value='';note.value=''
  const captured=context.value,scene=props.sceneCode,dept=user.activeDeptId||''
  let sending:'upload'|'import'='upload'
  try{
    if(!dataset.value){step.value='正在上传并保存数据集…';dataset.value=await uploadLandShp(dept,scene,files.value,name.value,images.value)}
    if(captured!==context.value)return
    sending='import';step.value=`数据集 ${dataset.value.datasetNo} 已保存，正在导入专题…`
    const count=await importLandDataset(dept,scene,dataset.value.id,undefined,props.purpose,images.value)
    if(captured!==context.value)return
    if(!Number.isInteger(count)||count<1)throw new Error('导入已受理，但没有返回有效的导入数量，请先核对专题对象列表。')
    if(count!==dataset.value.featureCount){emit('imported',count);throw new Error(`后端仅返回导入 ${count} / ${dataset.value.featureCount} 个要素，请核对专题对象，勿重复导入。`)}
    step.value='已保存，正在核验后端返回的图斑位置…'
    await verifyLandDatasetPlacement(dept,scene,dataset.value.id,count,undefined,props.purpose)
    note.value=scope.value?`已导入 ${count} 个监管范围，不会生成疑似图斑或任务。`:`已导入 ${count} 个${warning.value?'疑似问题':'已确认问题'}图斑；尚未生成任务。`
    dataset.value={...dataset.value,hasTopicObjects:true,importStateUnknown:false};emit('imported',count);await readSaved()
  }catch(reason){
    if(captured!==context.value)return
    uncertain.value=!(reason instanceof ApiBusinessError)
    error.value=(reason instanceof Error?reason.message:'上传失败')+(dataset.value?' 数据集已保存。':'')+(uncertain.value?' 请求结果尚未确认，请刷新已保存数据并核对专题对象，勿重复提交。':sending==='import'?' 可重试导入，无需再次上传。':'')
  }finally{busy.value=false;step.value=''}
}
function resume(item:LandUploadDataset){if(busy.value||item.convertTime||item.hasTopicObjects||item.importStateUnknown||(uncertain.value&&dataset.value))return;const pair=datasetImages(item);before.value=String(pair?.beforeImageId||'');after.value=String(pair?.afterImageId||'');files.value=[];dataset.value={...item,id:String(item.id)};uncertain.value=false;error.value='';note.value='继续导入已有数据集，无需重新上传。'}
function reset(){if(busy.value||uncertain.value)return;dataset.value=undefined;files.value=[];note.value='';error.value=''}
async function removeDataset(){
  if(!deleteCandidate.value||busy.value)return
  const id=String(deleteCandidate.value.id);busy.value=true;error.value='';step.value='正在删除数据集…'
  try{await deleteLandDataset(id);if(dataset.value?.id===id){dataset.value=undefined;files.value=[];uncertain.value=false}deleteCandidate.value=undefined;note.value='上传数据集已删除；已导入的专题图斑需在图斑详情中单独删除。';await readSaved()}
  catch(reason){deleteCandidate.value=undefined;error.value=reason instanceof Error?reason.message:'删除失败'}finally{busy.value=false;step.value=''}
}
</script>
<template>
  <Teleport :to="host || 'body'"><div v-if="open" class="land-dialog-mask"><form class="land-dialog land-shp-dialog" role="dialog" aria-modal="true" :aria-label="uploadTitle" @submit.prevent="submit"><header><h2>{{ uploadTitle }}</h2><button type="button" :disabled="busy" aria-label="关闭图斑上传" @click="emit('close')">×</button></header>
    <p>保存至后端，当前专题用户可共享查看。{{ scope?'按“监管范围”导入，仅作范围展示，不作为疑似问题或生成任务。':warning?'按“疑似问题”导入，人工审核后生成核查任务。':'按“已确认问题”导入，可逐图斑生成整改任务。' }}</p>
    <template v-if="!dataset"><p>请上传面／多面 Shapefile 数据：至少选择同名的 .shp、.dbf、.prj，建议同时选择 .shx、.cpg。<br/>坐标系需为 CGCS2000 / 3°高斯-克吕格 120°中央经线（EPSG:4549），且与 .prj 一致。<br/>请选择组件文件，不支持 ZIP；几何、属性及数据量由后端校验。</p><label class="land-shp-file"><Upload/><span>选择 Shapefile 文件组</span><input type="file" accept=".shp,.dbf,.shx,.prj,.cpg" multiple :disabled="busy||uncertain" @change="choose"/></label><ul v-if="files.length"><li v-for="file in files" :key="file.name">{{ file.name }}</li></ul><label>数据集名称<input v-model="name" maxlength="100" :disabled="busy||uncertain"/></label></template>
    <p v-else>已保存数据集：<b>{{ dataset.datasetName }}</b> · {{ dataset.datasetNo }} · {{ dataset.featureCount }} 个要素</p>
    <TopicImageFields v-if="!scope&&!datasetImported" v-model:before="before" v-model:after="after" :options="services||[]" :disabled="busy||uncertain" />
    <p v-if="!scope&&dataset&&!images&&!datasetImported">请选择前期和后期影像后继续导入。</p>
    <p v-if="busy" class="land-shp-progress" role="status"><i/>{{ step }}</p><p v-if="error" class="land-error" role="alert">{{ error }}</p><p v-if="note" role="status">{{ note }}</p>
    <details class="land-shp-saved"><summary>已保存数据集（最近 200 条）</summary><button type="button" :disabled="busy" @click="readSaved">刷新已保存数据</button><p v-if="!saved.length">当前专题暂无已保存数据集。</p><article v-for="item in saved" :key="item.id"><span>{{ item.datasetName }} · {{ item.featureCount }} 个 · {{ item.datasetNo }}</span><button type="button" :disabled="busy||!!item.convertTime||item.hasTopicObjects||item.importStateUnknown||(uncertain&&!!dataset)" @click="resume(item)">{{ item.hasTopicObjects?'已有专题图斑':item.convertTime?'已有导入记录':item.importStateUnknown?'导入状态未确认':'继续导入' }}</button><button type="button" :disabled="busy" @click="deleteCandidate=item">删除数据集</button></article></details>
    <footer><button v-if="dataset&&!uncertain" type="button" :disabled="busy" @click="reset">上传另一组</button><button type="button" :disabled="busy" @click="emit('close')">{{ datasetImported?'完成':'关闭' }}</button><button v-if="!datasetImported" type="submit" class="primary" :disabled="busy||uncertain||dataset?.importStateUnknown||(!dataset&&!files.length)||(!scope&&!images)">{{ busy?'正在处理…':dataset?'导入当前专题':'保存并导入专题' }}</button></footer>
  </form></div></Teleport>
  <StatusConfirmDialog :open="!!deleteCandidate" action="delete" subject="上传数据集" :target="deleteCandidate?.datasetName || ''"
    description="确认后该上传数据集及其要素将被逻辑删除；已导入专题的图斑不会据此自动清除，需在图斑详情中单独删除。"
    :busy="busy" @cancel="deleteCandidate=undefined" @confirm="removeDataset" />
</template>
<style scoped>
.land-shp-dialog{width:min(640px,94vw);background:#12384b;color-scheme:dark}.land-shp-file{display:flex!important;align-items:center;justify-content:center;gap:8px;padding:16px;border:1px dashed #5fa4b8;border-radius:8px;background:#0b2e41;cursor:pointer}.land-shp-file>svg{width:20px;height:20px}.land-shp-file>input{max-width:270px}.land-shp-dialog ul{margin:0;padding-left:20px;overflow-wrap:anywhere;font-size:12px}.land-shp-saved{padding-top:12px;border-top:1px solid #76b5cd40;font-size:12px}.land-shp-saved summary{cursor:pointer;margin-bottom:10px}.land-shp-saved article{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #76b5cd20}.land-shp-saved span{min-width:0;overflow-wrap:anywhere}.land-shp-saved button{flex:none}.land-shp-progress{display:flex;gap:8px;align-items:center}.land-shp-progress i{width:14px;height:14px;border:2px solid #54c5df40;border-top-color:#54dceb;border-radius:50%;animation:land-upload-spin 1s linear infinite;flex:none}@keyframes land-upload-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.land-shp-progress i{animation:none}}
</style>
<style scoped>
.land-shp-file{position:relative;overflow:hidden;min-height:32px}.land-shp-file>input{position:absolute;inset:0;width:100%;height:100%;max-width:none;opacity:0;cursor:pointer}.land-shp-file:focus-within{outline:2px solid #4ecfe2;outline-offset:2px}
</style>
