import type { MonitorSceneCode } from './monitor-scene'

/**
 * 监测节点的默认草稿。仅为新建时的初始值，服务端已有节点与照片不会被隐式改动。
 *
 * 两种监测场景使用同一套节点结构与间隔规则（相邻超过 7 天），
 * 只有节点名称按各自监管对象命名：复垦看工程阶段，供后看供地履约阶段。
 */
const DEFAULT_NODE_NAMES: Record<MonitorSceneCode, readonly string[]> = {
  LAND_RECLAMATION_SUPERVISE: ['立项前', '施工中', '验收', '维护'],
  LAND_SUPPLY_POST_SUPERVISE: ['供地前', '开工阶段', '竣工验收', '达产履约'],
}

export function defaultMonitorNodes(sceneCode?: string): Array<{ name: string; time: string }> {
  const names = DEFAULT_NODE_NAMES[sceneCode as MonitorSceneCode] || DEFAULT_NODE_NAMES.LAND_RECLAMATION_SUPERVISE
  return names.map(name => ({ name, time: '' }))
}

/** 新增节点的默认名称；基于当前场景，避免供后场景出现复垦阶段的措辞。 */
export function nextMonitorNodeName(sceneCode: string | undefined, index: number): string {
  const names = DEFAULT_NODE_NAMES[sceneCode as MonitorSceneCode] || DEFAULT_NODE_NAMES.LAND_RECLAMATION_SUPERVISE
  return names[index] || `监测节点 ${index + 1}`
}
