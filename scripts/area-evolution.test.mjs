import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import clipping from 'polygon-clipping'

function load(name, dependencies={}) {
  const module={exports:{}}
  const source=readFileSync('src/utils/'+name+'.ts','utf8')
  const result=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  new Function('require','module','exports',result.outputText)(id=>dependencies[id],module,module.exports)
  return module.exports
}
const {evolutionPeriods,taskSample}=load('area-evolution',{'./topic-imagery':load('topic-imagery'),'polygon-clipping':{default:clipping}})
const shape=(type,coordinates)=>({type:'FeatureCollection',features:[{type:'Feature',geometry:{type,coordinates}}]})
const ring=[[0,0],[4,0],[4,4],[0,4],[0,0]]
const square=shape('Polygon',[ring])
const period={regionCode:'321202',mapPeriod:'20261212'}
const evaluate=(boxes,geo=square,metadata=[])=>evolutionPeriods(geo,
  boxes.map((_,i)=>({id:i,name:'影像'+i,...period,...metadata[i]})),
  new Map(boxes.map((b,i)=>[String(i),b])))
const {parseBoundary,boundaryExtent}=load('imagery-boundary')
const polygon=(...coordinates)=>({type:'Polygon',coordinates})
function match(geometry,...footprints){
  const services=footprints.map((_,id)=>({id,name:'影像'+id,...period}))
  return evolutionPeriods(geometry,services,
    new Map(footprints.map((f,i)=>[String(i),boundaryExtent(f)])),
    new Map(footprints.map((f,i)=>[String(i),f])))
}

test('真实边界按期拼接，外包框内未覆盖的部分不可误判',()=>{
  const left=polygon([[0,0],[4,0],[0,4],[0,0]])
  const right=polygon([[4,0],[4,4],[0,4],[4,0]])
  assert.equal(match(square,left).length,0)
  assert.equal(match(shape('Point',[3,3]),left).length,0)
  assert.equal(match(square,left,right)[0].estimated,false)
  assert.equal(evaluate([[0,0,4,4]])[0].estimated,true)
  const hole=[[1,1],[3,1],[3,3],[1,3],[1,1]]
  const frame=polygon(ring,hole)
  assert.equal(match(square,frame).length,0)
  assert.equal(match(square,frame,polygon(hole)).length,1)
  assert.equal(match(shape('LineString',[[0,2],[4,2]]),frame).length,0)
  assert.equal(match(shape('LineString',[[0,1],[4,1]]),frame).length,1)
  assert.equal(match(shape('Point',[2,2]),frame).length,0)
})

test('边界解析支持多面、Feature 包装和字符串，拒绝未闭合、退化和非经纬度坐标',()=>{
  const multi={type:'MultiPolygon',coordinates:[[ring],[[[5,5],[6,6],[5,6],[5,5]]]]}
  assert.deepEqual(parseBoundary(JSON.stringify({type:'Feature',geometry:multi})),multi)
  assert.deepEqual(boundaryExtent(multi),[0,0,6,6])
  assert.equal(match(shape('MultiPoint',[[0,0],[5,5]]),multi).length,1)
  for(const bad of [null,'invalid',polygon(),polygon(ring.slice(1)),polygon([[0,0],[1,1],[2,2],[0,0]]),
    polygon([[0,0],[181,0],[0,1],[0,0]]),polygon([[0,0],[0,91],[1,0],[0,0]])])
    assert.throws(()=>parseBoundary(bad))
})

const halves=[[0,0,2,4],[2,0,4,4]]

test('时间轴只显示影像名称或分组名，日期只排序，不读取创建时间',()=>{
  const single=evaluate([[0,0,4,4]],square,[{name:'局部正射',serviceTime:'2026-09-24',createTime:'2025-01-01'}])[0]
  assert.equal(single.name,'局部正射')
  assert.equal(single.time,Date.parse('2026-09-24'))
  assert.equal(evaluate(halves,square,[{mapPeriodName:'九龙镇春季航拍'}])[0].name,'九龙镇春季航拍')
  assert.equal(evaluate(halves)[0].name,period.mapPeriod)
  assert.equal(evaluate([[0,0,4,4]],square,[{mapPeriod:null,createTime:'2025-01-01'}])[0].time,Infinity)
})

test('取样点在任务上，避开内环及多地块之间的空隙',()=>{
  assert.deepEqual(taskSample(square),[2,2])
  assert.deepEqual(taskSample(shape('Point',[120,32])),[120,32])
  assert.deepEqual(taskSample(shape('Polygon',[ring,[[1,1],[1,3],[3,3],[3,1],[1,1]]])),[0,0])
  assert.deepEqual(taskSample(shape('MultiPoint',[[1,1],[3,3]])),[1,1])
})

test('缓存空白与临时错误分开处理，最多回退三级且不越过服务下限',async t=>{
  const {sampleEvolutionZoom,EmptyCoverageError}=load('evolution-tile')
  const prior=globalThis.window
  globalThis.window={setTimeout,clearTimeout}
  t.after(()=>{globalThis.window=prior})
  const requests=[]
  const map={getZoom:()=>19,project:()=>({divideBy:()=>({x:2,y:3})})}
  const layer={options:{minNativeZoom:10},tileAddress:z=>String(z)}
  const sample=(signal=new AbortController().signal)=>sampleEvolutionZoom(map,layer,[32,120],signal)
  let status=404
  t.mock.method(globalThis,'fetch',async url=>{requests.push(Number(url));return {status}})
  await assert.rejects(sample(),EmptyCoverageError)
  assert.deepEqual(requests.splice(0),[19,18,17,16])
  layer.options.minNativeZoom=18
  await assert.rejects(sample(),EmptyCoverageError)
  assert.deepEqual(requests.splice(0),[19,18])
  status=403
  await assert.rejects(sample(),/403/)
  assert.deepEqual(requests.splice(0),[19])
  await assert.rejects(sample(AbortSignal.abort()),{name:'AbortError'})
  assert.equal(requests.length,0)
})

test('相邻影像拼接为一期，禁止跨区划或跨期拼接，缺少范围不猜测',()=>{
  assert.equal(evaluate(halves)[0].image.periodServices.length,2)
  for(const change of [{regionCode:'321203'},{mapPeriod:'20260101'},{regionCode:null},{mapPeriod:null}])
    assert.equal(evaluate(halves,square,[{},change]).length,0)
  assert.equal(evaluate([undefined,[1,1,4,4]]).length,0)
  assert.equal(evaluate(halves,shape('FeatureCollection',[])).length,0)
})

test('排除穿过边线的空隙和面内部空洞，保留带内环和不连续地块',()=>{
  assert.equal(evaluate([[0,0,1,4],[2,0,4,4]]).length,0)
  const frame=[[0,0,1,4],[3,0,4,4],[1,0,3,1],[1,3,3,4]]
  assert.equal(evaluate(frame).length,0)
  assert.equal(evaluate(frame,shape('Polygon',[ring,[[1,1],[1,3],[3,3],[3,1],[1,1]]])).length,1)
  const islands=shape('MultiPolygon',[[[[0,0],[1,0],[0,1],[0,0]]],[[[3,3],[4,3],[4,4],[3,3]]]])
  assert.equal(evaluate([[0,0,1,1],[3,3,4,4]],islands).length,1)
})

test('点、线均须完整覆盖，按实际日期排序，未知时间置后',()=>{
  assert.equal(evaluate(halves,shape('Point',[2,4])).length,1)
  assert.equal(evaluate(halves,shape('MultiPoint',[[2,4],[5,4]])).length,0)
  assert.equal(evaluate([[0,0,1,4],[2,0,4,4]],shape('LineString',[[0,0],[4,4]])).length,0)
  const timeline=evaluate(Array(5).fill([0,0,4,4]),square,[
    {},{mapPeriod:'unknown',createTime:'2000-01-01'},{mapPeriod:'2026Q1'},
    {mapPeriod:null,serviceTime:'2025-03-01T14:00:00'},{mapPeriod:'spring',mapPeriodName:'2026年5月2日'}
  ])
  assert.deepEqual(timeline.map(row=>row.image.id),[3,2,4,0,1])
})
