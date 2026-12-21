/**
 * 专题监测场景的统一口径。
 *
 * 复垦与供后共用同一套监测流程（任务创建 → 时间节点 → 自动拉取 → 暂停/补拉 → 工作台查看），
 * 只是监管的数据对象不同（各自 topicCode 下的地块范围）。凡是“监测场景”相关的判断，
 * 统一走这里。两类工作台均允许系统管理员及任务所属部门管理员进入。
 */
export const MONITOR_SCENE_CODES = ['LAND_RECLAMATION_SUPERVISE', 'LAND_SUPPLY_POST_SUPERVISE'] as const

export type MonitorSceneCode = (typeof MONITOR_SCENE_CODES)[number]

/** 是否是监测类场景（复垦 / 供后）。 */
export function isMonitorScene(code?: string | null): code is MonitorSceneCode {
  return MONITOR_SCENE_CODES.includes(String(code || '').trim().toUpperCase() as MonitorSceneCode)
}

export function isReclamationScene(code?: string | null) {
  return code?.trim().toUpperCase() === 'LAND_RECLAMATION_SUPERVISE'
}

/** 监测场景的展示名称；未知编码返回空串，由调用方决定兜底文案。 */
export function monitorSceneName(code?: string | null): string {
  switch (String(code || '').trim().toUpperCase()) {
    case 'LAND_RECLAMATION_SUPERVISE':
      return '土地复垦全流程监管'
    case 'LAND_SUPPLY_POST_SUPERVISE':
      return '土地供后巡查与履约分析'
    default:
      return ''
  }
}

/** 监测工作台标题；未知编码不猜测名称。 */
export function monitorWorkbenchTitle(code?: string | null): string {
  switch (String(code || '').trim().toUpperCase()) {
    case 'LAND_RECLAMATION_SUPERVISE':
      return '土地复垦监测'
    case 'LAND_SUPPLY_POST_SUPERVISE':
      return '土地供后巡查监测'
    default:
      return '专题监测'
  }
}
