import clipping from 'polygon-clipping'
import { getMapServiceDetail, type MapServiceItem } from '@/api/map-service'
import { parseBoundary, type Boundary } from './imagery-boundary'

export function readServiceBoundary(raw?: string | null) {
  if (!raw?.trim()) return { label: '未配置', geometry: undefined, error: '' }
  try {
    return { label: '已配置', geometry: parseBoundary(raw), error: '' }
  } catch (error) {
    return { label: '格式异常', geometry: undefined, error: error instanceof Error ? error.message : '边界无法解析' }
  }
}

export function boundaryChange(original: string, text: string, clear: boolean) {
  if (clear && original.trim()) return '' as const
  if (original.trim() === text.trim()) return undefined
  if (!text.trim()) throw new Error('如需删除原边界，请勾选「清空覆盖边界」')
  return parseBoundary(text)
}

// 环起点、方向和多面顺序可能在入库时变化，比较实际覆盖区域。
export function matchesBoundary(expected: Boundary | '', service: Pick<MapServiceItem, 'boundaryGeojson'>) {
  if (service.boundaryGeojson === undefined) return false
  if (expected === '') return !service.boundaryGeojson?.trim()
  try {
    const actual = parseBoundary(service.boundaryGeojson)
    return clipping.xor(expected.coordinates, actual.coordinates).length === 0
  } catch { return false }
}

export async function verifyServiceBoundary(id: MapServiceItem['id'] | undefined, expected: Boundary | '') {
  if (id == null) return '未返回关联地图服务编号，无法核对边界'
  try {
    const detail = await getMapServiceDetail(id)
    if (String(detail.id) !== String(id) || !matchesBoundary(expected, detail))
      return '地图服务详情与提交的边界不一致，请核对服务 ' + id
    return ''
  } catch { return '暂时无法核对地图服务 ' + id + ' 的覆盖边界' }
}
