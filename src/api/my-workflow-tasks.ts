import { getGovernanceTaskDetail, getGovernanceTaskPage, getMyTodoTaskPage, type GovernanceTask } from './governance-task'
import { getTaskWorkflow, getWorkflowTodos, type TaskWorkflow, type WorkflowNode } from './task-workflow'
import { collectPages } from './pagination'
import { myTaskWorkState } from '@/utils/task-workflow-state'
import { getBizSceneAssignees } from './scene'
import { projectTaskListWorkflow } from '@/utils/task-list-workflow'
import { resolveWorkspaceSceneId } from '@/workspace/config/registry'

export interface MyWorkflowTask extends GovernanceTask {
  myWorkState: 'pending' | 'handled' | 'scene' | 'legacy'
  myDeadline?: string
  myNodes: WorkflowNode[]
  flow?: TaskWorkflow
}

/** 本人待办/已办按真实节点识别；场景负责人另可查看该场景历史。 */
export async function getMyWorkflowTasks(userId: string, deptId?: string): Promise<{ records: MyWorkflowTask[]; warnings: string[] }> {
  if (!userId) return { records: [], warnings: [] }
  const warnings: string[] = []
  const sceneAssignees = await getBizSceneAssignees(deptId).catch(reason => {
    warnings.push(`场景负责人配置读取失败：${reason instanceof Error ? reason.message : '请重试'}`)
    return []
  })
  const managedScenes = new Set(sceneAssignees.filter(item => String(item.assigneeId) === userId && (!deptId || item.deptId == null || String(item.deptId) === deptId)).map(item => item.sceneCode))
  const labelFailure = (endpoint: string) => (reason: unknown): never => { throw new Error(`${endpoint}：${reason instanceof Error ? reason.message : '请求失败'}`) }
  const [assigned, visible, todos] = await Promise.all([
    collectPages((pageNum, pageSize) => getMyTodoTaskPage({ pageNum, pageSize, deptId })).catch(labelFailure('/api/v1/biz/task/my-todo/page')),
    collectPages((pageNum, pageSize) => getGovernanceTaskPage({ pageNum, pageSize, deptId })).catch(labelFailure('/api/v1/biz/task/page')),
    getWorkflowTodos(deptId).catch(labelFailure('/api/v1/workflow/todo/page')),
  ])
  // 待办记录可能保留流程启动时的旧名称；任务列表中的业务名称优先。
  const candidates = new Map([...assigned, ...visible].map(task => [task.id, task]))
  for (const id of new Set(todos.map(node => node.bizTaskId))) {
    if (candidates.has(id)) continue
    try {
      const detail = await getGovernanceTaskDetail(id)
      if (detail) candidates.set(id, detail.task)
      else warnings.push(`任务 ${id}：关联任务不存在或无法读取，请核对工作流待办数据。`)
    } catch (reason) {
      warnings.push(`任务 ${id}：关联任务读取失败（/api/v1/biz/task/detail），${reason instanceof Error ? reason.message : '请重试'}`)
    }
  }
  const records: MyWorkflowTask[] = []
  const pendingIds = new Set(todos.filter(node => node.status === 'PROCESSING' && node.assigneeId === userId).map(node => node.bizTaskId))
  // 控制并发，兼容大任务列表；每条历史来自服务端，不依赖本地缓存。
  const tasks = [...candidates.values()]
  for (let offset = 0; offset < tasks.length; offset += 4) {
    await Promise.all(tasks.slice(offset, offset + 4).map(async task => {
      try {
        const flow = await getTaskWorkflow(task.id)
        const state = pendingIds.has(task.id) && myTaskWorkState(flow, userId) === 'pending' ? 'pending'
          : flow?.timeline.some(node => node.status === 'COMPLETED' && node.assigneeId === userId) ? 'handled'
          : managedScenes.has(task.sceneCode) ? 'scene' : undefined
        if (!state) return
        const isSupply = resolveWorkspaceSceneId(task.sceneCode, task.sceneName) === 'land-supply-inspection'
        // 供后监测不走人工工作流。保留已有流程记录供核查，不把它算作可办理待办。
        if (isSupply && !flow) return
        // 只对本人相关任务读取详情，使用用户创建/编辑后的任务名称。
        let taskName = task.name
        try {
          const detail = await getGovernanceTaskDetail(task.id)
          if (detail?.task.name && detail.task.name !== '未命名任务') taskName = detail.task.name
        } catch (reason) {
          warnings.push(`${task.taskNo}：任务名称核实失败，${reason instanceof Error ? reason.message : '详情读取失败'}`)
        }
        const myNodes = flow?.timeline.filter(node => node.assigneeId === userId) || []
        if (flow?.currentNode?.assigneeId === userId && !myNodes.some(node => node.id === flow.currentNode?.id)) myNodes.push(flow.currentNode)
        const current = flow?.currentNode?.assigneeId === userId && flow.currentNode.status === 'PROCESSING'
          ? flow.currentNode : [...myNodes].reverse().find(node => node.status === 'PROCESSING')
        const projected = projectTaskListWorkflow(task, flow)
        const completed = [...myNodes].reverse().find(node => node.status === 'COMPLETED')
        records.push({ ...projected, name: taskName, flow, myNodes, myWorkState: isSupply ? 'legacy' : state, myDeadline: current ? current.deadline : completed?.deadline })
      } catch (reason) {
        warnings.push(`${task.taskNo}：${reason instanceof Error ? reason.message : '工作流读取失败'}`)
      }
    }))
  }
  return { records, warnings }
}
