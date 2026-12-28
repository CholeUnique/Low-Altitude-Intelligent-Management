import type { MultiPolygon, Polygon, Pair } from 'polygon-clipping'

export type Boundary = { type:'Polygon'; coordinates: Polygon } | { type:'MultiPolygon'; coordinates: MultiPolygon }

export function parseBoundary(value:unknown): Boundary {
  if (typeof value==='string') {
    try { value=JSON.parse(value) } catch { throw new Error('边界 JSON 格式错误') }
  }
  const data=value as { type?:string; geometry?:unknown; coordinates?:unknown } | null
  if (data?.type==='Feature') return parseBoundary(data.geometry)
  if (data?.type!=='MultiPolygon' && data?.type!=='Polygon') throw new Error('请选择 Polygon 或 MultiPolygon 面边界')
  function ring(points:unknown):Pair[] {
    if (!Array.isArray(points) || points.length<4) throw new Error('每个边界环至少需要四个坐标点')
    const result=points.map((p):Pair=>{
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0])>180 || Math.abs(p[1])>90)
        throw new Error('边界坐标须为 WGS84 经纬度')
      return [p[0],p[1]]
    })
    if (result[0]![0]!==result[result.length-1]![0] || result[0]![1]!==result[result.length-1]![1]) throw new Error('边界环首尾坐标须相同')
    if (!result.some(([x,y],i)=>i>1 && (x-result[0]![0])*(result[i-1]![1]-result[0]![1]) !== (y-result[0]![1])*(result[i-1]![0]-result[0]![0]))) throw new Error('边界不能退化为点或线')
    return result
  }
  function polygon(paths:unknown) {
    if (!Array.isArray(paths) || !paths.length) throw new Error('边界缺少外环')
    return paths.map(ring)
  }
  if (data.type==='Polygon') return {type:'Polygon',coordinates:polygon(data.coordinates)}
  if (!Array.isArray(data.coordinates) || !data.coordinates.length) throw new Error('边界为空')
  return {type:'MultiPolygon',coordinates:data.coordinates.map(polygon)}
}

export function boundaryExtent(boundary:Boundary):[number,number,number,number] {
  const polygons=boundary.type==='Polygon' ? [boundary.coordinates] : boundary.coordinates
  let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity
  for (const poly of polygons) for (const [x,y] of poly[0]!) {
    west=Math.min(west,x); east=Math.max(east,x); south=Math.min(south,y); north=Math.max(north,y)
  }
  return [west,south,east,north]
}
