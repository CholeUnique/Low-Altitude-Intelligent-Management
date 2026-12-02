import type { LandGeometry } from '@/types/land-supervision'

/** 更新指定环上的顶点，保留其他面、孔洞和高程，并维持闭环。 */
export function moveBoundaryVertex(geometry: LandGeometry, polygonIndex: number, ringIndex: number, vertexIndex: number, longitude: number, latitude: number): LandGeometry {
  const next = JSON.parse(JSON.stringify(geometry)) as LandGeometry
  const polygons = next.type === 'Polygon' ? [next.coordinates] : next.coordinates
  const ring = polygons[polygonIndex]![ringIndex]!
  const point = [longitude, latitude, ...ring[vertexIndex]!.slice(2)]
  ring[vertexIndex] = point
  if (vertexIndex === 0) ring[ring.length - 1] = [...point]
  return next
}
