import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(name, dependencies={}) {
  const module={exports:{}}
  const source=readFileSync('src/utils/'+name+'.ts','utf8')
  const result=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  new Function('require','module','exports',result.outputText)(id=>dependencies[id],module,module.exports)
  return module.exports
}
const {evolutionPeriods}=load('area-evolution',{'./topic-imagery':load('topic-imagery')})
const shape=(type,coordinates)=>({type:'FeatureCollection',features:[{type:'Feature',geometry:{type,coordinates}}]})
const ring=[[0,0],[4,0],[4,4],[0,4],[0,0]]
const square=shape('Polygon',[ring])
const period={regionCode:'321202',mapPeriod:'20261212'}
const evaluate=(boxes,geo=square,metadata=[])=>evolutionPeriods(geo,
  boxes.map((_,i)=>({id:i,name:'影像'+i,...period,...metadata[i]})),
  new Map(boxes.map((b,i)=>[String(i),b])))
const halves=[[0,0,2,4],[2,0,4,4]]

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
