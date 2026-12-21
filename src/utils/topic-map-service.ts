import type { MapServiceItem } from '@/api/map-service'
import type { LegendGroup } from '@/components/TopicMapLegend.vue'
import { createAdministrativeBoundaryLayer, createMapServiceLayer, getMapServiceLayerMetadata, type MapServiceLayerHandle, type MapServiceLayerOptions } from './map-service-layer'
import { topicRole } from './geographic-topic'
import { c5Pattern, resolveC5Style, type C5Style } from './land-survey-c5'
import { createTopicRenderer } from './topic-renderer'

export interface TopicServiceLayerHandle extends MapServiceLayerHandle {
  administrative?: boolean
  standardStyles?: Map<string, C5Style>
}

export function serviceLegend(
  service: MapServiceItem,
  handle: TopicServiceLayerHandle,
  color: string | undefined,
  items?: Array<{ value: string; label: string; color: string; checked: boolean }>,
): LegendGroup | undefined {
  const geometry = service.arcGisGeometryType
  if (!geometry && !handle.color) return
  const group: LegendGroup = { key: String(service.id), name: service.name, symbols: [] }
  const visible = items?.filter(item => item.checked)
  if (visible && !visible.length) return
  if (visible && !handle.administrative) {
    group.symbols = visible.map(item => {
      const style = handle.standardStyles?.get(item.value)
      return {
        label: item.label, color: item.color, geometry: geometry || 'esriGeometryPolygon',
        mode: 'filled', standard: !!style, pattern: style && c5Pattern(style),
      }
    })
  } else {
    group.symbols.push({
      label: service.name, color: color || handle.color || '#56bccc', geometry: geometry || 'esriGeometryPolygon',
      mode: handle.administrative ? 'boundary' : 'filled', administrative: handle.administrative,
    })
  }
  return group
}

/** Homepage uses the topic map's published-layer symbols, not random service colors. */
export async function createTopicStyledServiceLayer(service:MapServiceItem,options:MapServiceLayerOptions={}): Promise<TopicServiceLayerHandle> {
  if(!service.arcGisGeometryType)return createMapServiceLayer(service,undefined,options)
  const metadata=await getMapServiceLayerMetadata(service)
  const role=topicRole(service,(metadata.fields||[]).map(field=>field.name||''))
  if(role==='boundary'){
    const handle=await createAdministrativeBoundaryLayer(service)
    handle.setFillOpacity?.(0)
    return Object.assign(handle, { administrative: true })
  }
  const handle=await createMapServiceLayer(service,undefined,options)
  const field=handle.categoryFilter?.fieldName||''
  const standardStyles = new Map<string, C5Style>()
  const categories=(handle.categoryFilter?.values||[]).map(item=>{
    const style=['land','permanent','parcel'].includes(role)?resolveC5Style(field==='DLBM'?item.value:'',item.label):undefined
    if (style && service.arcGisGeometryType === 'esriGeometryPolygon') standardStyles.set(item.value, style)
    const color=role==='project'?'#ffca5d':item.color||handle.color||'#56bccc'
    // Keep homepage's category swatches synchronized with the actual renderer.
    item.color=style?`rgb(${style.rgb.join(',')})`:color
    return {value:item.value,name:item.label,style,color}
  })
  handle.setRenderer?.(createTopicRenderer(field,categories,service.arcGisGeometryType,handle.color,'filled'))
  handle.setFillOpacity?.(1)
  // 改色后同步替换原来的标准渲染器，避免图例变色而地图沿用旧图式。
  const setColor = handle.setColor
  if (setColor) handle.setColor = next => {
    const shades = setColor(next)
    standardStyles.clear()
    const updated = categories.map(({ value, name }, index) => ({ value, name, color: shades[index] || next }))
    handle.setRenderer?.(createTopicRenderer(field, updated, service.arcGisGeometryType, next, 'filled'))
    handle.color = next
    return shades
  }
  return Object.assign(handle, { standardStyles })
}
