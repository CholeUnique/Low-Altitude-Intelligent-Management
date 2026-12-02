import { apiClient } from './client'
import { landPolygons, landObjectsFromGeoJSON } from '@/utils/land-supervision-adapter'
import type { LandGeometry } from '@/types/land-supervision'

export const FORESTRY_TOPIC='FOREST_LAW_ENFORCE'
export interface ForestryScope {
  id:string;name:string;objectNo?:string;topicCode:string;objectType:string;area?:number
  geometryJson?:string;geometry?:LandGeometry;propsJson?:string;remark?:string;regionCode?:string
  sourceDesc?:string;sourceType?:string;createTime?:string;lng?:number;lat?:number
}
function scope(raw:ForestryScope):ForestryScope {
  if(raw.topicCode!==FORESTRY_TOPIC||raw.objectType!=='SCOPE')throw new Error('返回对象不是本专题的林业监管范围，已停止操作。')
  return {...raw,id:String(raw.id),geometry:landPolygons(raw.geometryJson)}
}
export async function getForestryScope(deptId:string,id:string){
  const item=scope(await apiClient.post<never,ForestryScope>('/v1/biz/topic/object/detail',{deptId,id}))
  if(item.id!==id)throw new Error('返回监管对象编号不一致。')
  return item
}
export async function listForestryScopes(deptId:string){
  const query={deptId,topicCode:FORESTRY_TOPIC,objectType:'SCOPE'}
  const geometries=landObjectsFromGeoJSON(await apiClient.post('/v1/biz/topic/object/geojson',query))
  const byId=new Map(geometries.filter(item=>item.objectType==='SCOPE').map(item=>[item.id,item.geometry]))
  const records:ForestryScope[]=[]
  for(let pageNum=1;;pageNum++){
    const page=await apiClient.post<never,{records:ForestryScope[];total:number}>('/v1/biz/topic/object/page',{...query,pageNum,pageSize:200})
    if(!Number.isInteger(Number(page.total))||Number(page.total)<0||(!page.records.length&&records.length<Number(page.total)))throw new Error('监管对象分页不完整，请刷新重试。')
    records.push(...page.records.map(raw=>{const item=scope(raw);return {...item,geometry:byId.get(item.id)||item.geometry}}))
    if(new Set(records.map(item=>item.id)).size!==records.length)throw new Error('监管对象分页重复，请刷新重试。')
    if(records.length>=Number(page.total))return records
  }
}
export async function deleteForestryScope(deptId:string,id:string){
  await getForestryScope(deptId,id)
  return apiClient.post('/v1/biz/topic/object/delete',{ids:[id]})
}
