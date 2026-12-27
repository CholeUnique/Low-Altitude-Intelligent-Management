import type { MapServiceItem } from '@/api/map-service'

export type TopicImage = MapServiceItem & { periodServices?: MapServiceItem[] }

// 未配置所属期或区划时没有可靠的分组依据，仍按单项提供。
export function topicImages(services: MapServiceItem[]): TopicImage[] {
  const groups = new Map<string, MapServiceItem[]>()
  for (const service of services) {
    const region = service.regionCode?.trim()
    const period = service.mapPeriod?.trim()
    const key = region && period ? JSON.stringify([region, period]) : 'id:' + service.id
    const group = groups.get(key) || []
    group.push(service)
    groups.set(key, group)
  }
  return Array.from(groups.values(), members => {
    const first = members[0]!
    if (members.length === 1) return first
    const name = [first.regionCode, first.mapPeriodName?.trim() || first.mapPeriod, first.name, '共' + members.length + '幅'].join(' · ')
    return { ...first, name, periodServices: members }
  })
}

export function topicImageIds(image: TopicImage) {
  return (image.periodServices || [image]).map(item => String(item.id))
}

/** 叠加影像列表统一显示：分组只看所属期和幅数，单幅仍显示服务名。 */
export function topicImageLabel(image: TopicImage) {
  if (!image.periodServices?.length) return image.name
  return `${image.mapPeriodName?.trim() || image.mapPeriod?.trim() || '影像组'} · 共${image.periodServices.length}幅`
}

export function topicImageSearchText(image: TopicImage) {
  return [topicImageLabel(image), image.name, ...(image.periodServices || []).map(item => item.name)].join(' ').toLowerCase()
}

export function selectedPeriods(options: TopicImage[], ids: Array<string | number>) {
  const byId = new Map<string, string>()
  for (const option of options) {
    for (const id of topicImageIds(option)) byId.set(id, String(option.id))
  }
  return [...new Set(ids.map(id => byId.get(String(id))).filter((id): id is string => !!id))]
}
