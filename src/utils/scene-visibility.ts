import type { Organization, Scene } from '@/types'
import { portalData } from '@/mocks/portal'
import { resolveWorkspaceSceneId } from '@/workspace/config/registry'

function normalizeSceneKey(value?: string) {
  return value?.trim().toLocaleLowerCase().replace(/[\s_()（）“”'"-]/g, '') || ''
}

/** 共用监测工作台的场景仍是不同业务，不能仅按工作台别名混合筛选。 */
export function distinctMonitorScenes(first?: string, second?: string) {
  const group = (code?: string) => {
    const key = (code || '').trim().toUpperCase()
    if (['LAND_RECLAMATION', 'LAND_RECLAMATION_SUPERVISE'].includes(key)) return 'reclamation'
    if (['LAND_SUPPLY_INSPECTION', 'LAND_SUPPLY_POST_SUPERVISE'].includes(key)) return 'supply'
    return ''
  }
  const a = group(first), b = group(second)
  return Boolean(a && b && a !== b)
}

/**
 * 将后端场景编码/名称归并为当前单位配置的场景。
 * 部门接口偶尔返回不同的编码格式，因此先用工作台别名归一，再比对编码、全称和简称。
 */
export function findOrganizationScene(organization: Organization, sceneCode?: string, sceneName?: string): Scene | undefined {
  const resolvedId = normalizeSceneKey(resolveWorkspaceSceneId(sceneCode || '', sceneName))
  const receivedKeys = new Set([
    resolvedId,
    normalizeSceneKey(sceneCode),
    normalizeSceneKey(sceneName),
  ].filter(Boolean))

  return organization.scenes.find((scene) => [
    normalizeSceneKey(scene.id),
    normalizeSceneKey(scene.name),
    normalizeSceneKey(scene.shortName),
  ].some((key) => receivedKeys.has(key)))
}

interface UnitScopedTask {
  sceneCode?: string
  sceneName?: string
  deptId?: string
  deptName?: string
}

/**
 * 后端部门筛选异常时的前端兜底：按部门隔离。
 * 不用前端固定场景清单排除后端真实任务。
 */
export function isTaskVisibleForOrganization(
  organization: Organization,
  task: UnitScopedTask,
  activeDeptId?: string,
) {
  // 已在门户中明确配置归属的场景只能出现在所属单位视角。
  // 后端历史数据可能存在“部门属于农业农村局、场景却是林业执法监管”这类交叉记录，
  // 仅按 deptName 过滤会导致两个单位同时看到同一场景。
  const configuredOwner = portalData.organizations.find((candidate) => (
    findOrganizationScene(candidate, task.sceneCode, task.sceneName)
  ))
  if (configuredOwner && configuredOwner.id !== organization.id) return false

  const deptName = task.deptName?.trim()
  // 任务接口的 deptId 在部分版本中是数字主键或历史 ID，不能优先拿它与
  // 切换接口返回的部门 ID 做严格比较；有名称时以名称作为可靠的展示隔离依据。
  if (deptName && deptName !== '-') {
    return deptName.includes(organization.shortName)
    || deptName.includes(organization.name)
    || organization.name.includes(deptName)
  }
  return !activeDeptId || !task.deptId || task.deptId === activeDeptId
}
