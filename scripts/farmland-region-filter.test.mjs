import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {arcgisToGeoJSON} from '@terraformer/arcgis'
const mod={exports:{}}
new Function('require','module','exports',ts.transpileModule(readFileSync('src/utils/farmland-region-filter.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>{
 if(id==='@terraformer/arcgis')return {arcgisToGeoJSON}
 if(id==='./map-service-layer')return {}
 if(id==='./topic-upload')return {assertTopicGeometry:data=>assert(data.features.every(f=>f.geometry))}
 throw Error(`Unexpected runtime dependency ${id}; attribute filtering must not import the backend clipping API`)
},mod,mod.exports)
const {administrativeFilterCode,selectedAdministrativeFilters,farmlandRegionRule,readRegionFilterCollection,runFarmlandRegionFilter}=mod.exports
const town={id:'101/4:code:321202002',name:'城西街道',code:'321202002',level:'town'}
const village={id:'101/7:code:3212020012040000000',name:'孙金村',code:'321202001204',level:'village',townName:'城东街道'}
assert.equal(administrativeFilterCode('code:321202100000','town'),'321202100')
assert.equal(administrativeFilterCode('code:3212020012040000000','village'),'321202001204')
assert.throws(()=>administrativeFilterCode('name:城西街道','town'))
const highRule=farmlandRegionRule(['DCBH','XZMC','XZCMC'],false,[town,village])
assert(!highRule.where.includes('DCBH'),'High-standard farmland is queried by name fields, not by its plot-number prefix')
assert(highRule.where.includes("XZMC = '城西街道'"));assert(highRule.where.includes("XZCMC IN ('孙金村')"))
assert(highRule.matches({XZMC:'城西街道',XZCMC:'其他村'}));assert(highRule.matches({XZMC:'城东街道',XZCMC:'孙金村'}));assert(!highRule.matches({XZMC:'其他乡',XZCMC:'孙金村'}),'Homonymous villages outside the parent town are excluded')
const renamed={...village,name:'泰州市红旗良种场',townName:'红旗街道'}
assert(farmlandRegionRule(['XZMC','XZCMC'],false,[renamed]).matches({XZMC:'红旗街道',XZCMC:'红旗良种场'}),'Published city-prefixed village names retain the audited short-name alias')
const escaped=farmlandRegionRule(['XZMC'],false,[{...town,name:"街'道"}]);assert(escaped.where.includes("街''道"))
const permanentRule=farmlandRegionRule(['YJJBNTTBBH'],true,[town,village])
assert(permanentRule.matches({YJJBNTTBBH:'321202001204000012_1'}),'Suffixes do not lose permanent parcels')
assert(!permanentRule.matches({YJJBNTTBBH:'321204001204000012'}))
assert.equal(farmlandRegionRule(['YJJBNTTBBH'],true,[town,{...village,code:'321202002001'}]).where,"(YJJBNTTBBH LIKE '321202002%')",'Nested selections do not duplicate the parent query')
assert.throws(()=>farmlandRegionRule(['项目编号'],false,[town]),/缺少乡镇/)
assert.throws(()=>farmlandRegionRule(['XZQDM'],true,[village]),/YJJBNTTBBH/)
const service=(id,name)=>({id:`101::${id}`,sourceServiceId:'101',name,arcGisLayerId:id,serviceUrl:'https://example.test/MapServer',type:'ARCGIS_MAPSERVER',status:1})
const catalog=[{key:'101/4',service:service(4,'乡级行政区划'),role:'boundary',choices:[{value:'code:321202002',label:'城西街道',objectIds:[2,22]},{value:'code:321202001',label:'城东街道',objectIds:[1]}]},
 {key:'101/6',service:service(6,'高标地块_海陵区'),role:'parcel'}, {key:'101/3',service:service(3,'永久基本农田_海陵区'),role:'permanent'}, {key:'101/5',service:service(5,'高标项目范围'),role:'project'}]
const input={deptId:'1',regions:[{serviceId:'101',layerId:4,objectIds:[2,22]}],targets:[4,6,3,5].map(layerId=>({serviceId:'101',layerId,where:'1=1'})),combineMode:'UNION'}
assert.deepEqual(selectedAdministrativeFilters(input,catalog),[{...town,townName:town.name}],'Separate polygon parts form a single region choice')
const ring=(x,y,size)=>[[x,y],[x,y+size],[x+size,y+size],[x+size,y],[x,y]]
const multipart={attributes:{OBJECTID:22,XZQDM:'321202002',XZQMC:'城西街道'},geometry:{rings:[ring(119.81,32.41,.001).reverse(),ring(119.8,32.4,.01),ring(119.9,32.4,.01)]}}
const response=(features)=>({features,objectIdField:'OBJECTID'})
const converted=readRegionFilterCollection(response([multipart]))
assert.equal(converted.features[0].geometry.type,'MultiPolygon');assert.equal(converted.features[0].geometry.coordinates.length,2,'Hole-first esri rings preserve both disconnected outer polygons')
assert.equal(converted.features[0].properties.sourceObjectId,22)
assert.throws(()=>readRegionFilterCollection(response([multipart,multipart])),/重复/)
const queryCalls=[],installed=[],progress=[],cache=new Map()
const reader={
 metadata:async service=>({fields:(service.arcGisLayerId===6?['OBJECTID','XZMC','XZCMC','DCBH','DLMC']:service.arcGisLayerId===3?['OBJECTID','YJJBNTTBBH','DLMC']:['OBJECTID','XZQDM','XZQMC']).map(name=>({name,type:name==='OBJECTID'?'esriFieldTypeOID':'esriFieldTypeString'}))}),
 query:async(service,fields,where,geometry,options)=>{queryCalls.push({service,fields,where,geometry,options});if(service.arcGisLayerId===4)return response([{...multipart,attributes:{...multipart.attributes,OBJECTID:2}},multipart]);return response([{attributes:{OBJECTID:42,XZMC:'城西街道',XZCMC:'村甲',DCBH:'321202002001YJDK00001',YJJBNTTBBH:'321202002001000001_1',DLMC:'水田'},geometry:{rings:[ring(119.79,32.39,.05)]}}])},
}
const filtered=await runFarmlandRegionFilter(input,catalog,{signal:new AbortController().signal,cache,layer:l=>installed.push(l),progress:p=>progress.push(p)},reader)
assert.equal(filtered.layers.length,4);assert.equal(installed.length,4);assert.equal(filtered.layers.find(l=>l.layerId===5).status,'FAILED','A layer without administrative fields must fail closed, not display all features or quietly submit a clip')
assert.equal(queryCalls.length,3);assert(queryCalls.every(c=>c.geometry&&c.options.allFields&&c.options.maxFeatures===20000),'ID-batched full attributes keep plot identity and click details')
assert(queryCalls.every(c=>!c.where.includes('AND (1=1)')),'Forwarding service rejects redundant tautology conditions; never append them')
const parcel=filtered.layers.find(l=>l.layerId===6).data.features[0];assert.equal(parcel.properties.DCBH,'321202002001YJDK00001');assert.equal(parcel.properties.sourceObjectId,42);assert.equal(parcel.geometry.coordinates[0][0][0],119.79,'Whole parcel is retained even outside the boundary: no hidden geometry clipping')
assert.equal(progress.at(-1),100)
await runFarmlandRegionFilter(input,catalog,{signal:new AbortController().signal,cache},reader);assert.equal(queryCalls.length,3,'Repeating a selection reuses exact successful layer results')
const abort=new AbortController();abort.abort();await assert.rejects(runFarmlandRegionFilter(input,catalog,{signal:abort.signal},reader),e=>e.name==='AbortError')
console.log('PASS: field/number rules, aliases, parent villages, multipart boundaries, complete attributes, cache, cancellation and unsupported layers')
