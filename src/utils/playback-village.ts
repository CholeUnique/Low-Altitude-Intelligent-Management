export interface PlaybackVillage { name: string; rings: number[][][] }

/** ArcGIS rings use even/odd containment: independent islands are retained and holes are excluded. */
export function findPlaybackVillage(villages: PlaybackVillage[], point: { longitude: number; latitude: number }) {
  const matches = villages.filter(village => {
    let inside = false
    for (const ring of village.rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!, b = ring[j]!
      if ((a[1]! > point.latitude) !== (b[1]! > point.latitude)
        && point.longitude < (b[0]! - a[0]!) * (point.latitude - a[1]!) / (b[1]! - a[1]!) + a[0]!) inside = !inside
    }
    return inside
  })
  const names = [...new Set(matches.map(item => item.name))]
  return names.length === 1 ? names[0] : undefined
}
