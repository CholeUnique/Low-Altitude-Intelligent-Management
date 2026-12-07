import { arcgisToGeoJSON } from '@terraformer/arcgis'
import type { RegionClipRequest, RegionClipCollection } from '@/api/region-clip'
import type { MapServiceItem } from '@/api/map-service'
import type { RegionClipResultLayer } from './region-clip'
import { getMapServiceLayerMetadata, queryMapServiceFeatures } from './map-service-layer'
import { assertTopicGeometry } from './topic-upload'

export interface AdministrativeFilterRegion {id:string;name:string;code:string;level:'town'|'village';townName?:string}
export interface AdministrativeFilterLayer {
  key:string;service:MapServiceItem;role:string
  choices?:{value:string;label:string;objectIds?:(string|number)[]}[]
}
export function administrativeFilterCode(value:string,level:'town'|'village'){
  const code=value.replace(/^code:/,'').trim(),length=level==='town'?9:12
  if(!/^\d+$/.test(code)||code.length<length)throw new Error('所选行政区缺少有效的行政区代码，无法按属性筛选')
  return code.slice(0,length)
}
export function selectedAdministrativeFilters(input:RegionClipRequest,layers:AdministrativeFilterLayer[]):AdministrativeFilterRegion[]{
  const towns=layers.filter(layer=>layer.role==='boundary'&&!/村级|行政村|村界/.test(layer.service.name)).flatMap(layer=>(layer.choices||[]).flatMap(choice=>/^code:\d{9,}$/.test(choice.value)?[{code:administrativeFilterCode(choice.value,'town'),name:choice.label}]:[]))
  const result=new Map<string,AdministrativeFilterRegion>()
  for(const source of input.regions){
    const key=`${source.serviceId}/${source.layerId}`,layer=layers.find(layer=>layer.key===key)
    if(!layer)throw new Error('所选行政区图层不在当前专题目录')
    const ids=new Set(source.objectIds.map(String)),level=/村级|行政村|村界/.test(layer.service.name)?'village':'town'
    for(const choice of layer.choices||[]){
      if(!choice.objectIds?.some(id=>ids.has(String(id))))continue
      const code=administrativeFilterCode(choice.value,level)
      result.set(`${level}:${code}`,{id:`${key}:${choice.value}`,name:choice.label,code,level,townName:level==='town'?choice.label:towns.find(town=>code.startsWith(town.code))?.name})
    }
  }
  if(!result.size)throw new Error('请至少选择一个有效行政区')
  return [...result.values()]
}
const literal=(value:string)=>`'${value.replace(/'/g,"''")}'`
function aliases(name:string){return [...new Set([name,name.replace(/^泰州市/,'')])].filter(Boolean)}
/** High-standard parcels use published town/village name fields. Permanent
 * farmland uses its business plot-number prefix, including suffixed numbers. */
export function farmlandRegionRule(fields:string[],permanent:boolean,regions:AdministrativeFilterRegion[]):{where:string;matches:(properties:GeoJSON.GeoJsonProperties)=>boolean}{
  const field=(name:string)=>fields.find(value=>value.toUpperCase()===name)
  if(!regions.length)return {where:'1=0',matches:()=>false}
  if(permanent){
    const number=field('YJJBNTTBBH')
    if(!number)throw new Error('永农图层缺少永久基本农田图斑编号 YJJBNTTBBH，已隐藏该层')
    const codes=[...new Set(regions.map(region=>administrativeFilterCode(region.code,region.level)))].filter((code,_i,all)=>!all.some(other=>other!==code&&code.startsWith(other)))
    return {where:codes.map(code=>`${number} LIKE '${code}%'`).map(clause=>`(${clause})`).join(' OR '),matches:p=>p?.[number]!=null&&codes.some(code=>String(p[number]).startsWith(code))}
  }
  const town=field('XZMC'),village=field('XZCMC')
  const clauses=regions.map(region=>{
    if(region.level==='town'){
      if(!town)throw new Error('图层缺少乡镇名称 XZMC，无法按乡级属性筛选，已隐藏该层')
      return {where:`${town} = ${literal(region.name)}`,matches:(p:GeoJSON.GeoJsonProperties)=>String(p?.[town]??'').trim()===region.name}
    }
    if(!village)throw new Error('图层缺少行政村名称 XZCMC，无法按村级属性筛选，已隐藏该层')
    const names=aliases(region.name),parent=region.townName
    if(town&&!parent)throw new Error(`${region.name}缺少上级乡镇信息，无法排除同名村`)
    const where=`${village} IN (${names.map(literal).join(',')})`
    return {where:town?`(${town} = ${literal(parent!)}) AND (${where})`:where,matches:(p:GeoJSON.GeoJsonProperties)=>(!town||String(p?.[town]??'').trim()===parent)&&names.includes(String(p?.[village]??'').trim())}
  })
  return {where:clauses.map(clause=>`(${clause.where})`).join(' OR '),matches:p=>clauses.some(clause=>clause.matches(p))}
}
export function readRegionFilterCollection(response:Awaited<ReturnType<typeof queryMapServiceFeatures>>):RegionClipCollection{
  const ids=new Set<string>()
  const features=response.features.map(feature=>{
    const id=feature.attributes?.[response.objectIdField]
    if(id==null||ids.has(String(id)))throw new Error('属性筛选返回缺少编号或重复的要素，请重试')
    ids.add(String(id))
    const converted=arcgisToGeoJSON(feature,response.objectIdField) as RegionClipCollection['features'][number]
    converted.properties={...converted.properties,sourceObjectId:id}
    return converted
  })
  const data:RegionClipCollection={type:'FeatureCollection',features}
  // Published layers do not share the aggregate vertex cap of user SHP uploads.
  // Validate every original feature without truncating a large selected region.
  for(const feature of features)assertTopicGeometry({type:'FeatureCollection',features:[feature]},1)
  return data
}
/** Reads full original features directly from ArcGIS; never submits region-clip
 * jobs. A missing field fails closed rather than showing unfiltered parcels. */
export async function runFarmlandRegionFilter(input:RegionClipRequest,catalog:AdministrativeFilterLayer[],options:{signal:AbortSignal;cache?:Map<string,RegionClipResultLayer>;progress?:(percent:number)=>void;layer?:(layer:RegionClipResultLayer)=>void|Promise<void>},reader={metadata:getMapServiceLayerMetadata,query:queryMapServiceFeatures}){
  const regions=selectedAdministrativeFilters(input,catalog),results:RegionClipResultLayer[]=[]
  let next=0,finished=0
  await Promise.all(Array.from({length:Math.min(3,input.targets.length)},async()=>{
    while(next<input.targets.length){
      options.signal.throwIfAborted()
      const target=input.targets[next++]!,key=`${target.serviceId}/${target.layerId}`,item=catalog.find(item=>item.key===key)
      let result:RegionClipResultLayer
      try{
        if(!item)throw new Error('目标图层不在当前专题目录')
        const metadata=await reader.metadata(item.service),fields=metadata.fields?.flatMap(field=>field.name?[field.name]:[])||[]
        options.signal.throwIfAborted()
        const oid=metadata.fields?.find(field=>field.type==='esriFieldTypeOID')?.name||'OBJECTID'
        const source=input.regions.find(source=>`${source.serviceId}/${source.layerId}`===key)
        const rule=item.role==='boundary'?{where:source?`${oid} IN (${source.objectIds.map(id=>typeof id==='number'?String(id):literal(id)).join(',')})`:'1=0'}:farmlandRegionRule(fields,item.role==='permanent'||fields.includes('YJJBNTTBBH'),regions)
        // The forwarding service rejects redundant "AND 1=1" queries. Retain
        // real classification constraints without appending tautologies.
        const constraints=[rule.where,target.where||'1=1'].filter(clause=>clause!=='1=1')
        const where=constraints.includes('1=0')?'1=0':constraints.length>1?constraints.map(clause=>`(${clause})`).join(' AND '):constraints[0]||'1=1'
        const cacheKey=JSON.stringify([input.deptId,item.service.serviceUrl,key,where])
        const cached=options.cache?.get(cacheKey)
        if(cached)result=cached
        else{
          const response=await reader.query(item.service,[],where,true,{signal:options.signal,maxFeatures:20_000,allFields:true})
          options.signal.throwIfAborted()
          const data=readRegionFilterCollection(response)
          if(source){const received=new Set(data.features.map(f=>String(f.properties?.sourceObjectId)));if(source.objectIds.some(id=>!received.has(String(id))))throw new Error('未完整返回所选行政区边界，不能遗漏飞地')}
          result={...target,layerName:item.service.name,status:'SUCCEEDED',sourceFeatureCount:data.features.length,resultFeatureCount:data.features.length,data}
          options.cache?.set(cacheKey,result)
          while(options.cache&&(options.cache.size>16||[...options.cache.values()].reduce((n,item)=>n+(item.data?.features.length||0),0)>40_000)&&options.cache.size>1)options.cache.delete(options.cache.keys().next().value!)
        }
      }catch(error){options.signal.throwIfAborted();result={...target,layerName:item?.service.name||key,status:'FAILED',sourceFeatureCount:0,resultFeatureCount:0,error:error instanceof Error?error.message:'区划属性筛选失败'}}
      options.signal.throwIfAborted();results.push(result);await options.layer?.(result);options.progress?.(++finished/input.targets.length*100)
    }
  }))
  return {layers:results,regions}
}
