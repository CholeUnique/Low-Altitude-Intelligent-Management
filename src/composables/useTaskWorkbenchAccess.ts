import { computed, ref, watch, type ComputedRef } from 'vue'
import { getTaskWorkflow } from '@/api/task-workflow'
import { myTaskWorkState } from '@/utils/task-workflow-state'
import { useUserStore } from '@/stores/user'
import { getGovernanceTaskDetail } from '@/api/governance-task'
import { getBizSceneAssignees } from '@/api/scene'
import { isMonitorScene } from '@/utils/monitor-scene'

/** 监测任务由场景负责人办理，复垦和供后也允许系统管理员和本部门管理员进入。 */
export async function canManageMonitorTask(id: string, userId: string, role: string | undefined, deptId: string | undefined, sceneCode: string, departmentAdmin = false) {
  if (!id || !userId || !isMonitorScene(sceneCode)) return false
  if (role !== 'ADMIN' && !deptId) return false
  const detail = await getGovernanceTaskDetail(id)
  const scene = sceneCode.trim().toUpperCase()
  if (String(detail?.task?.id) !== String(id) || String(detail?.task?.sceneCode || '').trim().toUpperCase() !== scene) return false
  if (role === 'ADMIN') return true
  if (!deptId || String(detail?.task?.deptId || '') !== String(deptId)) return false
  if (departmentAdmin) return true
  const assignees = await getBizSceneAssignees(String(deptId), scene)
  return assignees.some(item => String(item.sceneCode || '').trim().toUpperCase() === scene && (!item.deptId || String(item.deptId) === String(deptId)) && String(item.assigneeId || '') === String(userId))
}

/** 兼容旧调用：复垦负责人校验。 */
export function canManageReclamationTask(id: string, userId: string, role: string | undefined, deptId: string | undefined) {
  return canManageMonitorTask(id, userId, role, deptId, 'LAND_RECLAMATION_SUPERVISE')
}

export function useTaskWorkbenchAccess(taskId: ComputedRef<string | undefined>, sceneCode?: ComputedRef<string | undefined>) {
  const user = useUserStore()
  const allowed = ref(false)
  let version = 0
  watch([taskId, () => user.currentUser?.id, () => user.currentUser?.role, () => user.activeDeptId, () => sceneCode?.value, () => user.isActiveDepartmentAdmin], async ([id, userId, role, activeDept, scene, departmentAdmin], _old, onCleanup) => {
    const request = ++version
    allowed.value = false
    onCleanup(() => { version++ })
    if (!id || !userId) return
    try {
      if (isMonitorScene(scene)) {
        const authorized = await canManageMonitorTask(id, String(userId), role, activeDept, String(scene), departmentAdmin)
        if (request === version) allowed.value = authorized
        return
      }
      if (role === 'ADMIN') return
      const flow = await getTaskWorkflow(id)
      if (request === version) allowed.value = Boolean(myTaskWorkState(flow, String(userId)))
    } catch { /* Deny until participation can be verified. */ }
  }, { immediate: true })
  return computed(() => allowed.value)
}

/**
 * 监测专题总览把入口放在每条任务上：同一部门、同一场景内的任务由同一负责人办理，
 * 因此按部门与场景判定一次入口权限。点击进入时仍会逐任务校验，路由守卫也会兜底。
 */
export function useMonitorSceneWorkbenchAccess(sceneCode: ComputedRef<string | undefined>) {
  const user = useUserStore()
  const allowed = ref(false)
  let version = 0
  watch([
    () => user.currentUser?.id,
    () => user.currentUser?.role,
    () => user.activeDeptId,
    () => user.isActiveDepartmentAdmin,
    () => sceneCode?.value,
  ], async ([userId, role, deptId, departmentAdmin, scene], _old, onCleanup) => {
    const request = ++version
    allowed.value = false
    onCleanup(() => { version++ })
    if (!userId || !isMonitorScene(scene)) return
    if (role === 'ADMIN' || (deptId && departmentAdmin)) { allowed.value = true; return }
    if (!deptId) return
    const code = String(scene).trim().toUpperCase()
    try {
      const assignees = await getBizSceneAssignees(String(deptId), code)
      if (request === version) allowed.value = assignees.some(item => String(item.sceneCode || '').trim().toUpperCase() === code
        && (!item.deptId || String(item.deptId) === String(deptId))
        && String(item.assigneeId || '') === String(userId))
    } catch { /* 负责人校验失败时保持不可进入 */ }
  }, { immediate: true })
  return computed(() => allowed.value)
}
