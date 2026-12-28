import clipping, { type MultiPolygon } from 'polygon-clipping'
import type { Boundary } from './imagery-boundary'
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

function containsPoint(point:Point, polygons:MultiPolygon) {
  const [x,y]=point
  return polygons.some(poly=>{
    let inside=false
    for (const ring of poly) for (let i=1;i<ring.length;i++) {
      const [ax,ay]=ring[i-1]!, [bx,by]=ring[i]!
      if (x>=Math.min(ax,bx)&&x<=Math.max(ax,bx)&&y>=Math.min(ay,by)&&y<=Math.max(ay,by)
        && Math.abs((bx-ax)*(y-ay)-(by-ay)*(x-ax))<=1e-12*Math.hypot(bx-ax,by-ay)) return true
      if ((ay>y)!==(by>y) && x<ax+(bx-ax)*(y-ay)/(by-ay)) inside=!inside
    }
    return inside
  })
}

// 将线段按覆盖面边缘切开，逐段判断，防止线穿过孔洞或图幅间隙。
function coversSegment(a:Point,b:Point, polygons:MultiPolygon) {
  const dx=b[0]-a[0],dy=b[1]-a[1]
  const cuts=[0,1]
  for (const polygon of polygons) for (const ring of polygon) for (let i=1;i<ring.length;i++) {
    const start=ring[i-1]!,end=ring[i]!
    const ex=end[0]-start[0],ey=end[1]-start[1]
    const det=dx*ey-dy*ex
    if (!det) continue
    const x=start[0]-a[0],y=start[1]-a[1]
    const t=(x*ey-y*ex)/det,u=(x*dy-y*dx)/det
    if (t>0 && t<1 && u>=0 && u<=1) cuts.push(t)
  }
  cuts.sort((x,y)=>x-y)
  return cuts.slice(1).every((end,i)=>{
    const t=(cuts[i]!+end)/2
    return containsPoint([a[0]+dx*t,a[1]+dy*t],polygons)
  })
}

function rectangle([w,s,e,n]:Extent):MultiPolygon {
  return [[[[w,s],[e,s],[e,n],[w,n],[w,s]]]]
}
function periodDate(value?:string|null) {
  const match=value?.trim().match(/^(\d{4})(?:[-年/.]?(\d{1,2})(?:[-月/.]?(\d{1,2})日?|月)?|Q([1-4])|年)?$/i)
  if (!match) return
  const month=match[4] ? Number(match[4])*3-2 : Number(match[2]||1)
  const day=Number(match[3]||1)
  const date=new Date(Number(match[1]),month-1,day)
  if (date.getMonth()!==month-1 || date.getDate()!==day) return
  return date.getTime()
}

// 服务时间和所属期只用于排序，不把服务注册时间当作拍摄日期。
function stamp(image:TopicImage) {
  const members=image.periodServices || [image]
  const dates=members.map(m=>Date.parse(m.serviceTime || '')).filter(Number.isFinite)
  return dates.length ? Math.min(...dates) : periodDate(image.mapPeriod) ?? periodDate(image.mapPeriodName) ?? Infinity
}

// 凹多边形、多地块的外包框中心可能在任务之外，优先取面内点。
export function taskSample(geometry:TaskGeometryFeatureCollection) {
  const part=taskParts(geometry)[0]
  if (!part) return
  const [w,s,e,n]=part.bounds
  const center:Point=[(w+e)/2,(s+n)/2]
  if (part.polygon && containsPoint(center,[part.paths])) return center
  return part.paths[0]?.[0]
}

export function evolutionName(image:TopicImage) {
  return image.periodServices?.length
    ? image.mapPeriodName?.trim() || image.mapPeriod?.trim() || image.name
    : image.name
}

export function evolutionPeriods(geometry:TaskGeometryFeatureCollection, services:MapServiceItem[], bounds:Map<string,Extent>,
  footprints=new Map<string,Boundary>()) {
  const parts=taskParts(geometry)
  if (!parts.length) return []
  const relevant=services.filter(item=>{
    const box=bounds.get(String(item.id))
    return box && parts.some(p=>intersects(box,p.bounds))
  })
  return topicImages(relevant).flatMap(image=>{
    const ids=(image.periodServices || [image]).map(s=>String(s.id))
    const shapes=ids.map(id=>{
      const footprint=footprints.get(id)
      if (!footprint) return rectangle(bounds.get(id)!)
      return footprint.type==='Polygon' ? [footprint.coordinates] : footprint.coordinates
    })
    const coverage=clipping.union(shapes[0]!,...shapes.slice(1))
    const covered=parts.every(part=>part.polygon
      ? clipping.difference(part.paths,coverage).length===0
      : part.paths.every(path=>path.every((p,i)=>containsPoint(p,coverage) && (!i || coversSegment(path[i-1]!,p,coverage)))))
    return covered ? [{image,name:evolutionName(image),time:stamp(image),estimated:ids.some(id=>!footprints.has(id))}] : []
  }).sort((a,b)=>a.time-b.time || String(a.image.id).localeCompare(String(b.image.id),'en',{numeric:true}))
}

export type EvolutionPeriod = ReturnType<typeof evolutionPeriods>[number]
