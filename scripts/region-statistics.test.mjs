import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const load=(file,deps={})=>{const m={exports:{}};new Function('module','exports','require',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports,id=>deps[id]||{});return m.exports}
const geometry=load('src/utils/spatial-geometry-input.ts',{'./topic-upload':{assertTopicGeometry(){}}})
const {calculateRegionStatistic,calculateAttributedRegionStatistic,RegionStatisticIntegrityError}=load('src/utils/region-statistics.ts',{'./spatial-geometry-input':geometry})
const feature=(x=119)=>({type:'Feature',geometry:{type:'Polygon',coordinates:[[[x,32],[x+.1,32],[x+.1,32.1],[x,32]]]},properties:{originalAreaMu:999999}})
const fc=(features)=>({type:'FeatureCollection',features})
const region=fc([feature()]),high=fc([feature(),feature(130)]),permanent=fc([feature()])
const group=(area)=>({areaSqm:area,spotCount:area?1:0,featureCollection:fc(area?[feature()]:[])})
const responses=[{areaA:100,both:group(60)},{areaA:100,both:group(70)},{areaA:60,both:group(40),aOnly:group(20),bOnly:group(30)}]
const requests=[]
const progress=[]
const result=await calculateRegionStatistic(region,high,permanent,new AbortController().signal,async (input,options)=>{requests.push(input);assert.equal(options.deptId,'7');options.progress?.(10);options.progress?.(70);options.progress?.(100);return responses.shift()},'7',value=>progress.push(value))
assert.deepEqual(result,{areaSqm:100,highAreaSqm:60,permanentAreaSqm:70,overlapAreaSqm:40,onlyHighAreaSqm:20,onlyPermanentAreaSqm:30,diffRate:50/60})
assert.equal(requests.length,3)
assert.equal(progress.at(-1),100);assert(progress.every((value,index)=>value>=0&&value<=100&&(!index||value>=progress[index-1])),'Parallel and sequential calculation stages form one monotonic progress value')
assert(requests.every(input=>input.minAreaSqm===0),'统计不以碎斑阈值丢失面积')
assert.equal(requests[0].geometryB.features.length,1,'包围盒排除远处候选，具体裁切仍由后端完成')
assert.equal(requests[0].geometryA.features[0].geometry,region.features[0].geometry,'前端不修改几何')
assert.deepEqual(requests[0].geometryA.features[0].properties,{})
const fullResponses=[{areaA:100,both:{...group(60),fullAreaSqm:60}},{areaA:100,both:{...group(70),fullAreaSqm:70}},{areaA:60,both:{...group(39),fullAreaSqm:40},aOnly:{...group(19),fullAreaSqm:20},bOnly:{...group(29),fullAreaSqm:30}}]
const fullResult=await calculateRegionStatistic(region,high,permanent,new AbortController().signal,async()=>fullResponses.shift())
assert.equal(fullResult.overlapAreaSqm,40,'完整统计使用 fullAreaSqm 而非过滤后的输出面积')
assert.equal(fullResult.onlyHighAreaSqm,20)
const incomplete=[{areaA:100,both:{...group(50),fullAreaSqm:60}},{areaA:100,both:group(70)}]
await assert.rejects(calculateRegionStatistic(region,high,permanent,new AbortController().signal,async()=>incomplete.shift()),/中间图斑已被阈值过滤/)
const empty=await calculateRegionStatistic(region,fc([]),fc([]),new AbortController().signal,async()=>({areaA:100,both:group(100)}))
assert.deepEqual(empty,{areaSqm:100,highAreaSqm:0,permanentAreaSqm:0,overlapAreaSqm:0,onlyHighAreaSqm:0,onlyPermanentAreaSqm:0,diffRate:null},'无基准地块仍从后端计算区划面积，不能使用原地物属性相加')
const abort=new AbortController();abort.abort()
await assert.rejects(calculateRegionStatistic(region,high,permanent,abort.signal,async()=>{throw Error('不应调用')}))
await assert.rejects(calculateRegionStatistic(region,high,permanent,new AbortController().signal,async()=>{throw Error('后端图斑对比失败（结果 56）：side location conflict')}),/区划与高标田叠加失败.*结果 56.*side location conflict/)
const crsUsed='CGCS2000_3DEG_CM_120E'
const multipart={...feature(),geometry:{type:'MultiPolygon',coordinates:[feature().geometry.coordinates,[[[119.01,32.01],[119.02,32.01],[119.02,32.02],[119.01,32.01]]]]}}
multipart.geometry.coordinates[0].push([[119.01,32.01],[119.02,32.01],[119.02,32.02],[119.01,32.01]])
const highOutput=fc([multipart]),permanentOutput=fc([{...multipart,properties:{areaSqm:5199896.0761}}])
const observed=[
 {resultId:'13',areaA:10000000,crsUsed,both:{...group(6446534.6966),featureCollection:highOutput}},
 {resultId:'14',areaA:10000000,crsUsed,both:{...group(5199896.0761),featureCollection:permanentOutput}},
 {resultId:'12',areaA:6552840.7998,areaB:5306206.9302,crsUsed,both:group(5226095.1525),aOnly:group(1326745.6447),bOnly:group(80111.7802)},
]
const forwarded=[]
await assert.rejects(calculateRegionStatistic(region,high,permanent,new AbortController().signal,async input=>{forwarded.push(input);return observed[forwarded.length-1]}),error=>{
 assert(error instanceof RegionStatisticIntegrityError)
 assert.match(error.message,/39\.30 亩/)
 for(const detail of ['6446534.6966','5199896.0761','5226095.1525','26199.0764','6552840.7998','5306206.9302',`13（${crsUsed}）`,`14（${crsUsed}）`,`12（${crsUsed}）`])assert(error.diagnostics.includes(detail),`Missing backend diagnostic: ${detail}`)
 return true
},'Chengdong backend geometry round-trip inconsistency must remain an error, not be clamped or hidden by a larger tolerance')
assert.equal(forwarded[2].geometryA.features[0].geometry,highOutput.features[0].geometry)
assert.equal(forwarded[2].geometryB.features[0].geometry,permanentOutput.features[0].geometry)
assert.equal(forwarded[2].geometryA.features[0].geometry.coordinates[0].length,2,'Preserve holes and multipart geometry on the next request')
assert.deepEqual(forwarded[2].geometryB.features[0].properties,{},'Strip only properties, never change the geometry to mask backend area drift')
console.log('Regional statistics: backend areas/intersections, zero threshold, bbox candidates, unchanged geometry, empty regions and cancellation passed')
const attributeCalls=[]
const attributed=await calculateAttributedRegionStatistic(region,high,permanent,new AbortController().signal,async input=>{
 attributeCalls.push(input)
 return attributeCalls.length===1?{areaA:100,both:group(100)}:{areaA:110,areaB:70,both:{...group(39),fullAreaSqm:40},aOnly:{...group(69),fullAreaSqm:70},bOnly:{...group(29),fullAreaSqm:30}}
})
assert.deepEqual(attributed,{areaSqm:100,highAreaSqm:110,permanentAreaSqm:70,overlapAreaSqm:40,onlyHighAreaSqm:70,onlyPermanentAreaSqm:30,diffRate:100/110},'Attribute-selected whole parcels may extend outside the administrative polygon; do not clamp or silently clip them')
assert.equal(attributeCalls.length,2,'Only boundary union and parcel comparison, no two boundary-versus-parcel clipping stages')
assert.equal(attributeCalls[1].geometryA.features.length,2,'Do not drop attribute-selected parcels using boundary bbox candidates')
assert.equal(attributeCalls[1].geometryA.features[1].geometry,high.features[1].geometry)
const one=await calculateAttributedRegionStatistic(region,fc([]),permanent,new AbortController().signal,async input=>input.geometryA.features[0].geometry===region.features[0].geometry?{areaA:100}:{areaA:70,areaB:70,both:group(70)})
assert.equal(one.highAreaSqm,0);assert.equal(one.permanentAreaSqm,70);assert.equal(one.onlyPermanentAreaSqm,70);assert.equal(one.overlapAreaSqm,0)
let emptyCalls=0
const noParcels=await calculateAttributedRegionStatistic(region,fc([]),fc([]),new AbortController().signal,async()=>{emptyCalls++;return {areaA:100}})
assert.equal(emptyCalls,1);assert.equal(noParcels.highAreaSqm,0);assert.equal(noParcels.permanentAreaSqm,0)
await assert.rejects(calculateAttributedRegionStatistic(region,high,permanent,abort.signal,async()=>{throw Error('should not run')}),e=>e.name==='AbortError')
console.log('Attributed statistics: whole parcels, backend union/overlap only, full areas, single/empty side and cancellation passed')
