import type { TaskGeometryFeatureCollection } from '@/api/governance-task'
import type { MapServiceItem } from '@/api/map-service'
import { topicImages, type TopicImage } from './topic-imagery'

type Point = [number, number]
export type Extent = [number, number, number, number]
type Part = { paths: Point[][]; polygon: boolean; bounds: Extent }

function taskParts(geometry: TaskGeometryFeatureCollection) {
  const parts: Part[] = []
  function add(paths: Point[][], polygon = false) {
    const bounds: Extent = [Infinity, Infinity, -Infinity, -Infinity]
    for (const path of paths) for (const [x,y] of path) {
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x)>180 || Math.abs(y)>90) return
      bounds[0]=Math.min(bounds[0],x); bounds[1]=Math.min(bounds[1],y)
      bounds[2]=Math.max(bounds[2],x); bounds[3]=Math.max(bounds[3],y)
    }
    if (Number.isFinite(bounds[0])) parts.push({paths, polygon, bounds})
  }
  for (const {geometry:g} of geometry.features) {
    if (!g || !Array.isArray(g.coordinates)) continue
    const c = g.coordinates
    switch (g.type) {
      case 'Point': add([[c as Point]]); break
      case 'MultiPoint': for (const p of c) add([[p]]); break
      case 'LineString': add([c]); break
      case 'MultiLineString': for (const line of c) add([line]); break
      case 'Polygon': add(c, true); break
      case 'MultiPolygon': for (const polygon of c) add(polygon, true); break
    }
  }
  return parts
}

const intersects = (a:Extent,b:Extent) => a[0]<=b[2] && a[2]>=b[0] && a[1]<=b[3] && a[3]>=b[1]
const contains = (a:Extent,b:Extent) => a[0]<=b[0] && a[2]>=b[2] && a[1]<=b[1] && a[3]>=b[3]

// 裁剪线段得到各幅覆盖的参数区间。仅检查顶点会漏掉两幅之间的空隙。
function coversEdge(a:Point,b:Point,boxes:Extent[]) {
  const intervals:Point[] = []
  for (const box of boxes) {
    let start=0, end=1
    for (const axis of [0,1] as const) {
      const d=b[axis]-a[axis], lo=box[axis]-a[axis], hi=box[axis+2]!-a[axis]
      if (!d) {
        if (lo>0 || hi<0) end=-1
      } else {
        start=Math.max(start,(d>0?lo:hi)/d)
        end=Math.min(end,(d>0?hi:lo)/d)
      }
    }
    if (start<=end) intervals.push([start,end])
  }
  let cursor=0
  for (const [start,end] of intervals.sort((a,b)=>a[0]-b[0])) {
    if (start>cursor) return false
    cursor=Math.max(cursor,end)
    if (cursor>=1) return true
  }
  return false
}

function inside(x:number,y:number,rings:Point[][]) {
  let hit=false
  for (const ring of rings) for (let i=1;i<ring.length;i++) {
    const [ax,ay]=ring[i-1]!, [bx,by]=ring[i]!
    if ((ay>y)!==(by>y) && x<ax+(bx-ax)*(y-ay)/(by-ay)) hit=!hit
  }
  return hit
}

function covered(part: Part, extents:Extent[]) {
  const {bounds,paths,polygon}=part
  if (extents.some(box=>contains(box,bounds))) return true
  const boxes=extents.filter(box=>intersects(box,bounds))
  if (boxes.length<2) return false
  for (const path of paths) for (let i=1;i<path.length;i++) {
    if (!coversEdge(path[i-1]!,path[i]!,boxes)) return false
  }
  if (!polygon) return true
  // 边界已完全覆盖，按矩形边界分割后，未覆盖小格只需验证内部一点即可排除中间空洞。
  function centers(axis:0|1) {
    const lo=bounds[axis], hi=bounds[axis+2]!
    const cuts=[...new Set([lo,hi,...boxes.flatMap(b=>[b[axis],b[axis+2]!])])]
      .filter(v=>v>=lo && v<=hi).sort((a,b)=>a-b)
    return cuts.slice(1).map((v,i)=>(v+cuts[i]!)/2)
  }
  const ys=centers(1)
  for (const x of centers(0)) for (const y of ys) {
    if (!boxes.some(box=>contains(box,[x,y,x,y])) && inside(x,y,paths)) return false
  }
  return true
}

function periodDate(value?:string|null) {
  const match=value?.trim().match(/^(\d{4})(?:[-年/.]?(\d{1,2})(?:[-月/.]?(\d{1,2})日?|月)?|Q([1-4])|年)?$/i)
  if (!match) return
  const month=match[4] ? Number(match[4])*3-2 : Number(match[2]||1)
  const day=Number(match[3]||1)
  const date=new Date(Number(match[1]),month-1,day)
  if (date.getMonth()!==month-1 || date.getDate()!==day) return
  const label=match[4] ? match[1]+' 年第 '+match[4]+' 季度'
    : [match[1],match[2]?.padStart(2,'0'),match[3]?.padStart(2,'0')].filter(Boolean).join('-')
  return {time:date.getTime(), label}
}

function stamp(image:TopicImage) {
  const members=image.periodServices || [image]
  const dated=members.map(m=>m.serviceTime).filter((v):v is string=>!!v && Number.isFinite(Date.parse(v)))
    .sort((a,b)=>Date.parse(a)-Date.parse(b))[0]
  if (dated) return {time:Date.parse(dated), label:dated.slice(0,10)}
  return periodDate(image.mapPeriod) || periodDate(image.mapPeriodName) || {time:Infinity,label:'时间未标注'}
}

export function evolutionPeriods(geometry:TaskGeometryFeatureCollection, services:MapServiceItem[], bounds:Map<string,Extent>) {
  const parts=taskParts(geometry)
  if (!parts.length) return []
  const relevant=services.filter(item=>{
    const box=bounds.get(String(item.id))
    return box && parts.some(p=>intersects(box,p.bounds))
  })
  return topicImages(relevant).flatMap(image=>{
    const boxes=(image.periodServices || [image]).map(s=>bounds.get(String(s.id))!)
    return parts.every(p=>covered(p,boxes)) ? [{image,...stamp(image)}] : []
  }).sort((a,b)=>a.time-b.time || String(a.image.id).localeCompare(String(b.image.id),'en',{numeric:true}))
}

export type EvolutionPeriod = ReturnType<typeof evolutionPeriods>[number]
