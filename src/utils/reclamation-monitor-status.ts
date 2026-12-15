import type { GovernanceTask } from '@/api/governance-task'
import type { MonitorNode, MonitorTask } from '@/api/monitor'

export type ReclamationMonitorState = 'pending' | 'monitoring' | 'paused' | 'completed' | 'unavailable'

const STATE_LABELS: Record<ReclamationMonitorState, string> = {
  pending: '待执行',
  monitoring: '监测中',
  paused: '暂停监测',
  completed: '已完成',
  unavailable: '暂无监测状态',
}

/** 监测状态的中文名称；与列表、后台管理、专题总览共用同一套措辞。 */
export function monitorStateLabel(state: ReclamationMonitorState): string {
  return STATE_LABELS[state]
}

// Monitor detail returns a numeric status and may be unavailable (-1); it does not share the governance enum contract.
export function reclamationMonitorState(task: { taskStatus: number }, nodes: MonitorNode[]): ReclamationMonitorState {
  if (!nodes.length) return 'unavailable'
  if (nodes.length && nodes.every(node => node.fetchStatus === 'PAUSED')) return 'paused'
  if (task.taskStatus === 0 && nodes.every(node => node.fetchStatus === 'PENDING')) return 'pending'
  if (nodes.some(node => ['PENDING', 'DUE', 'FETCHED', 'NO_DATA'].includes(node.fetchStatus))) return 'monitoring'
  return 'unavailable'
}

/**
 * 由监测详情推导状态文案：优先用后端返回的 taskStatusDesc，
 * 未返回时按监测节点状态换算，避免页面直接显示“状态未返回”。
 */
export function monitorTaskStatusLabel(task: MonitorTask): string | undefined {
  const desc = task.taskStatusDesc?.trim()
  if (desc) return desc
  if (task.taskStatus == null || task.taskStatus < 0) return undefined
  return monitorStateLabel(reclamationMonitorState({ taskStatus: Number(task.taskStatus) }, task.monitorNodes || []))
}

export function reclamationMonitorProgress(task: GovernanceTask, state: ReclamationMonitorState): GovernanceTask {
  const pending = state === 'pending', completed = state === 'completed'
  return { ...task, workflow: [
    // 初始节点表示任务已创建；监测未开始时由第二个节点表达“待执行”语义。
    { key: 'monitor-pending', name: '任务创建', status: pending ? 'active' : 'done', time: task.createTime },
    { key: 'monitor-active', name: state === 'paused' ? '暂停监测' : completed ? '已完成' : state === 'pending' ? '待执行' : '监测中', status: pending ? 'pending' : completed ? 'done' : 'active' },
  ] }
}
