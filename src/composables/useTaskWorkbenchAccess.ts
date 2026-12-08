import { computed, ref, watch, type ComputedRef } from 'vue'
import { getTaskWorkflow } from '@/api/task-workflow'
import { myTaskWorkState } from '@/utils/task-workflow-state'
import { useUserStore } from '@/stores/user'
import { getGovernanceTaskDetail } from '@/api/governance-task'
import { getBizSceneAssignees } from '@/api/scene'

export async function canManageReclamationTask(id: string, userId: string, role: string | undefined, deptId: string | undefined) {
  if (!id || !userId || !deptId || role === 'ADMIN') return false
  const detail = await getGovernanceTaskDetail(id)
  const scene = 'LAND_RECLAMATION_SUPERVISE'
  if (!detail?.task || detail.task.sceneCode !== scene || String(detail.task.deptId || '') !== String(deptId)) return false
  const assignees = await getBizSceneAssignees(String(deptId), scene)
  return assignees.some(item => item.sceneCode === scene && (!item.deptId || String(item.deptId) === String(deptId)) && String(item.assigneeId || '') === String(userId))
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
      if (scene === 'LAND_RECLAMATION_SUPERVISE') {
        const authorized = await canManageReclamationTask(id, String(userId), role, activeDept)
        if (request === version) allowed.value = authorized
        return
      }
      const flow = await getTaskWorkflow(id)
      if (request === version) allowed.value = Boolean(myTaskWorkState(flow, String(userId)))
    } catch { /* Deny until participation can be verified. */ }
  }, { immediate: true })
  return computed(() => allowed.value)
}
