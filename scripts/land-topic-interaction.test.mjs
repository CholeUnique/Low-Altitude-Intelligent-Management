import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'

const recognitionSource=readFileSync('src/views/LandRecognitionView.vue','utf8')
assert.doesNotMatch(recognitionSource, /<Upload\/>上传\{\{ warning\?'疑似':'已确认' \}\}图斑 SHP<\/button>/, '识别图斑上传按钮不再显示 SHP 字样')
assert.match(recognitionSource, /<Upload\/>上传\{\{ warning\?'疑似':'已确认' \}\}图斑<\/button>/, '识别图斑上传按钮保留图斑含义')
assert.doesNotMatch(recognitionSource, /AI识别 · 待接入/, '分析管理工具栏不再保留未接入的 AI 识别占位按钮')
const overviewSource = readFileSync('src/views/LandSupervisionTopicView.vue', 'utf8')
assert.match(overviewSource, /<span class="land-task-title">\{\{ task\.name \}\}<\/span><span class="land-task-no">\{\{ task\.taskNo \}\}<\/span><span class="land-task-stage">/, '专题总览任务卡按名称、编号、状态三行展示')
assert.match(readFileSync('src/styles/land-supervision.scss', 'utf8'), /\.land-task-items \.land-task-item--stacked\{align-content:center;gap:4px;padding:12px 12px 13px\}/, '三行任务卡加大内边距并保持行距')
assert.doesNotMatch(overviewSource, /期限：\{\{ formatLandTime\(task\.deadline\) \}\}/, '任务卡不再显示期限')
assert.doesNotMatch(overviewSource, /task\.currentHandlerName\|\|'未指定'/, '任务卡不再显示负责人')
assert.match(recognitionSource, /<button v-if="canEditSpotInfo && !editingId && !draft"[^>]*@click="openSpotInfoEditor">编辑信息<\/button>/, '专题对象详情为管理员提供编辑信息入口')
assert.match(recognitionSource, /updateLandRecognitionInfo\(\{deptId,id:spot\.id,sceneCode:props\.sceneCode/, '专题对象编辑信息复用对象覆盖更新接口')
assert.match(recognitionSource, /user\.currentUser\?\.role==='ADMIN'\|\|user\.isActiveDepartmentAdmin/, '专题对象编辑信息仅对管理员开放')

function load(code,deps){const module={exports:{}};new Function('require','module','exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,`Missing dependency ${name}`);return deps[name]},module,module.exports);return module.exports}
const types=load(readFileSync('src/types/land-supervision.ts','utf8'),{})
const landUtils=load(readFileSync('src/utils/land-supervision.ts','utf8'),{'@/types/land-supervision':types})
const workflowState=load(readFileSync('src/utils/task-workflow-state.ts','utf8'),{'../workspace/config/non-grain-workflow':{NON_GRAIN_WORKFLOW:[]}})
const scene=types.LAND_WARNING_SCENE
const shape={type:'Polygon',coordinates:[[[119.9,32.5],[119.91,32.5],[119.91,32.51],[119.9,32.5]]]}
const rows=Array.from({length:25},(_,i)=>({id:String(i+1),sceneCode:scene,name:`任务 ${i+1}`,geometry:shape,history:[],stage:'DISPATCH'}))
const routes=[],pages=[]
const store={demo:false,objects:()=>assert.fail('The regulatory page must not load scope objects'),page:async(_,regions,keyword,stage,pageNum=1)=>{pages.push({keyword,stage,pageNum});return {records:rows.slice((pageNum-1)*10,pageNum*10),total:rows.length}},detail:async id=>({...rows.find(item=>item.id===id),beforeImageId:`before-${id}`,afterImageId:`after-${id}`})}
const base={'@/composables/useMapFullscreen':{useMapFullscreen:()=>({fullscreen:Vue.ref(false)})},'@/api/land-shp-upload':{},'@/utils/topic-imagery':load(readFileSync('src/utils/topic-imagery.ts','utf8'),{}),'@/utils/map-service-periods':{applyMapPeriodNames:items=>items,loadMapPeriodNames:async()=>new Map()},'@/utils/api-error-message':load(readFileSync('src/utils/api-error-message.ts','utf8'),{}),'@/composables/useFillPage':{useFillPage(){}},'@/workspace-components/spot-identification/TopicImageryDialog.vue':{},'@/workspace-components/spot-identification/ManualSpotCreatePanel.vue':{},'@/components/land-supervision/RecognitionMapWindow.vue': {}, '@/workspace-components/spot-identification/SpotDistributionMap.vue':{},'@/utils/task-workflow-state':workflowState,'@/api/task-workflow':{getTaskWorkflow:async()=>({timeline:[{assigneeId:'viewer',status:'COMPLETED'}]})},vue:Vue,'vue-router':{useRouter:()=>({push:route=>routes.push(route),currentRoute:{value:{fullPath:'/recognition/topics?topic=ILLEGAL_LAND_EARLY_WARN&view=recognition'}}})},'@element-plus/icons-vue':{},'@/components/land-supervision/LandOverviewFrame.vue':{},'@/components/StatusConfirmDialog.vue':{},'@/components/PanelCollapseToggle.vue':{},'@/components/SpotInfoEditDialog.vue':{},
  '@/components/collection/CollectionBasemapControl.vue':{},'@/components/land-supervision/LandSceneMap.vue':{},'@/components/land-supervision/LandShpUploadDialog.vue':{},'@/stores/land-supervision':{useLandSupervisionStore:()=>store},'@/stores/user':{useUserStore:()=>({currentUser:{id:'viewer'},activeDeptId:'2',hasPermission:()=>true})},'@/api/map-service':{listEnabledMapServices:async()=>[]},'@/utils/geographic-topic':{},'@/types/land-supervision':types,'@/utils/land-supervision':landUtils,'@/styles/land-supervision.scss':{}}
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
function mount(file,deps,expose,props,surface){
  const source=readFileSync(file,'utf8').replace('</script>',`defineExpose({${expose}});\n</script>`)
  const component=load(compileScript(parse(source).descriptor,{id:file}).content,deps).default
  component.render=()=>null
  if(surface){const setup=component.setup;component.setup=(props,ctx)=>{const state=setup(props,ctx);state.surface.value=surface;return state}}
  let vm
  const app=renderer.createApp({render:()=>Vue.h(component,{...props,ref:instance=>vm=instance})})
  app.mount({})
  return {app,get vm(){return vm}}
}
const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();await Vue.nextTick()}}
const overview=mount('src/views/LandSupervisionTopicView.vue',{...base,'@/components/land-supervision/LandImageComparison.vue':{},'@/api/land-supervision':{landSupervisionEnabled:true,listAllLandTaskRanges:async()=>rows}},'allTasks,result,selected,keyword,stage,pageNum,chooseTask,chooseMapTask,beforeId,afterId,tasksCollapsed,taskContextLoading,canOpenSelectedTask,openTask,visibleMetrics',{sceneCode:scene})
await flush()
assert.equal(overview.vm.allTasks.length,25)
assert.equal(overview.vm.result.records.length,10)
overview.vm.result={...overview.vm.result,statistics:{taskCount:7,taskStatus5:0},warnings:[]}
assert.deepEqual(overview.vm.visibleMetrics.map(item=>item.key),['taskCount','taskStatus5'],'Missing metrics are omitted while a real zero remains visible')
overview.vm.result={...overview.vm.result,statistics:{taskCount:7,violationArea:0,abnormalCount:2,earlyWarnCount:-1}}
assert.deepEqual(overview.vm.visibleMetrics.map(item=>item.key),['taskCount','abnormalCount','violationArea'],'Returned specialty metrics display automatically; invalid negative counts remain hidden')

await overview.vm.chooseTask(rows[2])
assert.equal(overview.vm.canOpenSelectedTask,false,'仅可查看任务的用户不获得工作台入口');overview.vm.openTask(overview.vm.selected);assert.equal(routes.length,0);
overview.vm.selected={...overview.vm.selected,workflow:{timeline:[{assigneeId:'viewer',status:'COMPLETED'}]}};assert.equal(overview.vm.canOpenSelectedTask,true,'本人已办节点允许回看工作台');
assert.equal(overview.vm.beforeId,'before-3');assert.equal(overview.vm.afterId,'after-3','Read saved task comparison imagery on row selection')
overview.vm.keyword='filter';overview.vm.stage='1';overview.vm.tasksCollapsed=true
await Vue.nextTick()
await overview.vm.chooseMapTask('25');await flush()
assert.equal(overview.vm.pageNum,3);assert.equal(overview.vm.selected.id,'25')
assert.equal(overview.vm.keyword,'');assert.equal(overview.vm.stage,'');assert.equal(overview.vm.tasksCollapsed,false)
assert(overview.vm.result.records.some(item=>item.id==='25'),'Map clicks reveal the corresponding task on its actual page')
const pending=new Map()
store.detail=id=>new Promise(resolve=>pending.set(id,resolve))
const oldSelection=overview.vm.chooseTask(rows[0]),newSelection=overview.vm.chooseTask(rows[1])
pending.get('2')({...rows[1],beforeImageId:'new-before',afterImageId:'new-after'});await newSelection
pending.get('1')({...rows[0],beforeImageId:'stale-before',afterImageId:'stale-after'});await oldSelection
assert.equal(overview.vm.selected.id,'2');assert.equal(overview.vm.beforeId,'new-before','A slow former selection must not replace current imagery')
overview.app.unmount()

const events = new Map()
globalThis.document = {
  addEventListener: (type, fn) => events.set(type, fn),
  removeEventListener: type => events.delete(type),
}
let closed = 0
const comparisonProps=Vue.reactive({onClose:()=>closed++,geometry:shape,services:[],beforeId:'history-before',afterId:'history-after'})
const comparison=mount('src/components/land-supervision/LandImageComparison.vue',{vue:Vue,'@/components/TaskRangeMap.vue':{}},'before,after',comparisonProps)
assert.equal(comparison.vm.before,'history-before')
comparisonProps.beforeId='updated-before';comparisonProps.afterId='updated-after';await Vue.nextTick()
assert.equal(comparison.vm.before,'updated-before');assert.equal(comparison.vm.after,'updated-after','Async saved choices update an already-mounted comparison')
events.get('keydown')({key:'Escape'})
assert.equal(closed,1)
comparison.app.unmount()
assert.equal(events.size,0)
let requests = 0
const surface = {async requestFullscreen(){
  requests++
  document.fullscreenElement=surface
  events.get('fullscreenchange')()
}}
const mountScreen = host => mount('src/components/land-supervision/LandImageComparison.vue',
  {vue:Vue,'@/components/TaskRangeMap.vue':{}},'before,after',{...comparisonProps,host},surface)
const direct = mountScreen()
assert.equal(requests,1,'打开对比立即请求全屏')
document.fullscreenElement=null
events.get('fullscreenchange')()
assert.equal(closed,2,'原生全屏退出后关闭对比')
direct.app.unmount()
const mapHost={}
document.fullscreenElement=mapHost
const nested=mountScreen(mapHost)
assert.equal(requests,1,'已全屏的地图不重复申请全屏')
nested.app.unmount()
assert.equal(document.fullscreenElement,mapHost)
assert.equal(events.size,0)
delete globalThis.document

const edited=[];const patch={version:0,description:'判读说明',abnormalType:'ILLEGAL_OCCUPY',boundaryGeoJson:shape,id:'patch',title:'疑似图斑',sceneCode:scene,spotNo:'TO-1',mapServices:[],regionIds:[],handleStatus:0,auditStatus:1,taskId:'new-task'}
const statusFixtures=[patch,{...patch,id:'pending',taskId:undefined,handleStatus:-1},{...patch,id:'ready',taskId:undefined},{...patch,id:'rejected',taskId:undefined,handleStatus:4}]
const recognition=mount('src/views/LandRecognitionView.vue',{...base,'@/components/TaskLocationPreview.vue':{},'@/workspace-components/spot-identification/SpotDateTimePicker.vue':{},'@/api/scene':{getBizSceneAssignees:async()=>[]},'@/api/recognition-spot':{getRecognitionSpotTypes:async()=>[]},'@/api/land-recognition':{LandSpotAlreadyLinkedError:class extends Error{},saveLandRecognition:async input=>({...patch,id:'saved-new',title:input.title,description:input.description,taskId:undefined}),updateLandRecognition:async input=>{edited.push(input);Object.assign(patch,{version:input.version+1,title:input.title});return {...patch}},updateLandRecognitionInfo:async()=>({}),getLandRecognitionDetail:async({id})=>statusFixtures.find(row=>row.id===id),getLandRecognitionPage:async query=>({records:query.allForStatus?statusFixtures:[patch],total:4}),createLandRecognitionTask:async(...args)=>{assert.equal(args[4],'自定义核查任务');return {id:'new-task'}}},'@/api/client':{ApiBusinessError:class extends Error{}},'@/utils/land-supervision-adapter':{landPolygons:()=>shape},'@/styles/land-recognition.scss':{}},'status,statuses,total,records,listCollapsed,detailCollapsed,choose,prepareStatuses,statusLabel,active,taskName,createTask,openTask,openTaskDetail,message,start,drawing,draft,afterId,drawn,editBoundary,save,canSave,dispatchOpen,editingId,creatingSpot,creationCoordinates,drawingPeriod,imageryDialog,confirmImagery,addCreationPoint,finishCreationDrawing,undoCreationPoint,persistNewSpot,newSpotCreated,services,beforeId,taskSource,title,description,abnormalType',{sceneCode:scene})
await flush()
await recognition.vm.prepareStatuses(true)
assert.deepEqual(recognition.vm.statuses.map(option=>option.label),['待生成任务','可生成任务','已生成任务','审核驳回'])
for(const option of recognition.vm.statuses){
  recognition.vm.status=option.value
  await flush()
  assert.equal(recognition.vm.total,1)
  assert.equal(recognition.vm.statusLabel(recognition.vm.records[0]),option.label)
  assert.equal(recognition.vm.statusLabel(recognition.vm.active),option.label)
}
recognition.vm.status=''
await flush()
assert.equal(recognition.vm.total,4)
assert.equal(recognition.vm.listCollapsed,false,'专题分析的识别图斑面板默认展开')
assert.equal(recognition.vm.detailCollapsed,false,'专题分析的图斑详情面板默认展开')
recognition.vm.listCollapsed=true;recognition.vm.detailCollapsed=true
await recognition.vm.choose(patch);await flush()
assert.equal(recognition.vm.active.id,'patch');assert.equal(recognition.vm.detailCollapsed,false,'选择识别图斑后自动展开图斑详情');assert.equal(recognition.vm.listCollapsed,true,'展开详情不改变列表的收起状态')
recognition.vm.active=patch;recognition.vm.taskName='自定义核查任务'
await recognition.vm.createTask()
assert.equal(routes.length,0,'Successful task creation must stay on the recognition page')
assert.equal(recognition.vm.active.taskId,'new-task');assert.match(recognition.vm.message,/已创建/)
await flush();recognition.vm.openTask();assert.equal(routes.length,1);assert.equal(routes[0].params.taskId,'new-task','Only an explicit user click opens the workbench')
recognition.vm.openTaskDetail();assert.deepEqual(routes.pop(),{name:'task-detail',params:{taskId:'new-task'},query:{returnTo:'/recognition/topics?topic=ILLEGAL_LAND_EARLY_WARN&view=recognition'}},'Task detail retains the originating topic page')
recognition.vm.editBoundary();assert.equal(recognition.vm.editingId,'','已生成任务的图斑不可进入编辑');recognition.vm.active={...recognition.vm.active,taskId:undefined};recognition.vm.afterId='selected-after';recognition.vm.editBoundary();assert(recognition.vm.canSave,'A versioned warning polygon can be saved');recognition.vm.active={...recognition.vm.active,version:99};await recognition.vm.save();assert.equal(edited[0].id,'patch');assert.equal(edited[0].version,0);assert.equal(recognition.vm.editingId,'');assert.equal(recognition.vm.dispatchOpen,false,'Editing does not reopen task creation');assert.match(recognition.vm.message,/已更新/);
const priorSpot=recognition.vm.active
recognition.vm.start('plot')
assert.equal(recognition.vm.imageryDialog,true)
assert.equal(recognition.vm.active,priorSpot)
assert.equal(recognition.vm.creatingSpot,false)
recognition.vm.services=[{id:'old'},{id:'new'}]
recognition.vm.confirmImagery('old','old')
recognition.vm.confirmImagery('old','missing')
assert.equal(recognition.vm.drawing,false)
recognition.vm.detailCollapsed=true
recognition.vm.confirmImagery('old','new')
assert.equal(recognition.vm.detailCollapsed,false,'确认新增图斑时自动展开详情表单')
assert.equal(recognition.vm.imageryDialog,false)
assert.equal(recognition.vm.active,undefined)
assert.equal(recognition.vm.creatingSpot,true)
assert.equal(recognition.vm.drawing,true)
assert.equal(recognition.vm.beforeId,'old')
assert.equal(recognition.vm.afterId,'new')
recognition.vm.addCreationPoint(1,[119.9,32.5]);recognition.vm.addCreationPoint(2,[120,33]);assert.equal(recognition.vm.creationCoordinates.length,1,'Drawing locks to the first chosen map');recognition.vm.addCreationPoint(1,[119.91,32.5]);recognition.vm.addCreationPoint(1,[119.91,32.51]);recognition.vm.finishCreationDrawing();assert.equal(recognition.vm.drawing,false)
await recognition.vm.persistNewSpot({sceneCode:scene,mapServiceIds:['old','new'],title:'新疑似图斑',description:'现场判读说明',abnormalType:'ILLEGAL_OCCUPY',geometryGeojson:JSON.stringify(shape)});await recognition.vm.newSpotCreated();await flush();assert.equal(recognition.vm.dispatchOpen,true,'Saving a new patch must open the generate-task step');assert.equal(recognition.vm.creatingSpot,false);assert.equal(recognition.vm.taskSource.id,'saved-new','The modal retains its saved source independently of list filters');assert.equal(routes.length,1,'Saving must not navigate into a workbench');
recognition.app.unmount()
const rectifyRows=rows.map(row=>({...row,sceneCode:types.LAND_RECTIFICATION_SCENE}))
store.page=async(_scene,_regions,_keyword,_stage,page=1)=>({records:rectifyRows.slice((page-1)*10,page*10),total:rectifyRows.length})
store.detail=async id=>({...rectifyRows.find(row=>row.id===id),beforeImageId:'saved-before',afterImageId:'saved-after'})
const rectifyOverview=mount('src/views/LandSupervisionTopicView.vue',{...base,'@/components/land-supervision/LandImageComparison.vue':{},'@/api/land-supervision':{landSupervisionEnabled:true,listAllLandTaskRanges:async()=>rectifyRows}},'allTasks,result,pageNum,selected,chooseMapTask',{sceneCode:types.LAND_RECTIFICATION_SCENE})
await flush();assert.equal(rectifyOverview.vm.allTasks.length,25,'Rectification maps include every task, not just the first page')
await rectifyOverview.vm.chooseMapTask('25');await flush();assert.equal(rectifyOverview.vm.pageNum,3);assert.equal(rectifyOverview.vm.selected.id,'25')
rectifyOverview.app.unmount()
const confirmed={...patch,sceneCode:types.LAND_RECTIFICATION_SCENE,sourceType:'UPLOAD'};let drawCalls=0,created=0
const rectifyRecognition=mount('src/views/LandRecognitionView.vue',{...base,'@/components/TaskLocationPreview.vue':{},'@/workspace-components/spot-identification/SpotDateTimePicker.vue':{},'@/api/scene':{getBizSceneAssignees:async()=>[]},'@/api/recognition-spot':{getRecognitionSpotTypes:async()=>[]},'@/api/land-recognition':{getLandRecognitionDetail:async()=>confirmed,updateLandRecognitionInfo:async()=>({}),getLandRecognitionPage:async()=>({records:[confirmed],total:1}),createLandRecognitionTask:async()=>{created++;return {id:'rectify-task'}}},'@/api/client':{ApiBusinessError:class extends Error{}},'@/utils/land-supervision-adapter':{landPolygons:()=>shape},'@/styles/land-recognition.scss':{}},'active,taskName,createTask,start,drawn,draft,map,afterId,canSave',{sceneCode:types.LAND_RECTIFICATION_SCENE})
await flush();assert.equal(rectifyRecognition.vm.active.id,'patch','The first confirmed patch is selected too');rectifyRecognition.vm.map={start(){drawCalls++}};rectifyRecognition.vm.afterId='after'
rectifyRecognition.vm.start('region');rectifyRecognition.vm.start('plot');rectifyRecognition.vm.drawn('plot',shape)
assert.equal(drawCalls,0,'Rectification has no boundary or patch drawing entry')
assert.equal(rectifyRecognition.vm.draft,undefined);assert.equal(rectifyRecognition.vm.canSave,false)
rectifyRecognition.vm.active={...confirmed,sourceType:'DRAW',taskId:undefined};rectifyRecognition.vm.taskName='历史人工图斑'
await rectifyRecognition.vm.createTask();assert.equal(created,0,'New rectification tasks cannot be created from manually drawn objects')
rectifyRecognition.vm.active={...confirmed,taskId:undefined};rectifyRecognition.vm.taskName='已确认上传图斑'
await rectifyRecognition.vm.createTask();assert.equal(created,1,'Uploaded confirmed polygons still create tasks')
rectifyRecognition.app.unmount()
console.log('PASS: both scene maps cover all task pages, no scope dependencies, rectification blocks drawing and accepts uploaded confirmed patches, saved comparison and create-task stay behavior')
