import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'

function load(code,deps){const module={exports:{}};new Function('require','module','exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,`Missing dependency ${name}`);return deps[name]},module,module.exports);return module.exports}
const types=load(readFileSync('src/types/land-supervision.ts','utf8'),{})
const landUtils=load(readFileSync('src/utils/land-supervision.ts','utf8'),{'@/types/land-supervision':types})
const workflowState=load(readFileSync('src/utils/task-workflow-state.ts','utf8'),{'../workspace/config/non-grain-workflow':{NON_GRAIN_WORKFLOW:[]}})
const scene=types.LAND_WARNING_SCENE
const shape={type:'Polygon',coordinates:[[[119.9,32.5],[119.91,32.5],[119.91,32.51],[119.9,32.5]]]}
const rows=Array.from({length:25},(_,i)=>({id:String(i+1),sceneCode:scene,name:`任务 ${i+1}`,geometry:shape,history:[],stage:'DISPATCH'}))
const routes=[],pages=[]
const store={demo:false,objects:()=>assert.fail('The regulatory page must not load scope objects'),page:async(_,regions,keyword,stage,pageNum=1)=>{pages.push({keyword,stage,pageNum});return {records:rows.slice((pageNum-1)*10,pageNum*10),total:rows.length}},detail:async id=>({...rows.find(item=>item.id===id),beforeImageId:`before-${id}`,afterImageId:`after-${id}`})}
const base={'@/workspace-components/spot-identification/ManualSpotCreatePanel.vue':{},'@/workspace-components/spot-identification/SpotDistributionMap.vue':{},'@/utils/task-workflow-state':workflowState,'@/api/task-workflow':{getTaskWorkflow:async()=>({timeline:[{assigneeId:'viewer',status:'COMPLETED'}]})},vue:Vue,'vue-router':{useRouter:()=>({push:route=>routes.push(route),currentRoute:{value:{fullPath:'/recognition/topics?topic=ILLEGAL_LAND_EARLY_WARN&view=recognition'}}})},'@element-plus/icons-vue':{},'@/components/collection/CollectionBasemapControl.vue':{},'@/components/land-supervision/LandSceneMap.vue':{},'@/components/land-supervision/LandShpUploadDialog.vue':{},'@/stores/land-supervision':{useLandSupervisionStore:()=>store},'@/stores/user':{useUserStore:()=>({currentUser:{id:'viewer',deptName:'农业农村局',deptList:[{deptId:'1',deptName:'农业农村局'}]},organization:{name:'农业农村局'},activeDeptId:'2',hasPermission:()=>true})},'@/api/map-service':{listEnabledMapServices:async()=>[]},'@/utils/geographic-topic':{},'@/types/land-supervision':types,'@/utils/land-supervision':landUtils,'@/styles/land-supervision.scss':{}}
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
function mount(file,deps,expose,props){
  const source=readFileSync(file,'utf8').replace('</script>',`defineExpose({${expose}});\n</script>`)
  const component=load(compileScript(parse(source).descriptor,{id:file}).content,deps).default
  component.render=()=>null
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

const comparisonProps=Vue.reactive({geometry:shape,services:[],beforeId:'history-before',afterId:'history-after'})
const comparison=mount('src/components/land-supervision/LandImageComparison.vue',{vue:Vue,'@/components/TaskRangeMap.vue':{}},'before,after',comparisonProps)
assert.equal(comparison.vm.before,'history-before')
comparisonProps.beforeId='updated-before';comparisonProps.afterId='updated-after';await Vue.nextTick()
assert.equal(comparison.vm.before,'updated-before');assert.equal(comparison.vm.after,'updated-after','Async saved choices update an already-mounted comparison')
comparison.app.unmount()

const edited=[],createdTasks=[]
const patch={version:0,description:'',abnormalType:'OTHER',boundaryGeoJson:shape,id:'patch',title:'疑似图斑',sceneCode:scene,spotNo:'TO-1',mapServices:[],regionIds:[],handleStatus:0,auditStatus:0}
const stored=new Map([[patch.id,patch]])
const sceneApi={getBizSceneAssignees:async()=>[],getBizSceneList:async()=>[{sceneCode:scene,deptId:2,deptName:'自然资源和规划局'},{sceneCode:types.LAND_RECTIFICATION_SCENE,deptId:2,deptName:'自然资源和规划局'}]}
const recognitionDeps={...base,'@/components/TaskLocationPreview.vue':{},'@/workspace-components/spot-identification/SpotDateTimePicker.vue':{},'@/api/scene':sceneApi,'@/api/recognition-spot':{getRecognitionSpotTypes:async()=>[]},'@/api/land-recognition':{
 LandSpotAlreadyLinkedError:class extends Error{},
 saveLandRecognition:async input=>{assert.equal(input.deptId,'2','Draw requests use the scene department, never stale account data');const saved={...patch,id:'saved-new',spotNo:'TO-new',version:0,title:input.title,description:input.description,boundaryGeoJson:JSON.parse(input.geometryGeojson)};stored.set(saved.id,saved);return saved},
 updateLandRecognition:async input=>{edited.push(input);const saved={...stored.get(input.id),version:input.version+1,title:input.title,boundaryGeoJson:JSON.parse(input.geometryGeojson)};stored.set(input.id,saved);return saved},
 getLandRecognitionDetail:async({id})=>stored.get(id),
 // Simulate a filter/stale page that does not contain the just-saved patch.
 getLandRecognitionPage:async()=>({records:[stored.get('patch')],total:1}),
 createLandRecognitionTask:async(...args)=>{createdTasks.push(args);assert.equal(args[4],'自定义核查任务');stored.set(args[2],{...stored.get(args[2]),taskId:'new-task'});return {id:'new-task'}},
},'@/api/client':{ApiBusinessError:class extends Error{}},'@/utils/land-supervision-adapter':{landPolygons:value=>typeof value==='string'?JSON.parse(value):value},'@/styles/land-recognition.scss':{}}
const recognition=mount('src/views/LandRecognitionView.vue',recognitionDeps,'active,taskName,createTask,openTask,openTaskDetail,message,start,drawing,draft,afterId,drawn,editBoundary,save,canSave,dispatchOpen,editingId,creatingSpot,creationCoordinates,creationGeometry,updateCreationGeometry,drawingPeriod,startCreationDrawing,addCreationPoint,finishCreationDrawing,undoCreationPoint,selectCreationImages,persistNewSpot,newSpotCreated,services,beforeId,taskSource,title,description,abnormalType,canGenerateTask,canEditActive,executingDeptName,canWrite,openTaskDialog,discard',{sceneCode:scene})
await flush()
assert.equal(recognition.vm.executingDeptName,'自然资源和规划局','Scene department wins over the admin account default agriculture department')
assert.equal(recognition.vm.active.id,'patch');assert.equal(recognition.vm.canGenerateTask,true);assert.equal(recognition.vm.canEditActive,true)
recognition.vm.editBoundary();assert(recognition.vm.canSave,'An optional empty description must not block a boundary-only edit')
recognition.vm.active={...recognition.vm.active,version:99};await recognition.vm.save()
assert.equal(edited[0].id,'patch');assert.equal(edited[0].version,0,'Keep the version opened by the user')
assert.equal(recognition.vm.editingId,'');assert.equal(recognition.vm.dispatchOpen,false,'Editing does not open task creation')
recognition.vm.start('plot');assert.equal(recognition.vm.active,undefined);assert.equal(recognition.vm.creatingSpot,true);assert.equal(recognition.vm.drawing,false)
recognition.vm.services=[{id:'old'},{id:'new'}];recognition.vm.selectCreationImages(['old']);recognition.vm.startCreationDrawing();assert.equal(recognition.vm.drawing,false,'Two different periods are required')
recognition.vm.selectCreationImages(['old','new']);recognition.vm.startCreationDrawing();recognition.vm.addCreationPoint(1,[119.9,32.5]);recognition.vm.addCreationPoint(2,[120,33]);assert.equal(recognition.vm.creationCoordinates.length,1,'Drawing locks to its first map')
recognition.vm.addCreationPoint(1,[119.91,32.5]);recognition.vm.addCreationPoint(1,[119.91,32.51]);recognition.vm.finishCreationDrawing();assert.equal(recognition.vm.drawing,false)
const moved=JSON.parse(JSON.stringify(recognition.vm.creationGeometry));moved.coordinates[0][1]=[119.92,32.5];recognition.vm.updateCreationGeometry(moved)
assert.deepEqual([...recognition.vm.creationCoordinates[1]],[119.92,32.5],'Completed drawing vertices can be dragged before saving')
await recognition.vm.persistNewSpot({deptId:'1',sceneCode:scene,mapServiceIds:['old','new'],title:'新疑似图斑',description:'',abnormalType:'OTHER',geometryGeojson:JSON.stringify(recognition.vm.creationGeometry)})
await recognition.vm.newSpotCreated();await flush()
assert.equal(recognition.vm.dispatchOpen,false,'Saving a manually drawn patch must never automatically open task creation')
assert.equal(createdTasks.length,0,'Saving a patch cannot create a business task')
assert.equal(recognition.vm.active.id,'saved-new','A stale or filtered page cannot replace the newly saved selection')
assert.equal(recognition.vm.creatingSpot,false);assert.equal(recognition.vm.canEditActive,true);assert.equal(recognition.vm.canGenerateTask,true)
await recognition.vm.createTask();assert.equal(createdTasks.length,0,'A task requires an explicitly opened confirmation dialog')
recognition.vm.editBoundary();assert.equal(recognition.vm.editingId,'saved-new');assert.equal(recognition.vm.canGenerateTask,false)
recognition.vm.openTaskDialog();assert.equal(recognition.vm.dispatchOpen,false,'Cannot generate a task while editing unsaved geometry')
recognition.vm.draft=JSON.parse(JSON.stringify(moved));await recognition.vm.save()
assert.equal(edited.at(-1).id,'saved-new');assert.equal(recognition.vm.active.version,1);assert.equal(recognition.vm.dispatchOpen,false)
assert.equal(createdTasks.length,0)
recognition.vm.openTaskDialog();assert.equal(recognition.vm.dispatchOpen,true);assert.equal(recognition.vm.taskSource.id,'saved-new')
recognition.vm.dispatchOpen=false;await Vue.nextTick();assert.equal(recognition.vm.canEditActive,true,'Cancelling task confirmation leaves the patch editable')
recognition.vm.openTaskDialog();recognition.vm.taskName='自定义核查任务';await recognition.vm.createTask();await flush()
assert.equal(createdTasks.length,1);assert.equal(routes.length,0,'Task creation stays on the analysis page')
assert.equal(recognition.vm.active.id,'saved-new');assert.equal(recognition.vm.active.taskId,'new-task')
assert.equal(recognition.vm.canGenerateTask,false);assert.equal(recognition.vm.canEditActive,false)
recognition.vm.editBoundary();assert.equal(recognition.vm.editingId,'','Linked task geometry is not edited through the pre-task editor')
recognition.vm.openTaskDialog();assert.equal(recognition.vm.dispatchOpen,false,'A linked patch cannot create a duplicate task')
recognition.vm.openTask();assert.equal(routes.length,1);assert.equal(routes[0].params.taskId,'new-task')
recognition.vm.openTaskDetail();assert.deepEqual(routes.pop(),{name:'task-detail',params:{taskId:'new-task'},query:{returnTo:'/recognition/topics?topic=ILLEGAL_LAND_EARLY_WARN&view=recognition'}})
recognition.app.unmount()
const rectifyRows=rows.map(row=>({...row,sceneCode:types.LAND_RECTIFICATION_SCENE}))
store.page=async(_scene,_regions,_keyword,_stage,page=1)=>({records:rectifyRows.slice((page-1)*10,page*10),total:rectifyRows.length})
store.detail=async id=>({...rectifyRows.find(row=>row.id===id),beforeImageId:'saved-before',afterImageId:'saved-after'})
const rectifyOverview=mount('src/views/LandSupervisionTopicView.vue',{...base,'@/components/land-supervision/LandImageComparison.vue':{},'@/api/land-supervision':{landSupervisionEnabled:true,listAllLandTaskRanges:async()=>rectifyRows}},'allTasks,result,pageNum,selected,chooseMapTask',{sceneCode:types.LAND_RECTIFICATION_SCENE})
await flush();assert.equal(rectifyOverview.vm.allTasks.length,25,'Rectification maps include every task, not just the first page')
await rectifyOverview.vm.chooseMapTask('25');await flush();assert.equal(rectifyOverview.vm.pageNum,3);assert.equal(rectifyOverview.vm.selected.id,'25')
rectifyOverview.app.unmount()
const confirmed={...patch,sceneCode:types.LAND_RECTIFICATION_SCENE,sourceType:'UPLOAD'};let drawCalls=0,created=0
const rectifyEdits=[]
const rectifyRecognition=mount('src/views/LandRecognitionView.vue',{...recognitionDeps,'@/api/land-recognition':{
 getLandRecognitionDetail:async()=>confirmed,getLandRecognitionPage:async()=>({records:[confirmed],total:1}),
 updateLandRecognition:async input=>{rectifyEdits.push(input);Object.assign(confirmed,{version:input.version+1,boundaryGeoJson:JSON.parse(input.geometryGeojson)});return {...confirmed}},
 createLandRecognitionTask:async()=>{created++;confirmed.taskId='rectify-task';return {id:'rectify-task'}},
}},'active,taskName,createTask,start,drawn,draft,map,afterId,canSave,canEditActive,editBoundary,editingId,save,dispatchOpen,openTaskDialog',{sceneCode:types.LAND_RECTIFICATION_SCENE})
await flush();assert.equal(rectifyRecognition.vm.active.id,'patch');rectifyRecognition.vm.map={start(){drawCalls++},stop(){}};rectifyRecognition.vm.afterId='after'
rectifyRecognition.vm.start('region');rectifyRecognition.vm.start('plot');rectifyRecognition.vm.drawn('plot',shape)
assert.equal(drawCalls,0,'Rectification still has no manual-new drawing entry');assert.equal(rectifyRecognition.vm.draft,undefined)
assert.equal(rectifyRecognition.vm.canEditActive,true,'An uploaded confirmed patch can edit its boundary before generating a task')
rectifyRecognition.vm.editBoundary();assert.equal(rectifyRecognition.vm.editingId,'patch');assert.equal(rectifyRecognition.vm.canSave,true)
rectifyRecognition.vm.drawn('plot',moved);await rectifyRecognition.vm.save()
assert.equal(rectifyEdits.length,1);assert.equal(rectifyEdits[0].id,'patch');assert.equal(rectifyEdits[0].version,0)
assert.equal(rectifyRecognition.vm.dispatchOpen,false);assert.equal(created,0,'Editing an uploaded patch cannot create a task')
rectifyRecognition.vm.active={...confirmed,sourceType:'DRAW',taskId:undefined};rectifyRecognition.vm.openTaskDialog();assert.equal(rectifyRecognition.vm.dispatchOpen,false)
assert.equal(rectifyRecognition.vm.canEditActive,false,'Rectification retains its confirmed-upload/transfer source restriction')
rectifyRecognition.vm.active={...confirmed,taskId:undefined};rectifyRecognition.vm.openTaskDialog();rectifyRecognition.vm.taskName='已确认上传图斑'
await rectifyRecognition.vm.createTask();assert.equal(created,1,'Only explicit confirmation creates the rectification task')
rectifyRecognition.app.unmount()
console.log('PASS: scene isolation, explicit save/edit/generate sequence, draggable draft vertices, stable selection, versioned edits in both scenes, duplicate protection and navigation')
