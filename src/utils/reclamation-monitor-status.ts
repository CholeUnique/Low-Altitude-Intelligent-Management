import type { GovernanceTask } from '@/api/governance-task'
import type { MonitorNode } from '@/api/monitor'

export type ReclamationMonitorState = 'pending' | 'monitoring' | 'paused' | 'completed' | 'unavailable'

// Monitor detail returns a numeric status and may be unavailable (-1); it does not share the governance enum contract.
export function reclamationMonitorState(task: { taskStatus: number }, nodes: MonitorNode[]): ReclamationMonitorState {
  if (!nodes.length) return 'unavailable'
  if (nodes.length && nodes.every(node => node.fetchStatus === 'PAUSED')) return 'paused'
  if (task.taskStatus === 0 && nodes.every(node => node.fetchStatus === 'PENDING')) return 'pending'
  if (nodes.some(node => ['PENDING', 'DUE', 'FETCHED', 'NO_DATA'].includes(node.fetchStatus))) return 'monitoring'
  return 'unavailable'
}

export function reclamationMonitorProgress(task: GovernanceTask, state: ReclamationMonitorState): GovernanceTask {
  const pending = state === 'pending', completed = state === 'completed'
  return { ...task, workflow: [
    { key: 'monitor-pending', name: '任务创建', status: pending ? 'active' : 'done' },
    { key: 'monitor-active', name: state === 'paused' ? '暂停监测' : completed ? '已完成' : '监测中', status: pending ? 'pending' : completed ? 'done' : 'active' },
  ] }
}
