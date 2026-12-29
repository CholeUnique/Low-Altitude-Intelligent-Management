import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import clipping from 'polygon-clipping'

function load(name, dependencies={}) {
  const module={exports:{}}
  const source=readFileSync('src/utils/'+name+'.ts','utf8').replace('import.meta.env.VITE_TIANDITU_TOKEN',"''")
  const result=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  new Function('require','module','exports',result.outputText)(id=>dependencies[id],module,module.exports)
  return module.exports
}
const {evolutionPeriods,taskSample,memberSample}=load('area-evolution',{'./imagery-boundary':load('imagery-boundary'),'./topic-imagery':load('topic-imagery'),'polygon-clipping':{default:clipping}})
const shape=(type,coordinates)=>({type:'FeatureCollection',features:[{type:'Feature',geometry:{type,coordinates}}]})
const ring=[[0,0],[4,0],[4,4],[0,4],[0,0]]
const square=shape('Polygon',[ring])
const period={regionCode:'321202',mapPeriod:'20261212'}
const {parseBoundary,boundaryExtent}=load('imagery-boundary')
const polygon=(...coordinates)=>({type:'Polygon',coordinates})
const boxShape=([w,s,e,n])=>polygon([[w,s],[e,s],[e,n],[w,n],[w,s]])
const evaluate=(boxes,geo=square,metadata=[])=>evolutionPeriods(geo,
  boxes.map((box,id)=>({id,name:'影像'+id,...period,boundaryGeojson:box?JSON.stringify(boxShape(box)):null,...metadata[id]})))
function match(geometry,...footprints){
  const services=footprints.map((shape,id)=>({id,name:'影像'+id,...period,boundaryGeojson:JSON.stringify(shape)}))
  return evolutionPeriods(geometry,services)
}

test('缺失与无效边界不能使用备注矩形兜底，不影响其他影像，矢量服务不参与',()=>{
  const excluded=[]
  const valid={id:1,name:'实测',boundaryGeojson:JSON.stringify(polygon(ring))}
  const missing={id:2,name:'缺失',boundaryGeojson:null,remark:'{"bounds":{"west":0,"east":4,"south":0,"north":4}}'}
  const rows=evolutionPeriods(square,[missing,{...missing,id:3,name:'异常',boundaryGeojson:'{'},
    {...valid,id:4,dataType:'VECTOR'},valid],name=>excluded.push(name))
  assert.deepEqual(rows.map(r=>r.name),['实测'])
  assert.deepEqual(excluded,['缺失','异常'])
  assert.equal(evaluate(halves,square,[{boundaryGeojson:null},{}]).length,0)
})

test('真实边界按期拼接，外包框内未覆盖的部分不可误判',()=>{
  const left=polygon([[0,0],[4,0],[0,4],[0,0]])
  const right=polygon([[4,0],[4,4],[0,4],[4,0]])
  assert.equal(match(square,left).length,0)
  assert.equal(match(shape('Point',[3,3]),left).length,0)
  assert.equal(match(square,left,right)[0].image.periodServices.length,2)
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

test('同期图幅只在各自与任务相交的区域探测，线跨越图幅时也可取样',()=>{
  const sample=(box,geometry=square)=>memberSample(geometry,{boundaryGeojson:JSON.stringify(boxShape(box))})
  assert.deepEqual(sample(halves[0]),[1,2])
  assert.deepEqual(sample(halves[1]),[3,2])
  assert.equal(sample([4,4,5,5]),undefined)
  assert.deepEqual(sample([1,1,3,3],shape('LineString',[[0,2],[4,2]])),[2,2])
  assert.deepEqual(sample(halves[1],shape('MultiPoint',[[1,2],[3,3]])),[3,3])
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

test('首幅任务瓦片就绪即显示，同视野复用并限制图层数，移动或关闭时释放',async t=>{
  const prior={window:globalThis.window,ResizeObserver:globalThis.ResizeObserver}
  globalThis.window={setTimeout,clearTimeout,matchMedia:()=>({matches:false})}
  globalThis.ResizeObserver=class {observe(){} disconnect(){}}
  t.after(()=>Object.assign(globalThis,prior))
  const panes=new Map(),mounted=new Set(),requests=[]
  let invalidate
  const map={
    fitBounds(){},getSize:()=>({x:1280,y:720}),getZoom:()=>18,
    project:()=>({unscaleBy:()=>({floor:()=>({equals:()=>true})})}),
    getPane:key=>panes.get(key),
    createPane(key){
      const pane={style:{},querySelectorAll:()=>({length:20})}
      panes.set(key,pane)
      return pane
    },
    on(events,fn){if(events.includes('movestart'))invalidate=fn},
    off(){},remove(){},
  }
  class GridLayer {
    options={}
    on(name,fn){this[name]=fn;return this}
    off(name){delete this[name];return this}
    addTo(){
      mounted.add(this)
      // 第一幅的边缘瓦片一直在加载，只返回任务位置的 tileload。
      this.loading=true
      queueMicrotask(()=>{
        this.tileload?.({target:this,coords:{x:1,y:1,z:18}})
        if(requests.length>1){this.loading=false;this.load?.()}
      })
    }
    isLoading(){return this.loading}
    getTileSize(){return {x:256,y:256}}
    remove(){mounted.delete(this)}
  }
  const leaflet={GridLayer,LayerGroup:class {},map:()=>map,geoJSON:()=>({addTo:()=>({getBounds:()=>({})})})}
  const {createEvolutionMap}=load('evolution-map',{
    leaflet:{default:leaflet},'./area-evolution':{taskSample},'./evolution-tile':load('evolution-tile'),
    './map-service-layer':{CoverageAwareArcGisTileLayer:class {},createMapServiceLayer:async image=>{
      requests.push(image.id)
      return {layer:new GridLayer()}
    }},
  })
  const viewer=createEvolutionMap({},square)
  t.after(()=>{ if(mounted.size) viewer.dispose() })
  const items=Array.from({length:10},(_,id)=>({image:{id}}))
  const show=async i=>(await viewer.prepare(items[i]))()
  const first=viewer.prepare(items[0])
  assert.equal(viewer.prepare(items[0]),first)
  const showFirst=await first
  showFirst()
  for(const i of [1,2,0,1,2])await show(i)
  assert.deepEqual(requests,[0,1,2])
  for(let i=3;i<10;i++)await show(i)
  assert.equal(mounted.size,8)
  assert.equal(panes.size,8)
  invalidate()
  assert.equal(mounted.size,1)
  await show(8)
  assert.equal(requests.length,11)
  viewer.dispose()
  assert.equal(mounted.size,0)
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
