import { computed, ref, watch, type ComputedRef } from 'vue'
import { getTaskWorkflow } from '@/api/task-workflow'
import { myTaskWorkState } from '@/utils/task-workflow-state'
import { useUserStore } from '@/stores/user'
import { getGovernanceTaskDetail } from '@/api/governance-task'
import { getBizSceneAssignees } from '@/api/scene'
import { isMonitorScene } from '@/utils/monitor-scene'

/**
 * 监测场景（复垦 / 供后）的任务不启动工作流，权限按“当前部门已配置的场景负责人”核定。
 * 两种监测场景规则完全相同，只有 sceneCode 不同。
 */
export async function canManageMonitorTask(id: string, userId: string, role: string | undefined, deptId: string | undefined, sceneCode: string) {
  if (!id || !userId || !deptId || role === 'ADMIN' || !isMonitorScene(sceneCode)) return false
  const detail = await getGovernanceTaskDetail(id)
  const scene = sceneCode.trim().toUpperCase()
  if (!detail?.task || String(detail.task.sceneCode || '').trim().toUpperCase() !== scene || String(detail.task.deptId || '') !== String(deptId)) return false
  const assignees = await getBizSceneAssignees(String(deptId), scene)
  return assignees.some(item => String(item.sceneCode || '').trim().toUpperCase() === scene && (!item.deptId || String(item.deptId) === String(deptId)) && String(item.assigneeId || '') === String(userId))
}

/** 兼容旧调用：复垦负责人校验。 */
export function canManageReclamationTask(id: string, userId: string, role: string | undefined, deptId: string | undefined) {
  return canManageMonitorTask(id, userId, role, deptId, 'LAND_RECLAMATION_SUPERVISE')
}

/** Only confirmed workflow participants can open a task workbench. */
export function useTaskWorkbenchAccess(taskId: ComputedRef<string | undefined>, sceneCode?: ComputedRef<string | undefined>) {
  const user = useUserStore()
  const allowed = ref(false)
  let version = 0
  watch([taskId, () => user.currentUser?.id, () => user.currentUser?.role, () => user.activeDeptId, () => sceneCode?.value], async ([id, userId, role, activeDept, scene], _old, onCleanup) => {
    const request = ++version
    allowed.value = false
    onCleanup(() => { version++ })
    if (!id || !userId || role === 'ADMIN') return
    try {
      if (isMonitorScene(scene)) {
        const authorized = await canManageMonitorTask(id, String(userId), role, activeDept, String(scene))
        if (request === version) allowed.value = authorized
        return
      }
      const flow = await getTaskWorkflow(id)
      if (request === version) allowed.value = Boolean(myTaskWorkState(flow, String(userId)))
    } catch { /* Deny until participation can be verified. */ }
  }, { immediate: true })
  return computed(() => allowed.value)
}
