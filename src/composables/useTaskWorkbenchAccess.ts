import { computed, ref, watch, type ComputedRef } from 'vue'
import { getTaskWorkflow } from '@/api/task-workflow'
import { myTaskWorkState } from '@/utils/task-workflow-state'
import { useUserStore } from '@/stores/user'

/** Only confirmed workflow participants can open a task workbench. */
export function useTaskWorkbenchAccess(taskId: ComputedRef<string | undefined>) {
  const user = useUserStore()
  const allowed = ref(false)
  let version = 0
  watch([taskId, () => user.currentUser?.id, () => user.currentUser?.role, () => user.activeDeptId], async ([id, userId, role], _old, onCleanup) => {
    const request = ++version
    allowed.value = false
    onCleanup(() => { version++ })
    if (!id || !userId || role === 'ADMIN') return
    try {
      const flow = await getTaskWorkflow(id)
      if (request === version) allowed.value = Boolean(myTaskWorkState(flow, String(userId)))
    } catch { /* Deny until participation can be verified. */ }
  }, { immediate: true })
  return computed(() => allowed.value)
}
