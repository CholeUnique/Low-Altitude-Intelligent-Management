import { apiClient } from './client'
import { createLandTask, getLandTask } from './land-supervision'
import type { MapServiceItem } from './map-service'
import type { RecognitionSpotAddInput } from './recognition-spot'
import type { LandSceneCode, LandTask, LandTaskCreate } from '@/types/land-supervision'
import { landPolygons } from '@/utils/land-supervision-adapter'
import { uploadedLandGeometryIssue } from './land-shp-upload'

export interface LandRecognitionItem {
  version?:number;rawRemark?:string
  sourceType?:string;sourceDatasetId?:string;geometryIssue?:string
  id:string;spotNo:string;sceneCode:string;title:string;description:string;abnormalType:string;abnormalTypeDesc:string
  area?:number;foundTime?:string;handleStatus:number;auditStatus:number;taskId?:string
  boundaryGeoJson?:unknown;mapServices:MapServiceItem[];regionIds:string[];beforeImageId?:string;afterImageId?:string
}
interface TopicObject {
  version?:number
  sourceType?:string;sourceDatasetId?:string|number;beforeImageId?:string|number;afterImageId?:string|number
  id:string|number;objectNo?:string;topicCode:string;objectType:string;name:string;remark?:string;geometryJson?:string
  area?:number;auditStatus:number;createTime?:string
}
const prefix='/v1/biz/topic/object'
const links=new Map<string,string>()
export class LandSpotAlreadyLinkedError extends Error {}
const key=(deptId:string,scene:string,id:string)=>`${deptId}:${scene}:${id}`
/** 结构化 remark 只用于业务字段，不能再把原始 JSON 当作图斑描述展示。 */
function readableRemark(remark?:string){
  const text=(remark||'').trim()
  if(!text)return ''
  try{const parsed=JSON.parse(text);if(parsed&&typeof parsed==='object')return ''}catch{/* Legacy plain-text remarks stay readable. */}
  return text
}
function normalize(raw:TopicObject,deptId:string):LandRecognitionItem {
  let metadata:Record<string,unknown>={}
  let description=raw.remark||''
  try{
    const parsed:unknown=JSON.parse(raw.remark||'{}')
    if(parsed&&typeof parsed==='object'){
      const record=parsed as Record<string,unknown>,recognition=record.landRecognition
      metadata=recognition&&typeof recognition==='object'&&!Array.isArray(recognition)?recognition as Record<string,unknown>:{}
      // Structured remarks are metadata, never user-facing prose. Description is optional.
      description=typeof metadata.description==='string'?metadata.description:typeof record.description==='string'?record.description:''
    }
  }catch{/* Legacy remarks remain plain text. */}
  const beforeImageId=String(raw.beforeImageId ?? metadata.beforeImageId ?? '') || undefined
  const afterImageId=String(raw.afterImageId ?? metadata.afterImageId ?? '') || undefined
  const ids=beforeImageId && afterImageId ? [beforeImageId,afterImageId] : Array.isArray(metadata.mapServiceIds)?metadata.mapServiceIds.map(String):[]
  return {version:raw.version,rawRemark:raw.remark,geometryIssue:raw.sourceType==='UPLOAD'&&raw.geometryJson?uploadedLandGeometryIssue(landPolygons(raw.geometryJson)):undefined,sourceType:raw.sourceType,sourceDatasetId:raw.sourceDatasetId==null?undefined:String(raw.sourceDatasetId),id:String(raw.id),spotNo:raw.objectNo||String(raw.id),sceneCode:raw.topicCode,title:raw.name,
    description,
    abnormalType:String(metadata.abnormalType||''),abnormalTypeDesc:String(metadata.abnormalTypeName||metadata.abnormalType||(raw.objectType==='CONFIRMED'?'确认违规用地':'疑似违规用地')),
    area:raw.area,foundTime:String(metadata.foundTime||raw.createTime||''),auditStatus:raw.auditStatus,
    handleStatus:raw.auditStatus===0?-1:raw.auditStatus===2?4:0,
    boundaryGeoJson:landPolygons(raw.geometryJson),mapServices:ids.map(id=>({id} as MapServiceItem)),
    regionIds:Array.isArray(metadata.regionIds)?metadata.regionIds.map(String):[],
    beforeImageId,afterImageId,
    taskId:links.get(key(deptId,raw.topicCode,String(raw.id))),
  }
}
function assertScene(spot:LandRecognitionItem,scene:LandSceneCode){if(spot.sceneCode!==scene)throw new Error('专题对象不属于当前场景，已停止操作。')}
export async function getLandRecognitionDetail(query:{deptId?:string;id:string}){
  return normalize(await apiClient.post<never,TopicObject>(`${prefix}/detail`,query),query.deptId||'')
}
export async function getLandRecognitionPage(query:{
  deptId?:string;sceneCode:LandSceneCode;keyword?:string;pageNum:number;pageSize:number;allForStatus?:boolean
}){
  // 审核状态不能表示是否已经生成任务。筛选时按批读取不含几何的对象列表，统一关联一次任务。
  const readPage=(pageNum:number,pageSize:number)=>apiClient.post<never,{records:TopicObject[];total:number}>(`${prefix}/page`,{
    deptId:query.deptId,topicCode:query.sceneCode,objectType:query.sceneCode==='ILLEGAL_LAND_EARLY_WARN'?'SUSPECT':'CONFIRMED',
    keyword:query.keyword,pageNum,pageSize,
  })
  const page=query.allForStatus ? await readPage(1,200) : await readPage(query.pageNum,query.pageSize)
  if(query.allForStatus){
    const seen=new Set(page.records.map(item=>String(item.id)))
    for(let n=2;page.records.length<page.total;n++){
      const next=await readPage(n,200)
      if(!next.records.length || next.total!==page.total)throw new Error('图斑列表已变化，请刷新后重试。')
      for(const item of next.records){
        if(seen.has(String(item.id)))throw new Error('图斑分页重复，请刷新后重试。')
        seen.add(String(item.id))
        page.records.push(item)
      }
    }
  }
  const records=page.records.map(item=>normalize(item,query.deptId||''))
  const deptId=query.deptId||''
  const tasks=records.length?await listTaskLinks(deptId,query.sceneCode):[]
  const byObject=indexTaskLinks(tasks)
  for(const item of records){
    const task=linkedTask(byObject,item)
    const cacheKey=key(deptId,query.sceneCode,item.id)
    item.taskId=task?String(task.id):undefined
    if(item.taskId)links.set(cacheKey,item.taskId)
    else links.delete(cacheKey)
    if(item.area==null)item.area=task?.rangeArea
  }
  return {...page,records}
}
export async function saveLandRecognition(input:RecognitionSpotAddInput & {abnormalTypeName?:string;regionIds?:string[];beforeImageId?:string;afterImageId?:string}):Promise<LandRecognitionItem>{
  const raw=await apiClient.post<never,TopicObject>(`${prefix}/draw`,{deptId:input.deptId,topicCode:input.sceneCode,
    objectType:input.sceneCode==='ILLEGAL_LAND_EARLY_WARN'?'SUSPECT':'CONFIRMED',name:input.title,geometryGeojson:input.geometryGeojson,
    remark:JSON.stringify({landRecognition:{description:input.description,abnormalType:input.abnormalType,abnormalTypeName:input.abnormalTypeName,foundTime:input.foundTime,mapServiceIds:input.mapServiceIds,regionIds:input.regionIds,beforeImageId:input.beforeImageId,afterImageId:input.afterImageId}}),
  })
  if(raw?.id==null||raw.topicCode!==input.sceneCode)throw new Error('专题对象保存已受理，但返回编号或场景无效，请刷新核对，勿重复保存。')
  return normalize(raw,input.deptId||'')
}
export async function reviewLandRecognition(deptId:string,scene:LandSceneCode,id:string){
  const spot=await getLandRecognitionDetail({deptId,id});assertScene(spot,scene)
  if(spot.geometryIssue)throw new Error(spot.geometryIssue)
  if(scene!=='ILLEGAL_LAND_EARLY_WARN'||spot.auditStatus!==0)throw new Error('只有待审核的预警专题对象可以审核。')
  await apiClient.post(`${prefix}/audit`,{deptId,id,pass:true,opinion:'人工判读通过，提交场景负责人后续核查。以工作台现场核查及负责人确认结论为准。'})
}
/** Update the same object with the version opened by the user, never a freshly fetched version. */
export async function updateLandRecognition(input:RecognitionSpotAddInput & {id:string;version:number;rawRemark?:string;abnormalTypeName?:string;regionIds?:string[];beforeImageId?:string;afterImageId?:string}):Promise<LandRecognitionItem>{
  const scene=input.sceneCode
  if(scene!=='ILLEGAL_LAND_EARLY_WARN'&&scene!=='STOCK_ILLEGAL_LAND_RECTIFY')throw new Error('当前场景不支持编辑违法用地图斑。')
  if(!Number.isInteger(input.version)||input.version<0)throw new Error('缺少图斑版本，请重新读取后再编辑。')
  if(!landPolygons(input.geometryGeojson))throw new Error('图斑边界必须是有效的经纬度面。')
  if(scene==='STOCK_ILLEGAL_LAND_RECTIFY'){
    const spot=await getLandRecognitionDetail({deptId:input.deptId,id:input.id});assertScene(spot,scene)
    if(spot.sourceType!=='UPLOAD')throw new Error('整改场景仅支持编辑尚未生成任务的已确认上传图斑。')
  }
  if(await findTask(input.deptId||'',scene,{id:input.id,spotNo:input.id}))throw new LandSpotAlreadyLinkedError('图斑已关联任务，不能修改边界。')
  let remark:Record<string,unknown>={}
  try{const parsed=JSON.parse(input.rawRemark||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))remark=parsed}catch{if(input.rawRemark)remark.originalRemark=input.rawRemark}
  const old=remark.landRecognition
  remark.landRecognition={...(old&&typeof old==='object'&&!Array.isArray(old)?old:{}),description:input.description,abnormalType:input.abnormalType,abnormalTypeName:input.abnormalTypeName,foundTime:input.foundTime,mapServiceIds:input.mapServiceIds,regionIds:input.regionIds,beforeImageId:input.beforeImageId,afterImageId:input.afterImageId}
  const raw=await apiClient.post<never,TopicObject>(`${prefix}/update`,{deptId:input.deptId,id:input.id,topicCode:input.sceneCode,name:input.title,geometryGeojson:input.geometryGeojson,remark:JSON.stringify(remark),version:input.version})
  if(String(raw?.id)!==input.id||raw.topicCode!==input.sceneCode||!landPolygons(raw.geometryJson)||!Number.isInteger(raw.version)||(raw.version??-1)<=input.version)throw new Error('图斑更新已受理，但返回结果不完整，请刷新核对。')
  return normalize(raw,input.deptId||'')
}
/** 仅修改专题对象名称与描述，复用对象版本和几何，不改动边界及影像关联。 */
export async function updateLandRecognitionInfo(input:{deptId?:string;id:string;sceneCode:LandSceneCode;version:number;rawRemark?:string;geometryGeojson:string;title:string;description:string}):Promise<LandRecognitionItem>{
  if(!Number.isInteger(input.version)||input.version<0)throw new Error('缺少图斑版本，请重新读取后再编辑。')
  if(!landPolygons(input.geometryGeojson))throw new Error('图斑边界无效，请重新读取后再编辑。')
  let remark:Record<string,unknown>={}
  try{const parsed=JSON.parse(input.rawRemark||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))remark=parsed}catch{if(input.rawRemark)remark.originalRemark=input.rawRemark}
  const old=remark.landRecognition
  remark.landRecognition={...(old&&typeof old==='object'&&!Array.isArray(old)?old:{}),description:input.description}
  const raw=await apiClient.post<never,TopicObject>(`${prefix}/update`,{deptId:input.deptId,id:input.id,topicCode:input.sceneCode,name:input.title,geometryGeojson:input.geometryGeojson,remark:JSON.stringify(remark),version:input.version})
  if(String(raw?.id)!==input.id||raw.topicCode!==input.sceneCode||!Number.isInteger(raw.version)||(raw.version??-1)<=input.version)throw new Error('图斑信息更新已受理，但返回结果不完整，请刷新核对。')
  return normalize(raw,input.deptId||'')
}
export async function deleteUploadedLandObject(deptId:string,scene:LandSceneCode,id:string){
  const spot=await getLandRecognitionDetail({deptId,id});assertScene(spot,scene)
  if(spot.sourceType!=='UPLOAD')throw new Error('此入口仅删除上传的图斑。')
  if(await findTask(deptId,scene,spot))throw new Error('图斑已生成任务，请先在任务中心处理关联业务，不能直接删除。')
  return apiClient.post('/v1/biz/topic/object/delete',{ids:[id]})
}
interface TaskLink {id:string|number;sceneCode:string;topicObjectId?:string|number;sourceTopicObjectId?:string|number;description?:string;geometryAvailable?:boolean;rangeArea?:number}
async function listTaskLinks(deptId:string,scene:LandSceneCode):Promise<TaskLink[]>{
  // Task keyword searches names/numbers only; a custom title need not contain the source patch number.
  const records:TaskLink[]=[]
  for(let pageNum=1;;pageNum++){
    const page=await apiClient.post<never,{records:TaskLink[];total:number}>('/v1/biz/topic/task/page',{deptId,sceneCode:scene,pageNum,pageSize:200})
    if(!Number.isInteger(Number(page.total))||Number(page.total)<0||(!page.records.length&&records.length<Number(page.total)))throw new Error('关联任务分页不完整，暂不能确认是否已生成任务。')
    if(page.records.some(item=>item.sceneCode!==scene))throw new Error('关联任务所属场景不一致。')
    records.push(...page.records)
    if(new Set(records.map(item=>String(item.id))).size!==records.length)throw new Error('关联任务分页重复，请刷新后重试。')
    if(records.length>=Number(page.total))return records
  }
}
function indexTaskLinks(tasks:TaskLink[]){
  const byObject=new Map<string,TaskLink[]>()
  for(const task of tasks){
    const source=task.sourceTopicObjectId??task.topicObjectId
    const ids=source!=null?[String(source)]:Array.from((task.description||'').matchAll(/\[专题对象:([^\]]+)\]/g),match=>match[1]!)
    for(const id of new Set(ids)){
      const group=byObject.get(id)||[]
      group.push(task)
      byObject.set(id,group)
    }
  }
  return byObject
}
async function findTask(deptId:string,scene:LandSceneCode,spot:Pick<LandRecognitionItem,'id'|'spotNo'>):Promise<TaskLink|undefined>{
  return linkedTask(indexTaskLinks(await listTaskLinks(deptId,scene)),spot)
}
function linkedTask(byObject:Map<string,TaskLink[]>,spot:Pick<LandRecognitionItem,'id'|'spotNo'>){
  const matches=byObject.get(spot.id)||[]
  if(matches.length>1)throw new Error(`专题对象 ${spot.spotNo} 已关联多条任务，请由后台核对，停止再次创建。`)
  return matches[0]
}
export async function createLandRecognitionTask(deptId:string,scene:LandSceneCode,id:string,priority:number,taskName?:string,comparison?:{beforeImageId?:string;afterImageId?:string}):Promise<LandTask>{
  if(taskName!==undefined&&(!taskName.trim()||taskName.trim().length>200))throw new Error('任务名称不能为空，且不能超过 200 字。')
  const spot=await getLandRecognitionDetail({deptId,id});assertScene(spot,scene)
  if(spot.geometryIssue)throw new Error(spot.geometryIssue)
  if(spot.auditStatus===2)throw new Error('此图斑已被驳回，不能生成任务。')
  const geometry=landPolygons(spot.boundaryGeoJson)
  if(!geometry)throw new Error('专题对象没有有效面几何，不能生成任务。')
  const found=await findTask(deptId,scene,spot)
  if(found?.geometryAvailable){links.set(key(deptId,scene,id),String(found.id));return getLandTask(deptId,String(found.id))}
  const input:LandTaskCreate={sceneCode:scene,name:taskName?.trim()||`${spot.title.slice(0,140)} · ${spot.spotNo}`,description:`[专题对象:${spot.id}] ${spot.description}`.slice(0,1000),
    priority,geometry,regionIds:spot.regionIds,beforeImageId:comparison?.beforeImageId||spot.beforeImageId||String(spot.mapServices[0]?.id||''),afterImageId:comparison?.afterImageId||spot.afterImageId||String(spot.mapServices[spot.mapServices.length-1]?.id||''),
    sourceObjectId:spot.id,resultTypeCode:scene==='ILLEGAL_LAND_EARLY_WARN'?'SUSPECT_PATCH':'RECTIFY_PROGRESS',requestId:`topic-object:${spot.id}`}
  const task=await createLandTask(deptId,input,found?String(found.id):undefined)
  links.set(key(deptId,scene,id),task.id)
  return task
}
