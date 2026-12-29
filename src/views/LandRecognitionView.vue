<script setup lang="ts">
import { useMapFullscreen } from '@/composables/useMapFullscreen'
import { useFillPage } from '@/composables/useFillPage'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getTaskWorkflow, type TaskWorkflow } from '@/api/task-workflow'
import { myTaskWorkState } from '@/utils/task-workflow-state'
import { Refresh, Plus, Upload } from '@element-plus/icons-vue'
import LandSceneMap from '@/components/land-supervision/LandSceneMap.vue'
import { readDatasetImages } from '@/api/land-shp-upload'
import { selectedPeriods, topicImages } from '@/utils/topic-imagery'
import { applyMapPeriodNames, loadMapPeriodNames } from '@/utils/map-service-periods'
import LandShpUploadDialog from '@/components/land-supervision/LandShpUploadDialog.vue'
import TaskLocationPreview from '@/components/TaskLocationPreview.vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import PanelCollapseToggle from '@/components/PanelCollapseToggle.vue'
import SpotInfoEditDialog from '@/components/SpotInfoEditDialog.vue'
import TopicImageryDialog from '@/workspace-components/spot-identification/TopicImageryDialog.vue'
import ManualSpotCreatePanel from '@/workspace-components/spot-identification/ManualSpotCreatePanel.vue'
import RecognitionMapWindow from '@/components/land-supervision/RecognitionMapWindow.vue'
import SpotDistributionMap, {type ComparisonPeriod,type SpotDrawingMode} from '@/workspace-components/spot-identification/SpotDistributionMap.vue'
import type {RecognitionSpotAddInput,RecognitionSpotCreateResult} from '@/api/recognition-spot'
import SpotDateTimePicker from '@/workspace-components/spot-identification/SpotDateTimePicker.vue'
import { useLandSupervisionStore } from '@/stores/land-supervision'
import { useUserStore } from '@/stores/user'
import { listEnabledMapServices, type MapServiceItem } from '@/api/map-service'
import { getBizSceneAssignees, getBizSceneList } from '@/api/scene'
import { getRecognitionSpotTypes, type RecognitionAbnormalTypeOption } from '@/api/recognition-spot'
import { updateLandRecognition, updateLandRecognitionInfo, saveLandRecognition, deleteUploadedLandObject, createLandRecognitionTask, getLandRecognitionPage, getLandRecognitionDetail, LandSpotAlreadyLinkedError, type LandRecognitionItem } from '@/api/land-recognition'
import { ApiBusinessError } from '@/api/client'
import { apiErrorMessage } from '@/utils/api-error-message'
import { landPolygons } from '@/utils/land-supervision-adapter'
import { formatLandTime } from '@/utils/land-supervision'
import { topicRole } from '@/utils/geographic-topic'
import { LAND_WARNING_SCENE, type LandSceneCode, type LandGeometry } from '@/types/land-supervision'
import '@/styles/land-supervision.scss'
import '@/styles/land-recognition.scss'

const LandMeshModelView=defineAsyncComponent(()=>import('@/components/land-supervision/LandMeshModelView.vue'))
const threeDimensional=ref(false)
const props=defineProps<{sceneCode:LandSceneCode}>()
const user=useUserStore(),store=useLandSupervisionStore(),router=useRouter()
watch(()=>[props.sceneCode,user.activeDeptId],()=>{threeDimensional.value=false})
const imageryRoot = ref<HTMLElement>()
const imageryGroup = { root: imageryRoot, ...useMapFullscreen(imageryRoot) }
const uploadOpen=ref(false),deleteOpen=ref(false)
const listCollapsed=ref(false),detailCollapsed=ref(false)
const infoEditOpen=ref(false), infoEditBusy=ref(false), infoEditError=ref('')
const warning=computed(()=>props.sceneCode===LAND_WARNING_SCENE)
const services=ref<MapServiceItem[]>([]),types=ref<RecognitionAbnormalTypeOption[]>([])
const records=ref<LandRecognitionItem[]>([]),active=ref<LandRecognitionItem>(),keyword=ref(''),status=ref<number|''>(''),pageNum=ref(1),total=ref(0)
const loading=ref(false),busy=ref(false),error=ref(''),message=ref(''),contextError=ref(''),owner=ref('')
const datasetReferences=new Map<string,ReturnType<typeof readDatasetImages>>()
const beforeId=ref(''),afterId=ref(''),title=ref(''),description=ref(''),abnormalType=ref(''),foundTime=ref(''),priority=ref(1)
const taskFlow=ref<TaskWorkflow>()
const canOpenTask=computed(()=>user.currentUser?.role!=='ADMIN'&&!!active.value?.taskId&&!!myTaskWorkState(taskFlow.value,String(user.currentUser?.id||'')))
let flowVersion=0
watch(()=>[active.value?.taskId,user.currentUser?.id,user.activeDeptId],async()=>{
  const request=++flowVersion;taskFlow.value=undefined
  const id=active.value?.taskId
  if(!id)return
  try{const flow=await getTaskWorkflow(id);if(request===flowVersion&&alive)taskFlow.value=flow}catch{/* 无法验证参与身份时不显示工作台入口。 */}
})
const taskName=ref(''),taskSource=ref<LandRecognitionItem>()
const imageryDialog=ref(false)
const creatingSpot=ref(false),creationCoordinates=ref<Array<[number,number]>>([]),drawingPeriod=ref<number>(),creationMapServiceIds=ref<Array<string|number>>([])
const savedNewSpot=ref<LandRecognitionItem>()
const taskNameSource=ref('')
const sceneName=computed(()=>warning.value?'新增违法违规用地智能预警':'全程监测违法违规用地整改')
const sceneDepartment=ref<{id:string;name:string}>()
const operationDeptId=computed(()=>sceneDepartment.value?.id||user.activeDeptId)
const executingDeptName=computed(()=>sceneDepartment.value?.name||'场景所属部门读取中…')
const sourceLabel=(item:LandRecognitionItem)=>item.sourceType==='UPLOAD'?'SHP 上传':['DRAW','HAND_DRAW'].includes(item.sourceType||'')?'人工圈定':item.sourceType==='RECOGNITION'?'识别导入':'后台专题对象'
const editingId=ref(''),editingSource=ref<LandRecognitionItem>()
const draft=ref<LandGeometry>(),drawing=ref(false),uncertain=ref(false),dispatchOpen=ref(false)
const map=ref<InstanceType<typeof LandSceneMap>>(),focus=ref<LandGeometry>(),view=ref<{center:[number,number];zoom:number;source:symbol}>()
let version=0,detailVersion=0,alive=true
const canWrite=computed(()=>user.hasPermission('special-analysis')&&!store.demo&&!!sceneDepartment.value
  &&(!user.activeDeptId||String(user.activeDeptId)===sceneDepartment.value.id))
const canCreateActive=computed(()=>warning.value||active.value?.sourceType==='UPLOAD')
const canGenerateTask=computed(()=>!!active.value&&!active.value.taskId&&[-1,0].includes(active.value.handleStatus)&&canCreateActive.value&&!draft.value&&!creatingSpot.value&&!drawing.value)
const canEditActive=computed(()=>!!active.value&&canWrite.value&&!active.value.taskId&&canCreateActive.value
  &&[-1,0].includes(active.value.handleStatus)&&!active.value.geometryIssue&&Number.isInteger(active.value.version)&&!!landPolygons(active.value.boundaryGeoJson))
const geometry=computed(()=>draft.value||landPolygons(active.value?.boundaryGeoJson))
const featureCollection=computed(()=>geometry.value?{type:'FeatureCollection' as const,features:[{type:'Feature' as const,geometry:geometry.value,properties:{}}]}:undefined)
const before=computed(()=>services.value.find(item=>String(item.id)===beforeId.value)),after=computed(()=>services.value.find(item=>String(item.id)===afterId.value))
const canSave=computed(()=>canWrite.value&&!busy.value&&!drawing.value&&!uncertain.value&&!!draft.value&&!!title.value.trim()
  &&(editingId.value?canEditActive.value&&Number.isInteger(editingSource.value?.version)
    :warning.value&&!!description.value.trim()&&!!abnormalType.value&&!!beforeId.value&&!!afterId.value&&beforeId.value!==afterId.value))
const statusOptions=[{value:-1,label:'待生成任务'},{value:0,label:'可生成任务'},{value:1,label:'已生成任务'},{value:4,label:'审核驳回'}]
const spotStatus=(spot:LandRecognitionItem)=>spot.taskId?1:spot.handleStatus
const statusLabel=(spot:LandRecognitionItem)=>statusOptions.find(item=>item.value===spotStatus(spot))?.label||'未知状态'
const canEditSpotInfo=computed(()=>{
  const spot=active.value
  if(!spot||busy.value||detailCollapsed.value||infoEditBusy.value)return false
  if(!(user.currentUser?.role==='ADMIN'||user.isActiveDepartmentAdmin))return false
  if(!Number.isInteger(spot.version)||!spot.boundaryGeoJson)return false
  return true
})
function openSpotInfoEditor(){if(!canEditSpotInfo.value)return;infoEditError.value='';infoEditOpen.value=true}
async function saveSpotInfo(value:{title:string;description:string}){
  const spot=active.value
  if(!spot||!canEditSpotInfo.value||infoEditBusy.value)return
  const deptId=String(user.activeDeptId||'')
  if(!deptId){infoEditError.value='当前图斑缺少处理部门，无法保存。';return}
  infoEditBusy.value=true;infoEditError.value=''
  try{
    const updated=await updateLandRecognitionInfo({deptId,id:spot.id,sceneCode:props.sceneCode,version:spot.version!,rawRemark:spot.rawRemark,geometryGeojson:JSON.stringify(spot.boundaryGeoJson),title:value.title,description:value.description})
    active.value={...spot,...updated}
    const index=records.value.findIndex(item=>item.id===spot.id)
    if(index>=0)records.value[index]={...records.value[index]!,...updated}
    infoEditOpen.value=false;message.value='图斑信息已更新'
  }catch(reason){infoEditError.value=apiErrorMessage(reason,'图斑信息更新失败，请稍后重试。')}
  finally{infoEditBusy.value=false}
}
const statusRows=ref<LandRecognitionItem[]>()
const statuses=computed(()=>statusOptions.filter(option=>option.value===status.value||statusRows.value?.some(item=>spotStatus(item)===option.value)))
let appliedKeyword=''
const statusLoading=ref(false)
async function prepareStatuses(open:boolean){
  if(!open||statusRows.value||loading.value||statusLoading.value)return
  const request=version
  statusLoading.value=true
  try{
    const page=await getLandRecognitionPage({deptId:operationDeptId.value,sceneCode:props.sceneCode,keyword:appliedKeyword||undefined,pageNum:1,pageSize:200,allForStatus:true})
    if(request===version&&alive)statusRows.value=page.records
  }catch(reason){if(request===version)error.value=reason instanceof Error?reason.message:'图斑状态读取失败'}
  finally{if(request===version)statusLoading.value=false}
}
const recordPanel=ref<HTMLElement>(),pageSize=ref(10)
useFillPage(recordPanel, pageNum, pageSize, () => total.value, () => loadPage(true), ':scope > button')
async function loadPage(reuse=false,preferred?:LandRecognitionItem){
  const request=++version;loading.value=true;statusLoading.value=false;error.value=''
  if(!reuse){
    statusRows.value=undefined
    appliedKeyword=keyword.value.trim()
  }
  try{
    if(!statusRows.value){
      const allForStatus=status.value!==''
      const page=await getLandRecognitionPage({deptId:operationDeptId.value,sceneCode:props.sceneCode,keyword:appliedKeyword||undefined,allForStatus,pageNum:pageNum.value,pageSize:pageSize.value})
      if(request!==version||!alive)return
      if(allForStatus||page.records.length===Number(page.total))statusRows.value=page.records
      else{
        records.value=page.records
        total.value=page.total
      }
    }
    if(statusRows.value){
      const matching=statusRows.value.filter(item=>status.value===''||spotStatus(item)===status.value)
      total.value=matching.length
      pageNum.value=Math.min(pageNum.value,Math.max(1,Math.ceil(matching.length/pageSize.value)))
      records.value=matching.slice((pageNum.value-1)*pageSize.value,pageNum.value*pageSize.value)
    }
    if(preferred)active.value={...records.value.find(item=>item.id===preferred.id),...preferred}
    if(active.value&&!preferred){const item=records.value.find(item=>item.id===active.value?.id);if(item)active.value={...active.value,...item,geometryIssue:item.geometryIssue||active.value.geometryIssue,boundaryGeoJson:item.boundaryGeoJson||active.value.boundaryGeoJson};else if(!draft.value&&!drawing.value&&!dispatchOpen.value&&!creatingSpot.value)active.value=undefined}if(!active.value&&!draft.value&&!drawing.value&&!creatingSpot.value&&records.value[0])await choose(records.value[0])}
  catch(reason){if(request===version)error.value=reason instanceof Error?reason.message:'图斑列表读取失败'}
  finally{if(request===version)loading.value=false}
}
async function initialize(){
  contextError.value='';sceneDepartment.value=undefined
  const sceneCode=props.sceneCode,activeDeptId=user.activeDeptId
  try{
    const scenes=(await getBizSceneList({deptId:activeDeptId,status:1})).filter(item=>item.sceneCode===sceneCode)
    if(!alive||props.sceneCode!==sceneCode||user.activeDeptId!==activeDeptId)return
    if(scenes.length!==1||scenes[0]?.deptId==null)throw new Error('当前场景所属部门未明确配置，已停止保存和生成任务。')
    const scene=scenes[0]!,id=String(scene.deptId)
    if(activeDeptId&&String(activeDeptId)!==id)throw new Error('当前部门与场景所属部门不一致，请切换部门后重试。')
    sceneDepartment.value={id,name:scene.deptName||user.currentUser?.deptList?.find(item=>String(item.deptId)===id)?.deptName||`部门 #${id}`}
  }catch(reason){if(alive)contextError.value=reason instanceof Error?reason.message:'场景所属部门读取失败';return}
  const results=await Promise.allSettled([listEnabledMapServices(operationDeptId.value),getRecognitionSpotTypes(props.sceneCode),getBizSceneAssignees(operationDeptId.value,props.sceneCode),loadMapPeriodNames()])
  if(!alive)return
    const [imageResult,typeResult,ownerResult,periodResult]=results,issues:string[]=[]
    if(imageResult.status==='fulfilled'){
      const periodNames=periodResult.status==='fulfilled'?periodResult.value:new Map<string,string>()
      services.value=topicImages(applyMapPeriodNames(imageResult.value.filter(item=>topicRole(item,[])==='imagery'),periodNames))
    }else issues.push('影像目录读取失败')
  if(typeResult.status==='fulfilled')types.value=typeResult.value;else issues.push('异常类型读取失败')
  if(ownerResult.status==='fulfilled')owner.value=ownerResult.value.find(item=>item.sceneCode===props.sceneCode)?.assigneeName||'';else issues.push('场景负责人读取失败')
  contextError.value=issues.join('；');await loadPage()
}
function setMap(instance:unknown){map.value=instance as InstanceType<typeof LandSceneMap>|undefined}
function search(){pageNum.value=1;void loadPage()}
function start(kind:'plot'|'region'){
  if(busy.value||!warning.value||kind!=='plot')return
  error.value='';message.value=''
  if(uncertain.value){error.value='上次保存结果尚未确认，请先刷新图斑列表核对已保存图斑。';return}
  threeDimensional.value=false
  imageryDialog.value=true
}
function confirmImagery(before:string,after:string){
  if(!imageryDialog.value||busy.value||!warning.value||!canWrite.value||uncertain.value)return
  if(before===after||![before,after].every(id=>id&&services.value.some(service=>String(service.id)===id)))return
  imageryDialog.value=false
  detailCollapsed.value=false
  beforeId.value=before
  afterId.value=after
  detailVersion++;active.value=undefined;savedNewSpot.value=undefined;taskSource.value=undefined;dispatchOpen.value=false;taskNameSource.value='';focus.value=undefined;editingId.value='';editingSource.value=undefined;draft.value=undefined;title.value='';description.value='';abnormalType.value='';foundTime.value='';drawing.value=false;view.value=undefined
  creationCoordinates.value=[]
  drawingPeriod.value=undefined
  creationMapServiceIds.value=[before,after]
  creatingSpot.value=true
  drawing.value=true
}
const creationScenes=computed(()=>[{id:props.sceneCode,code:props.sceneCode,name:sceneName.value,shortName:sceneName.value,description:'',enabled:true}])
const creationPeriods=computed<ComparisonPeriod[]>(()=>[beforeId.value,afterId.value].map((id,index)=>{const service=services.value.find(item=>String(item.id)===id);return service?{number:index+1,label:service.name,kind:'map-service',mapService:service}:{number:index+1,label:'请选择影像',kind:'empty'}}))
const creationGeometry=computed<LandGeometry|undefined>(()=>!drawing.value&&creationCoordinates.value.length>=3
  ?{type:'Polygon',coordinates:[[...creationCoordinates.value,creationCoordinates.value[0]!]]}:undefined)
function updateCreationGeometry(shape:LandGeometry){
  if(!creatingSpot.value||drawing.value||busy.value||uncertain.value||shape.type!=='Polygon')return
  const ring=shape.coordinates[0]
  if(ring&&ring.length>=4)creationCoordinates.value=ring.slice(0,-1).map(point=>[point[0]!,point[1]!])
}
function creationDrawingMode(period:ComparisonPeriod):SpotDrawingMode {if(period.kind!=='map-service')return drawing.value?'blocked':'off';if(!drawing.value)return 'off';return drawingPeriod.value==null?'available':drawingPeriod.value===period.number?'active':'blocked'}
function startCreationDrawing(){if(!beforeId.value||!afterId.value||beforeId.value===afterId.value)return;creationCoordinates.value=[];drawingPeriod.value=undefined;drawing.value=true}
function addCreationPoint(period:number,point:[number,number]){if(!drawing.value||(drawingPeriod.value!=null&&drawingPeriod.value!==period))return;drawingPeriod.value=period;creationCoordinates.value=[...creationCoordinates.value,point]}
function undoCreationPoint(){creationCoordinates.value=creationCoordinates.value.slice(0,-1);if(!creationCoordinates.value.length)drawingPeriod.value=undefined}
function clearCreationDrawing(){creationCoordinates.value=[];drawingPeriod.value=undefined}
function finishCreationDrawing(){if(creationCoordinates.value.length>=3)drawing.value=false}
function selectCreationImages(ids:Array<string|number>){creationMapServiceIds.value=ids;beforeId.value=String(ids[0]||'');afterId.value=String(ids[1]||ids[0]||'')}
async function persistNewSpot(input:RecognitionSpotAddInput):Promise<RecognitionSpotCreateResult>{
  if(!warning.value||!canWrite.value||input.sceneCode!==props.sceneCode)throw new Error('当前场景不能手工新增疑似图斑。')
  if(uncertain.value)throw new Error('上次保存结果尚未确认，请刷新列表核对，勿重复保存。')
  busy.value=true;error.value='';message.value=''
  try{const spot=await saveLandRecognition({...input,deptId:operationDeptId.value,title:input.title?.trim(),abnormalTypeName:types.value.find(item=>item.code===input.abnormalType)?.name,regionIds:[],beforeImageId:String(input.mapServiceIds[0]||''),afterImageId:String(input.mapServiceIds[1]||input.mapServiceIds[0]||'')});if(!alive)throw new Error('页面已切换，请在专题列表核对保存结果。');savedNewSpot.value=spot;return {count:1,spotNos:[spot.spotNo]}}
  catch(reason){if(!(reason instanceof ApiBusinessError)&&!(reason instanceof LandSpotAlreadyLinkedError))uncertain.value=true;throw reason}finally{busy.value=false}
}
async function newSpotCreated(){const spot=savedNewSpot.value;if(!spot)return;creatingSpot.value=false;drawing.value=false;creationCoordinates.value=[];active.value=spot;focus.value=landPolygons(spot.boundaryGeoJson);taskSource.value=undefined;dispatchOpen.value=false;message.value='图斑已保存。';pageNum.value=1;await loadPage(false,spot)}
function openTaskDialog(spot=active.value){
  if(!spot||!canWrite.value||busy.value||draft.value||creatingSpot.value||drawing.value||spot.taskId||spot.geometryIssue||spot.sceneCode!==props.sceneCode||![-1,0].includes(spot.handleStatus)||(!warning.value&&spot.sourceType!=='UPLOAD'))return
  taskSource.value={...spot};dispatchOpen.value=true
}

function drawn(kind:'region'|'plot',polygon:GeoJSON.Polygon){
  if(kind!=='plot'||(!warning.value&&!editingId.value))return
  detailVersion++;drawing.value=false;draft.value=polygon;error.value='';message.value=''
}
async function choose(item:LandRecognitionItem){
  if(busy.value||draft.value||drawing.value||creatingSpot.value)return
  detailCollapsed.value=false
  const request=++detailVersion;active.value=item;error.value='';message.value=''
  try{const detail=await getLandRecognitionDetail({deptId:operationDeptId.value,id:item.id});if(request!==detailVersion||!alive)return;if(detail.sceneCode!==props.sceneCode)throw new Error('图斑所属场景不一致');active.value={...detail,area:detail.area??item.area};const shape=landPolygons(detail.boundaryGeoJson);if(shape)focus.value=shape;
    beforeId.value=afterId.value=''
    let ids=detail.mapServices.map(item=>String(item.id))
    const datasetId=detail.sourceDatasetId
    if(!ids.length&&datasetId){
      if(!datasetReferences.has(datasetId)){
        datasetReferences.set(datasetId,readDatasetImages(operationDeptId.value||'',props.sceneCode,datasetId)
          .catch(reason=>{datasetReferences.delete(datasetId);throw reason}))
      }
      const images=await datasetReferences.get(datasetId)
      if(request!==detailVersion||!alive)return
      if(images)ids=[images.beforeImageId,images.afterImageId]
    }
    const resolve=(id?:string)=>id?selectedPeriods(services.value,[id])[0]||'':''
    beforeId.value=resolve(detail.beforeImageId||ids[0])
    afterId.value=resolve(detail.afterImageId||ids[1])
    if(datasetId&&(!beforeId.value||!afterId.value))message.value='未找到完整的参考影像，请手动选择前后期影像。'
  }
  catch(reason){if(request===detailVersion)error.value=reason instanceof Error?reason.message:'图斑详情读取失败'}
}
async function save(){
  if(!canSave.value||!draft.value)return
  if(editingId.value&&(active.value?.taskId||editingSource.value?.taskId)){error.value='图斑已关联任务，不能修改边界。';return}
  busy.value=true;error.value='';message.value=''
  try{const editing=!!editingId.value;const persist=editing?updateLandRecognition:saveLandRecognition;const spot=await persist({id:editingId.value,version:editingSource.value?.version ?? -1,rawRemark:editingSource.value?.rawRemark,deptId:operationDeptId.value,sceneCode:props.sceneCode,title:title.value.trim(),description:description.value.trim(),abnormalType:abnormalType.value,abnormalTypeName:types.value.find(item=>item.code===abnormalType.value)?.name,regionIds:editing?editingSource.value?.regionIds||[]:[],beforeImageId:beforeId.value||undefined,afterImageId:afterId.value,foundTime:foundTime.value||undefined,mapServiceIds:[...new Set([beforeId.value,afterId.value].filter(Boolean))],geometryGeojson:JSON.stringify(draft.value)});if(!alive)return;draft.value=undefined;editingId.value='';editingSource.value=undefined;active.value=spot;focus.value=landPolygons(spot.boundaryGeoJson);message.value=editing?'图斑已更新。':'图斑已保存。';pageNum.value=1;await loadPage(false,spot)}
  catch(reason){if(!(reason instanceof ApiBusinessError)&&!(reason instanceof LandSpotAlreadyLinkedError))uncertain.value=true;error.value=(reason instanceof ApiBusinessError&&reason.code==='10820'?'此图斑已被其他人修改，请取消编辑并重新读取后再调整。':reason instanceof Error?reason.message:'保存失败')+(uncertain.value?' 请刷新图斑列表核对，勿重复保存。':'')}
  finally{busy.value=false}
}
function editBoundary(){
  if(!canEditActive.value||!active.value||busy.value||drawing.value||creatingSpot.value||uncertain.value)return
  if(!Number.isInteger(active.value.version)){error.value='图斑缺少版本号，请刷新后重试。';return}
  const shape=landPolygons(active.value.boundaryGeoJson);if(!shape){error.value='当前图斑没有有效边界。';return}
  threeDimensional.value=false
  editingId.value=active.value.id;editingSource.value={...active.value};draft.value=JSON.parse(JSON.stringify(shape));focus.value=shape
  title.value=active.value.title;description.value=active.value.description;abnormalType.value=active.value.abnormalType;foundTime.value=active.value.foundTime||''
  message.value='可拖动顶点或重绘边界，保存后更新图斑。'
}
async function createTask(){
  const source=taskSource.value||active.value
  if(!source||!dispatchOpen.value||busy.value||!canWrite.value||draft.value||creatingSpot.value||drawing.value||!taskName.value.trim())return
  if(!warning.value&&source.sourceType!=='UPLOAD'){error.value='整改任务仅接收预警转接任务或上传的已确认图斑。';return}
  busy.value=true;error.value='';message.value=''
  try{const task=await createLandRecognitionTask(operationDeptId.value||'',props.sceneCode,source.id,priority.value,taskName.value.trim(),{beforeImageId:beforeId.value||undefined,afterImageId:afterId.value||undefined});dispatchOpen.value=false;active.value={...source,taskId:task.id,handleStatus:1};message.value='任务已创建';await loadPage(false,active.value)}
  catch(reason){error.value=reason instanceof Error?reason.message:'任务创建失败';try{active.value=await getLandRecognitionDetail({deptId:operationDeptId.value,id:source.id})}catch{/* Keep the known source ID for an explicit refresh. */}}finally{busy.value=false}
}
function openTask(){if(canOpenTask.value&&active.value?.taskId)void router.push({name:'workspace',params:{sceneId:props.sceneCode,taskId:active.value.taskId}})}
function openTaskDetail(){if(active.value?.taskId)void router.push({name:'task-detail',params:{taskId:active.value.taskId},query:{returnTo:router.currentRoute.value.fullPath}})}
async function afterImport(){await loadPage()}
async function deleteObject(){
  if(!active.value||busy.value||!canWrite.value)return
  busy.value=true;error.value=''
  try{await deleteUploadedLandObject(operationDeptId.value||'',props.sceneCode,active.value.id);active.value=undefined;focus.value=undefined;deleteOpen.value=false;await afterImport();message.value='上传图斑已删除，上传数据集可在上传窗口中单独删除。'}
  catch(reason){deleteOpen.value=false;error.value=reason instanceof Error?reason.message:'删除失败'}finally{busy.value=false}
}

function discard(){const edited=!!editingId.value;creatingSpot.value=false;creationCoordinates.value=[];drawingPeriod.value=undefined;drawing.value=false;map.value?.stop();draft.value=undefined;editingId.value='';editingSource.value=undefined;uncertain.value=false;error.value='';message.value='';if(edited&&active.value)void choose(active.value);else if(!active.value&&records.value[0])void choose(records.value[0])}
watch(status,()=>{pageNum.value=1;void loadPage(true)})
watch(dispatchOpen,open=>{const source=taskSource.value||active.value;if(open&&source&&taskNameSource.value!==source.id){taskName.value=`${source.title.slice(0,140)} · ${source.spotNo}`;taskNameSource.value=source.id}})
void initialize()
onBeforeUnmount(()=>{alive=false;version++;detailVersion++})
</script>
<template>
  <section class="land-topic land-recognition" :aria-label="warning?'违法用地预警识别':'确认违法用地识别'">
    <OperationToast v-model="error" type="error" />
    <OperationToast v-model="message" type="success" />
    <p v-if="contextError" class="land-error" role="alert">{{ contextError }}</p>
    <p v-if="!canWrite" class="land-error">{{ store.demo?'请退出交互演示后使用真实识别与创建功能。':'当前账号可查看；保存、审核及生成任务需专题分析权限。' }}</p>
    <TopicImageryDialog v-if="imageryDialog" :services="services" :before="beforeId" :after="afterId"
      @cancel="imageryDialog=false" @confirm="confirmImagery" />
  <div class="land-recognition-layout" :class="{ 'is-list-collapsed': listCollapsed, 'is-detail-collapsed': detailCollapsed && !creatingSpot }">
      <aside class="land-panel land-recognition-list"><header><h2>识别图斑</h2><div class="land-recognition-header-tools"><span>{{ total }} 个</span><PanelCollapseToggle side="left" label="识别图斑" :collapsed="listCollapsed" @toggle="listCollapsed = !listCollapsed" /></div></header><form class="land-recognition-search" @submit.prevent="search"><input v-model="keyword" placeholder="图斑名称、编号" aria-label="搜索识别图斑" /><button>搜索</button></form><ElSelect v-model="status" :loading="statusLoading" :disabled="loading||busy||!!draft||drawing||creatingSpot" @visible-change="prepareStatuses" :empty-values="[null,undefined]" class="system-select" popper-class="system-select-options" aria-label="图斑状态"><ElOption value="" label="全部状态"/><ElOption v-for="item in statuses" :key="item.value" :value="item.value" :label="item.label"/></ElSelect><div ref="recordPanel" class="land-recognition-records" :aria-busy="loading"><p v-if="loading">正在读取图斑…</p><p v-else-if="!records.length">{{ status!==''?'没有符合该状态的图斑。':warning?'暂无识别图斑，请选择影像并人工圈定。':'暂无已确认图斑，请上传已确认图斑 SHP。' }}</p><button v-for="item in records" :key="item.id" :class="{selected:active?.id===item.id}" :disabled="busy||creatingSpot||Boolean(draft)||drawing" @click="choose(item)"><b>{{ item.title }}</b><small>{{ sourceLabel(item) }} · {{ item.spotNo }}</small><span>{{ statusLabel(item) }} · {{ item.abnormalTypeDesc }}</span></button></div><footer class="land-pagination"><span class="page-record-count">共 <b>{{ total }}</b> 条记录　每页显示 <b>{{ pageSize }}</b> 条</span><button :disabled="pageNum===1||loading" @click="pageNum--;loadPage(true)">上一页</button><span>{{ pageNum }}/{{ Math.max(1,Math.ceil(total/pageSize)) }}</span><button :disabled="pageNum*pageSize>=total||loading" @click="pageNum++;loadPage(true)">下一页</button></footer></aside>
      <main class="land-recognition-main">
        <nav class="land-recognition-tools" aria-label="违法用地识别操作">
          <button v-if="warning" class="primary" :disabled="busy||creatingSpot||drawing||Boolean(draft)||!canWrite||uncertain" @click="start('plot')"><Plus/>新增违法违规用地任务</button>
          <button :disabled="busy||creatingSpot||drawing||Boolean(draft)||!canWrite" @click="uploadOpen=true"><Upload/>上传{{ warning?'疑似':'已确认' }}图斑</button>
          <button :disabled="loading||busy||!!draft||drawing||creatingSpot" @click="loadPage()"><Refresh/>刷新</button>
          <button v-if="warning" :aria-pressed="threeDimensional" :disabled="busy||creatingSpot||drawing||Boolean(draft)" @click="threeDimensional=!threeDimensional">{{ threeDimensional?'切换二维影像':'三维模型' }}</button>
        </nav>
        <LandMeshModelView v-if="threeDimensional" :geometry="geometry"/>
        <div v-show="!threeDimensional" ref="imageryRoot" class="land-recognition-maps" :class="{ 'imagery-fullscreen': imageryGroup.fullscreen.value }">
          <RecognitionMapWindow v-for="side in ['before','after']" :key="side"
            :group="imageryGroup" :hide-fullscreen="side === 'before'"
            :label="side === 'before' ? '前期影像' : '后期影像'" :services="services"
            :model-value="side === 'before' ? beforeId : afterId"
            :disabled="busy || drawing || creatingSpot"
            @update:model-value="side === 'before' ? beforeId = $event : afterId = $event">
            <SpotDistributionMap v-if="creatingSpot" :period="creationPeriods[side==='before'?0:1]!" :synchronized-view="view" :drawing-mode="creationDrawingMode(creationPeriods[side==='before'?0:1]!)" :draft-coordinates="creationCoordinates" :edit-geometry="creationGeometry" :edit-disabled="busy||uncertain" @update:edit-geometry="updateCreationGeometry" @view-change="view=$event" @draw-point="addCreationPoint" @finish-drawing="finishCreationDrawing"/>
            <LandSceneMap v-else :ref="side==='after'?setMap:undefined" :fit-imagery="true" :regions="[]" :objects="[]" :tasks="[]" :imagery="side==='before'?before:after" :focus="focus" :draft="geometry" :draw-mode="drawing" :editable="!!editingId&&!drawing" :view="view" @view-change="view=$event" @drawing="drawing=$event" @drawn="drawn" @update:draft="draft=$event"/>
          </RecognitionMapWindow>
        </div>

      </main>
      <aside class="land-panel land-recognition-details"><ManualSpotCreatePanel v-if="creatingSpot" topic-mode :scene-code="sceneCode" fixed-scene :scenes="creationScenes" :dept-id="operationDeptId" :map-services="services" :initial-map-service-ids="creationMapServiceIds" :min-map-services="2" :drawing-available="!!beforeId&&!!afterId&&beforeId!==afterId" :drawing="drawing" :drawing-period="drawingPeriod" :coordinates="creationCoordinates" :submit-handler="persistNewSpot" :disabled="uncertain||!canWrite" @start-drawing="startCreationDrawing" @map-service-selection-change="selectCreationImages" @cancel-drawing="discard" @finish-drawing="finishCreationDrawing" @undo-point="undoCreationPoint" @clear-drawing="clearCreationDrawing" @created="newSpotCreated"/><template v-else><header><div class="land-recognition-detail-heading"><PanelCollapseToggle side="right" label="图斑详情" :collapsed="detailCollapsed" @toggle="detailCollapsed = !detailCollapsed" /><h2>{{ editingId?'编辑图斑边界':draft?'新建识别图斑':'图斑详情' }}</h2></div><button v-if="canEditSpotInfo && !editingId && !draft" type="button" class="detail-edit-button" :disabled="busy||infoEditBusy" @click="openSpotInfoEditor">编辑信息</button><button v-if="draft||uncertain" :disabled="busy" @click="discard">{{ uncertain?'结束本次保存':editingId?'取消编辑':'取消新增' }}</button><button v-else-if="active?.taskId" type="button" @click="openTaskDetail">任务详情</button></header>
        <section v-if="draft&&editingId" class="land-boundary-editor"><h3>{{ active?.title }}</h3><div class="land-recognition-buttons"><button type="button" :disabled="busy||uncertain" @click="drawing=!drawing">{{ drawing?'取消重绘':'重绘边界' }}</button><button type="button" :disabled="busy" @click="discard">取消</button><button type="button" class="primary" :disabled="!canSave" @click="save">{{ busy?'保存中…':'保存修改' }}</button></div></section><form v-else-if="draft" class="land-recognition-form" @submit.prevent="save"><label><span>图斑名称 <em>*</em></span><input v-model="title" maxlength="200" required :disabled="busy||uncertain"/></label><label><span>违法类型 <em>*</em></span><ElSelect v-model="abnormalType" class="system-select" popper-class="system-select-options" placeholder="请选择违法类型" :disabled="busy||uncertain" aria-label="违法类型"><ElOption v-for="item in types" :key="item.code" :value="item.code" :label="item.name"/></ElSelect></label><label>发现时间<SpotDateTimePicker v-if="!busy&&!uncertain" v-model="foundTime"/><input v-else :value="foundTime" disabled/></label><label><span>{{ warning?'疑似问题描述':'确认违法情况及依据' }} <em>*</em></span><textarea v-model="description" rows="4" maxlength="1000" required :disabled="busy||uncertain"/></label><p>{{ editingId?'保存后更新原图斑，关联任务按新范围显示。':warning?'保存后可直接生成核查任务，疑似问题由工作台核查确认。':'此处录入已确认的违规用地对象，保存后生成整改任务。' }}</p><button class="primary" :disabled="!canSave"><Plus/>{{ busy?'正在保存…':editingId?'保存图斑修改':'保存识别图斑' }}</button></form>
        <template v-else-if="active"><h3>{{ active.title }}</h3><p>{{ active.spotNo }}</p><button v-if="canGenerateTask" type="button" class="primary land-generate-task" :disabled="busy||!canWrite||!!active.geometryIssue" @click="openTaskDialog()">生成{{ warning?'核查':'整改' }}任务</button><dl><div><dt>图斑状态</dt><dd>{{ statusLabel(active) }}</dd></div><div><dt>违法类型</dt><dd>{{ active.abnormalTypeDesc }}</dd></div><div><dt>图斑面积</dt><dd>{{ active.area==null?'—':(active.area/(2000/3)).toFixed(2)+' 亩' }}</dd></div><div><dt>发现时间</dt><dd>{{ formatLandTime(active.foundTime) }}</dd></div></dl><p>{{ active.description||'暂无描述' }}</p><p v-if="active.geometryIssue" class="land-error" role="alert">{{ active.geometryIssue }}</p><div class="land-recognition-buttons"><button v-if="!active.taskId" :disabled="busy||!canEditActive" @click="editBoundary">编辑边界</button><button v-if="active.sourceType==='UPLOAD'&&!active.taskId" :disabled="busy||!canWrite" @click="deleteOpen=true">删除该上传图斑</button><button v-if="canOpenTask" class="primary" @click="openTask">进入工作台 →</button></div></template><TaskLocationPreview v-if="featureCollection" :geo-json="featureCollection" title="图斑位置" :destination-name="active?.title" header-navigation hide-zoom-controls/></template>
      </aside>
    </div>
    <LandShpUploadDialog :services="services" :open="uploadOpen" :scene-code="sceneCode" @close="uploadOpen=false" @imported="afterImport" />
    <StatusConfirmDialog :open="deleteOpen && !!active" action="delete" subject="图斑"
      :target="active ? `${active.title}（${active.spotNo}）` : ''"
      description="确认后该上传图斑将被逻辑删除，上传数据集保留；已有任务的图斑不能直接删除。"
      :busy="busy" @cancel="deleteOpen=false" @confirm="deleteObject" />
    <SpotInfoEditDialog :open="infoEditOpen" :title="active?.title || ''" :description="active?.description || ''"
      :busy="infoEditBusy" :error="infoEditError" @cancel="infoEditOpen=false" @save="saveSpotInfo" />
    <Teleport to="body"><div v-if="dispatchOpen&&taskSource" class="land-dialog-mask">
      <form class="land-dialog land-task-create-dialog" role="dialog" aria-modal="true" :aria-label="warning?'创建核查任务':'创建整改任务'" @submit.prevent="createTask">
        <header><div><h2>生成{{ warning?'核查':'整改' }}任务</h2><p>系统将按“一图斑一任务”生成 1 个任务</p></div><button type="button" :disabled="busy" aria-label="关闭生成任务" @click="dispatchOpen=false">×</button></header>
        <div class="land-create-summary"><article><span>已选图斑</span><strong>1 <small>处</small></strong></article><article><span>所属场景 · 由图斑确定</span><b>{{ sceneName }}</b></article><article><span>执行部门 · 当前场景</span><b>{{ executingDeptName }}</b></article></div>
        <section class="land-create-source"><header><b>任务来源图斑</b><span>可自定义任务名称</span></header><article><i>1</i><div><b>{{ taskSource.title }}</b><p>{{ taskSource.spotNo }} · {{ taskSource.abnormalTypeDesc }}</p><label>任务名称 <em>*</em><input v-model="taskName" type="text" maxlength="200" required :disabled="busy" aria-label="任务名称" placeholder="请输入任务名称" /></label></div><small>{{ statusLabel(taskSource) }}</small></article></section>
        <section class="land-create-priority"><div><b>任务优先级</b><p>应用于本次创建的任务</p></div><div class="land-priority-options"><button v-for="item in [{value:0,label:'低'},{value:1,label:'中'},{value:2,label:'高'}]" :key="item.value" type="button" :class="{active:priority===item.value}" :aria-pressed="priority===item.value" :disabled="busy" @click="priority=item.value">{{ item.label }}</button></div></section>
        <p class="land-create-rule"><b>创建规则</b> 一图斑一任务，保留来源图斑与范围，按上方名称创建，由后台最新配置的场景负责人受理并派发。</p>
        <p>当前场景负责人：<b>{{ owner||'未读取到负责人，请先在后台配置' }}</b></p>
        <footer><button type="button" :disabled="busy" @click="dispatchOpen=false">取消</button><button class="primary" :disabled="busy||!owner||!taskName.trim()">{{ busy?'正在创建…':'确认创建任务' }}</button></footer>
      </form>
    </div></Teleport>
  </section>
</template>
