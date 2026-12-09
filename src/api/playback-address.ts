import { getTiandituAddress } from './geocoding'
import { listEnabledMapServices } from './map-service'
import { administrativeNameField, expandMapServiceSublayers, queryMapServiceFeatures, getMapServiceLayerMetadata } from '@/utils/map-service-layer'
import { findPlaybackVillage, type PlaybackVillage } from '@/utils/playback-village'

/** A player loads only its department's village boundaries once; subsequent positions use local containment. */
export function createPlaybackAddressLookup(deptId: string, token: string) {
  let villages: Promise<PlaybackVillage[]> | undefined
  async function load(signal: AbortSignal): Promise<PlaybackVillage[]> {
    if (!deptId) return []
    const services = await listEnabledMapServices(deptId)
    signal.throwIfAborted()
    const rows: PlaybackVillage[] = []
    for (const service of services.filter(item => /VECTOR|MAPSERVER|FEATURE/i.test(`${item.dataType} ${item.type}`) || /\/(?:Map|Feature)Server/i.test(item.serviceUrl))) {
      signal.throwIfAborted()
      try {
        const layers = await expandMapServiceSublayers(service)
        for (const layer of layers.filter(item => /村级行政|行政村|村界|村级区划/.test(item.name))) {
          const metadata = await getMapServiceLayerMetadata(layer)
          const nameField = administrativeNameField(metadata.fields || [], layer.name)
          if (!nameField) continue
          const { features } = await queryMapServiceFeatures(layer, [], '1=1', true, { signal, allFields: true, maxFeatures: 5000 })
          for (const feature of features) {
            const name = String(feature.attributes?.[nameField] || '').trim()
            if (name && feature.geometry?.rings) rows.push({ name, rings: feature.geometry.rings })
          }
        }
      } catch { signal.throwIfAborted() /* An unavailable boundary service must not prevent coordinate navigation. */ }
    }
    return rows
  }
  return async (point: { longitude: number; latitude: number }, signal: AbortSignal) => {
    // Aborted initial loads are retryable; successful empty results are retained, avoiding metadata requests per frame.
    villages ||= load(signal).catch(reason => { villages = undefined; throw reason })
    const [regions, geocode] = await Promise.allSettled([villages, getTiandituAddress(token, point.longitude, point.latitude, signal)])
    signal.throwIfAborted()
    const village = regions.status === 'fulfilled' ? findPlaybackVillage(regions.value, point) : undefined
    const address = geocode.status === 'fulfilled' ? geocode.value : ''
    if (village) return address.includes(village) ? address : [address, village].filter(Boolean).join(' · ')
    // “郭村镇” contains 村 but is still only a town, not a resolved village.
    if (address) return /村(?![镇乡])|社区|居委会/.test(address) ? address : `${address}（村级区划未匹配）`
    throw geocode.status === 'rejected' ? geocode.reason : new Error('当前位置暂无可用地址')
  }
}
