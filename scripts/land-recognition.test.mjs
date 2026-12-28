import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const calls=[],scene='ILLEGAL_LAND_EARLY_WARN'
const polygon={type:'Polygon',coordinates:[[[119,32],[119.1,32],[119.1,32.1],[119,32]]]}
let raw={version:0,id:'9223372036854775801',topicCode:scene,objectNo:'TO-001',objectType:'SUSPECT',name:'演示',auditStatus:0,geometryJson:JSON.stringify(polygon),remark:JSON.stringify({landRecognition:{description:'演示说明',mapServiceIds:['1','6'],beforeImageId:'1',afterImageId:'6',regionIds:['scope']}})},linked=[],createCount=0,unknownSave=false
let objectRows
const module={exports:{}}
const source=ts.transpileModule(readFileSync('src/api/land-recognition.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
new Function('require','module','exports',source)(name=>({
  './client':{apiClient:{post:async(path,body)=>{calls.push({path,body});if(path.endsWith('/object/update')){assert.equal(body.id,String(raw.id));if(body.version!==raw.version)throw new Error('10820 版本冲突');raw={...raw,geometryJson:body.geometryGeojson,name:body.name,remark:body.remark,version:raw.version+1,area:500};return raw}if(path.endsWith('/object/delete'))return null;if(path.endsWith('/object/draw'))return unknownSave?{}:raw;if(path.endsWith('/object/detail'))return raw;if(path.endsWith('/object/page'))return objectRows?{records:objectRows.slice((body.pageNum-1)*body.pageSize,body.pageNum*body.pageSize),total:objectRows.length}:{records:[raw],total:1};if(path.endsWith('/object/audit')){raw={...raw,auditStatus:1};return raw}if(path.endsWith('/task/page'))return {records:linked,total:linked.length};assert.fail(path)}}},
  './land-shp-upload':{uploadedLandGeometryIssue:()=>undefined},
  './land-supervision':{getLandTask:async(deptId,id)=>({id,sceneCode:scene}),createLandTask:async(deptId,input,existingId)=>{calls.push({path:'createLandTask',body:input,existingId});createCount++;return {id:existingId||'2660',sceneCode:scene}}},
  '@/utils/land-supervision-adapter':{landPolygons:value=>typeof value==='string'?JSON.parse(value):value},
})[name],module,module.exports)
const api=module.exports,input={deptId:'2',sceneCode:scene,title:'演示',geometryGeojson:JSON.stringify(polygon),mapServiceIds:['1','6'],abnormalType:'OTHER'}
raw.beforeImageId=26;raw.afterImageId=10
const imported=await api.getLandRecognitionDetail({id:raw.id,deptId:'2'})
assert.deepEqual(imported.mapServices.map(s=>s.id),['26','10'])
assert.deepEqual([imported.beforeImageId,imported.afterImageId],['26','10'])
delete raw.beforeImageId;delete raw.afterImageId
calls.length=0
const saved=await api.saveLandRecognition(input)
assert.equal(saved.id,raw.id);assert.equal(saved.handleStatus,-1)
assert.equal(calls[0].path,'/v1/biz/topic/object/draw');assert.equal(calls[0].body.objectType,'SUSPECT')
assert(!calls.some(c=>c.path.includes('/recognition/spot')),'The backend explicitly forbids generic recognition writes for these scenes')
unknownSave=true;await assert.rejects(api.saveLandRecognition(input),/保存已受理.*编号或场景无效/);unknownSave=false
raw={...raw,auditStatus:2};await assert.rejects(api.createLandRecognitionTask('2',scene,saved.id,1),/驳回/);raw={...raw,auditStatus:0}
await assert.rejects(api.reviewLandRecognition('2','STOCK_ILLEGAL_LAND_RECTIFY',saved.id),/不属于当前场景/)
await api.reviewLandRecognition('2',scene,saved.id)
assert.equal(calls.find(c=>c.path.endsWith('/audit')).body.pass,true)
const created=await api.createLandRecognitionTask('2',scene,saved.id,2)
assert.equal(created.id,'2660')
const request=calls.find(c=>c.path==='createLandTask').body
assert.equal(request.sourceObjectId,saved.id);assert.equal(request.requestId,'topic-object:'+saved.id);assert.equal(request.priority,2);assert.equal(request.beforeImageId,'1');assert.equal(request.afterImageId,'6');assert.equal(request.name,'演示 · TO-001');assert.match(request.description,/专题对象:/)
linked=[{id:'2660',sceneCode:scene,description:request.description,geometryAvailable:true}]
const page=await api.getLandRecognitionPage({deptId:'2',sceneCode:scene,pageNum:1,pageSize:10})
assert.equal(page.records[0].taskId,'2660','Task links are recovered from persisted data after reloading')
assert.equal((await api.createLandRecognitionTask('2',scene,saved.id,2)).id,'2660');assert.equal(createCount,1,'Never create another task for a source with a known task')
linked[0].geometryAvailable=false
await api.createLandRecognitionTask('2',scene,saved.id,2)
assert.equal(calls.filter(c=>c.path==='createLandTask')[1].existingId,'2660','Resume geometry for the known task instead of creating another')
linked.push({...linked[0],id:'OTHER'})
await assert.rejects(api.createLandRecognitionTask('2',scene,saved.id,1),/已关联多条任务/)
raw={...raw,topicCode:'STOCK_ILLEGAL_LAND_RECTIFY',objectType:'CONFIRMED',auditStatus:-1};linked=[]
assert.equal((await api.saveLandRecognition({...input,sceneCode:raw.topicCode})).handleStatus,0)
assert.equal(calls.filter(c=>c.path.endsWith('/draw')).at(-1).body.objectType,'CONFIRMED')
await assert.rejects(api.reviewLandRecognition('2',raw.topicCode,saved.id),/只有待审核/)
raw={...raw,sourceType:'UPLOAD'};linked=[]
await assert.rejects(api.createLandRecognitionTask('2',raw.topicCode,saved.id,1,'  '),/任务名称不能为空/)
await api.createLandRecognitionTask('2',raw.topicCode,saved.id,1,'  自定义整改任务标题  ',{beforeImageId:'selected-before',afterImageId:'selected-after'})
assert.equal(calls.filter(call=>call.path==='createLandTask').at(-1).body.name,'自定义整改任务标题','Persist the user title rather than rebuilding a title from the source patch')
assert.equal(calls.filter(call=>call.path==='createLandTask').at(-1).body.beforeImageId,'selected-before')
assert.equal(calls.filter(call=>call.path==='createLandTask').at(-1).body.afterImageId,'selected-after','Persist the current comparison choices for an uploaded patch too')
assert(calls.filter(call=>call.path.endsWith('/task/page')).every(call=>call.body.keyword===undefined),'Recover associations from source markers even when a custom task title omits the patch number')
await api.deleteUploadedLandObject('2',raw.topicCode,saved.id)
assert.deepEqual(calls.find(item=>item.path.endsWith('/object/delete')).body,{ids:[saved.id]})
linked=[{id:'2660',sceneCode:raw.topicCode,description:'[专题对象:'+saved.id+']'}]
await assert.rejects(api.deleteUploadedLandObject('2',raw.topicCode,saved.id),/已生成任务/)
console.log('PASS: topic-only endpoints, separate object IDs, scene isolation, warning review vs confirmed rectification, source/imagery persistence, existing-task recovery and duplicate prevention')

raw={...raw,topicCode:scene,objectType:'SUSPECT',auditStatus:0};linked=[]
const previousAuditCount=calls.filter(call=>call.path.endsWith('/audit')).length
await api.createLandRecognitionTask('2',scene,saved.id,1,'无需额外人工审核的核查任务')
assert.equal(calls.filter(call=>call.path.endsWith('/audit')).length,previousAuditCount,'A pending suspect may create a verification task without confirming a legal violation')

const beforeUpdateDraws=calls.filter(call=>call.path.endsWith('/draw')).length
const structuredRemark=JSON.stringify({other:{keep:true},landRecognition:{legacyField:'keep'}})
raw={...raw,version:0,remark:structuredRemark}
assert.equal((await api.getLandRecognitionDetail({id:raw.id,deptId:'2'})).description,'','Structured remark must not be shown as a patch description')
raw={...raw,remark:'历史手工备注'}
assert.equal((await api.getLandRecognitionDetail({id:raw.id,deptId:'2'})).description,'历史手工备注','Legacy plain-text remarks remain readable')
raw={...raw,remark:structuredRemark}
const updateInput={...input,id:String(raw.id),version:0,rawRemark:raw.remark,title:'编辑后的图斑',description:'新的说明',beforeImageId:'6',afterImageId:'1'}
const updated=await api.updateLandRecognition(updateInput)
assert.equal(updated.id,raw.id);assert.equal(updated.version,1);assert.equal(updated.area,500)
assert.equal(updated.beforeImageId,'6');assert.equal(updated.afterImageId,'1')
assert.equal(JSON.parse(raw.remark).other.keep,true);assert.equal(JSON.parse(raw.remark).landRecognition.legacyField,'keep')
await assert.rejects(api.updateLandRecognition(updateInput),/版本冲突/,'Never refresh the version and overwrite a concurrent edit automatically')
assert.equal(calls.filter(call=>call.path.endsWith('/draw')).length,beforeUpdateDraws,'Editing must never create a replacement object')
raw={...raw,version:7,remark:structuredRemark}
const infoUpdated=await api.updateLandRecognitionInfo({id:String(raw.id),deptId:'2',sceneCode:scene,version:7,rawRemark:structuredRemark,geometryGeojson:JSON.stringify(polygon),title:'仅修改名称',description:''})
assert.equal(infoUpdated.title,'仅修改名称','仅修改名称时复用对象覆盖更新')
assert.equal(infoUpdated.version,8,'对象版本随更新递增')
assert.equal(JSON.parse(raw.remark).other.keep,true,'编辑信息须保留备注中的其他业务扩展')
assert.equal(JSON.parse(raw.remark).landRecognition.legacyField,'keep','编辑信息须保留图斑扩展字段')
assert.equal(JSON.parse(raw.remark).landRecognition.description,'','空描述应显式清空')
linked=[{id:'rectified',sceneCode:scene,sourceTopicObjectId:raw.id,description:'no legacy marker',geometryAvailable:true}]
assert.equal((await api.getLandRecognitionPage({deptId:'2',sceneCode:scene,pageNum:1,pageSize:10})).records[0].taskId,'rectified','Structured source IDs recover associations without parsing descriptions')
const updatesBefore=calls.filter(c=>c.path.endsWith('/object/update')).length
await assert.rejects(api.updateLandRecognition({...updateInput,version:1}),/已关联任务/,'Block editing when a task was created after the page loaded')
assert.equal(calls.filter(c=>c.path.endsWith('/object/update')).length,updatesBefore)
objectRows=Array.from({length:201},(_,i)=>({...raw,id:String(i),auditStatus:0}))
linked=[{id:'created',sceneCode:scene,sourceTopicObjectId:'200'}]
const start=calls.length
const all=await api.getLandRecognitionPage({deptId:'2',sceneCode:scene,keyword:'演示',pageNum:1,pageSize:10,allForStatus:true})
assert.equal(all.records.length,201)
assert.deepEqual(all.records.filter(row=>row.taskId).map(row=>row.id),['200'])
const batches=calls.slice(start).filter(c=>c.path.endsWith('/object/page'))
assert.deepEqual(batches.map(c=>c.body.pageNum),[1,2])
assert(batches.every(c=>c.body.keyword==='演示'&&c.body.auditStatus===undefined&&c.body.topicCode===scene))
assert.equal(calls.slice(start).filter(c=>c.path.endsWith('/task/page')).length,1)
console.log('PASS: in-place versioned editing, conflict protection, metadata preservation and structured task links')

const previousRaw=raw
raw={...raw,remark:JSON.stringify({landRecognition:{abnormalType:'OTHER',mapServiceIds:['13','10'],beforeImageId:'13',afterImageId:'10'}})}
const emptyDescription=await api.getLandRecognitionDetail({deptId:'2',id:String(raw.id)})
assert.equal(emptyDescription.description,'','Optional missing description must never display the entire JSON metadata')
assert.equal(emptyDescription.beforeImageId,'13');assert.equal(emptyDescription.afterImageId,'10')
raw={...raw,remark:'人工判读说明'}
assert.equal((await api.getLandRecognitionDetail({deptId:'2',id:String(raw.id)})).description,'人工判读说明','Legacy plain remarks remain readable')
raw={...raw,remark:JSON.stringify({description:'已记录的说明',unrelated:{internal:true}})}
assert.equal((await api.getLandRecognitionDetail({deptId:'2',id:String(raw.id)})).description,'已记录的说明')
raw={...raw,remark:JSON.stringify({internal:{value:'metadata'}})}
assert.equal((await api.getLandRecognitionDetail({deptId:'2',id:String(raw.id)})).description,'')
raw=previousRaw
console.log('PASS: structured remarks never leak into patch descriptions, optional descriptions, legacy prose and imagery preservation')

const rectifyScene='STOCK_ILLEGAL_LAND_RECTIFY'
raw={...raw,topicCode:rectifyScene,objectType:'CONFIRMED',sourceType:'UPLOAD',auditStatus:-1,version:0};linked=[]
const rectifyInput={...updateInput,sceneCode:rectifyScene,version:0,rawRemark:raw.remark}
const rectified=await api.updateLandRecognition(rectifyInput)
assert.equal(rectified.id,String(raw.id));assert.equal(rectified.version,1)
assert.equal(rectified.sourceType,'UPLOAD');assert.equal(rectified.sceneCode,rectifyScene)
assert.equal(calls.filter(c=>c.path.endsWith('/draw')).length,beforeUpdateDraws,'Confirmed-upload edits update the existing object rather than creating a replacement')
const rectifyWrites=calls.filter(c=>c.path.endsWith('/object/update')).length
raw={...raw,sourceType:'HAND_DRAW'}
await assert.rejects(api.updateLandRecognition({...rectifyInput,version:1}),/已确认上传图斑/)
raw={...raw,sourceType:'UPLOAD'};linked=[{id:'concurrent-task',sceneCode:rectifyScene,sourceTopicObjectId:raw.id}]
await assert.rejects(api.updateLandRecognition({...rectifyInput,version:1}),/已关联任务/)
assert.equal(calls.filter(c=>c.path.endsWith('/object/update')).length,rectifyWrites,'New associations discovered before saving block the write in both scenes')
console.log('PASS: confirmed-upload boundary editing, same object/version/source preservation and concurrent task-link protection')
