import clipping, { type MultiPolygon } from 'polygon-clipping'
import { parseBoundary, boundaryExtent } from './imagery-boundary'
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
function segmentCuts(a:Point,b:Point, polygons:MultiPolygon) {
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
  return cuts.sort((x,y)=>x-y)
}
function segmentSamples(a:Point,b:Point, polygons:MultiPolygon) {
  const cuts=segmentCuts(a,b,polygons)
  return cuts.slice(1).map((end,i):Point=>{
    const t=(cuts[i]!+end)/2
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
  })
}
function coversSegment(a:Point,b:Point, polygons:MultiPolygon) {
  return segmentSamples(a,b,polygons).every(p=>containsPoint(p,polygons))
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

// 同期图幅可能各自只覆盖半个任务，在各幅与任务的交集内取样。
export function memberSample(geometry:TaskGeometryFeatureCollection, service:MapServiceItem):Point|undefined {
  const shape=parseBoundary(service.boundaryGeojson)
  const polygons=shape.type==='Polygon' ? [shape.coordinates] : shape.coordinates
  for(const part of taskParts(geometry)) {
    if(part.polygon) {
      const overlap=clipping.intersection(part.paths,polygons)
      for(const poly of overlap) {
        const ring=poly[0]!
        const [w,s,e,n]=boundaryExtent({type:'Polygon',coordinates:poly})
        const center:Point=[(w+e)/2,(s+n)/2]
        if(containsPoint(center,[poly])) return center
        // 穿过外环的水平线与各环的交点两两配对，跳过孔洞。
        const y=ring.find(p=>p[1]!==s)?.[1]
        if(y!==undefined) {
          const a:Point=[w,(s+y)/2], b:Point=[e,a[1]]
          const point=segmentSamples(a,b,[poly]).find(p=>containsPoint(p,[poly]))
          if(point) return point
        }
      }
    } else for(const path of part.paths) {
      for(const [i,p] of path.entries()) {
        if(containsPoint(p,polygons)) return p
        if(!i) continue
        const point=segmentSamples(path[i-1]!,p,polygons).find(q=>containsPoint(q,polygons))
        if(point) return point
      }
    }
  }
}

export function evolutionName(image:TopicImage) {
  return image.periodServices?.length
    ? image.mapPeriodName?.trim() || image.mapPeriod?.trim() || image.name
    : image.name
}

export function evolutionPeriods(geometry:TaskGeometryFeatureCollection, services:MapServiceItem[],
  onExcluded?: (name:string, reason:string) => void) {
  const parts=taskParts(geometry)
  if (!parts.length) return []
  // 只用服务发布的边界。外包框用于快速排除，不可替代多边形做包含判断。
  const footprints=new Map<string,MultiPolygon>()
  const relevant=services.filter(item=>{
    if (item.dataType==='VECTOR' || /VECTOR|FEATURE|WFS/i.test(item.type)) return false
    if (!item.boundaryGeojson?.trim()) {
      onExcluded?.(item.name, '地图服务未配置覆盖边界')
      return false
    }
    try {
      const boundary=parseBoundary(item.boundaryGeojson)
      const box=boundaryExtent(boundary)
      if (!parts.some(p=>intersects(box,p.bounds))) return false
      footprints.set(String(item.id),boundary.type==='Polygon' ? [boundary.coordinates] : boundary.coordinates)
      return true
    } catch {
      onExcluded?.(item.name, '地图服务边界格式异常')
      return false
    }
  })
  return topicImages(relevant).flatMap(image=>{
    const members=image.periodServices || [image]
    const shapes=members.map(s=>footprints.get(String(s.id))!)
    try {
      const coverage=clipping.union(shapes[0]!,...shapes.slice(1))
      const covered=coverage.length && parts.every(part=>part.polygon
        ? clipping.difference(part.paths,coverage).length===0
        : part.paths.every(path=>path.every((p,i)=>containsPoint(p,coverage) && (!i || coversSegment(path[i-1]!,p,coverage)))))
      return covered ? [{image,name:evolutionName(image),time:stamp(image)}] : []
    } catch {
      onExcluded?.(evolutionName(image), '边界空间计算失败，请检查面几何')
      return []
    }
  }).sort((a,b)=>a.time-b.time || String(a.image.id).localeCompare(String(b.image.id),'en',{numeric:true}))
}

export type EvolutionPeriod = ReturnType<typeof evolutionPeriods>[number]
