import proj4 from 'proj4'
import type { CollectionMediaEntry } from './collection-media-pager'

export type Point = [number, number]
export const entryKey = (entry: CollectionMediaEntry) => `${entry.task.id}:${entry.media.id}`
/** Only the global album can use the inventory total. A partial spatial subset has no authoritative count. */
export function collectionClusterCount(global:boolean,complete:boolean,total:number|undefined,loadedCount:number):number|undefined {
  return global&&total!==undefined?total:complete?loadedCount:undefined
}
export function captureTime(entry: CollectionMediaEntry) {
  const value = Date.parse((entry.media.capturedAt || '').replace(' ', 'T'))
  return Number.isFinite(value) ? value : 0
}
export function photoPosition(entry: CollectionMediaEntry): Point | undefined {
  const { longitude: x, latitude: y } = entry.media
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 85.051129 || (x === 0 && y === 0)) return
  return [x, y]
}
export function photoGroundCorners(entry: CollectionMediaEntry): Point[] | undefined {
  const geo = entry.media.geoReference
  if (!geo?.crs || !Array.isArray(geo.corners) || geo.corners.length !== 4) return
  try {
    const points = geo.corners.map(p => {
      if (!Array.isArray(p) || p.length !== 2 || !p.every(n => typeof n === 'number' && Number.isFinite(n))) throw new Error('Invalid corner')
      return proj4(geo.crs.toUpperCase()==='EPSG:4490'?'+proj=longlat +ellps=GRS80 +no_defs':geo.crs, 'EPSG:4326', p) as Point
    })
    if (points.some(([x,y]) => !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x)>180 || Math.abs(y)>85.051129)) return
    // Reject crossed/degenerate quadrilaterals rather than stretch a photo into a false footprint.
    const turns = points.map((p,i) => { const q=points[(i+1)%4]!, r=points[(i+2)%4]!; return (q[0]-p[0])*(r[1]-q[1])-(q[1]-p[1])*(r[0]-q[0]) })
    if (turns.some(v => Math.abs(v)<1e-14) || !turns.every(v => Math.sign(v)===Math.sign(turns[0]!))) return
    return points
  } catch { return }
}
function meters([x,y]: Point): Point {
  return [x*20037508.342789244/180, Math.log(Math.tan((90+y)*Math.PI/360))*6378137]
}
export interface PhotoSite { key: string; position: Point; entries: CollectionMediaEntry[] }
/** 50m 空间网格仅表示附近拍摄记录，不将其声明为同一正射产品的版本。 */
export function photoSites(entries: CollectionMediaEntry[]): PhotoSite[] {
  const sites=new Map<string,PhotoSite>(), seen=new Set<string>()
  for(const entry of [...entries].sort((a,b)=>captureTime(b)-captureTime(a)||entryKey(a).localeCompare(entryKey(b)))) {
    const position=photoPosition(entry), id=entryKey(entry)
    if(!position||seen.has(id))continue
    seen.add(id)
    const [x,y]=meters(position), key=`${Math.floor(x/50)}:${Math.floor(y/50)}`
    const site=sites.get(key)
    if(site)site.entries.push(entry)
    else sites.set(key,{key,position,entries:[entry]})
  }
  return [...sites.values()]
}
export function clusterPhotoSites(sites: PhotoSite[], project: (point: Point)=>Point, spacing=88) {
  const buckets=new Map<string,Array<{sites:PhotoSite[];point:Point}>>(), clusters:Array<{sites:PhotoSite[];point:Point}>=[]
  for(const site of sites){
    const point=project(site.position),gx=Math.floor(point[0]/spacing),gy=Math.floor(point[1]/spacing)
    let match:typeof clusters[number]|undefined
    for(let x=gx-1;x<=gx+1&&!match;x++)for(let y=gy-1;y<=gy+1&&!match;y++)match=buckets.get(`${x}:${y}`)?.find(group=>Math.hypot(group.point[0]-point[0],group.point[1]-point[1])<spacing)
    if(match)match.sites.push(site)
    else{const group={sites:[site],point};clusters.push(group);const key=`${gx}:${gy}`;buckets.set(key,[...(buckets.get(key)||[]),group])}
  }
  return clusters
}
/** CSS projective transform from the source pixel rectangle to the projected corners. */
export function photoQuadMatrix([a,b,c,d]: Point[], sourceSize:Point=[1,1]): string | undefined {
  if(!a||!b||!c||!d)return
  const [width,height]=sourceSize
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return
  const dx1=b[0]-c[0],dx2=d[0]-c[0],dx3=a[0]-b[0]+c[0]-d[0]
  const dy1=b[1]-c[1],dy2=d[1]-c[1],dy3=a[1]-b[1]+c[1]-d[1]
  const det=dx1*dy2-dx2*dy1
  if(Math.abs(det)<1e-8)return
  const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det
  const values=[(b[0]-a[0]+g*b[0])/width,(b[1]-a[1]+g*b[1])/width,0,g/width,(d[0]-a[0]+h*d[0])/height,(d[1]-a[1]+h*d[1])/height,0,h/height,0,0,1,0,a[0],a[1],0,1]
  if(values.some(v=>!Number.isFinite(v)))return
  return `matrix3d(${values.join(',')})`
}
