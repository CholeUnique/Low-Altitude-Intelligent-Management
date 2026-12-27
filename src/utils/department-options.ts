import type { DepartmentOption } from '@/api/auth'

export interface DepartmentOptionRow extends DepartmentOption {
  /** 从部门根节点开始的缩进层级，顶级部门为 0。 */
  depth: number
  hasChildren: boolean
}

/**
 * 把启用部门整理为下拉展示顺序：同级保持接口返回顺序，子部门紧跟其父部门并按深度缩进。
 * 接口暂未返回 parentId 时保持原有平铺顺序；父部门未启用（不在选项中）的节点提升为根，
 * 重复、自引用或错误环引用不会造成重复项或死循环。
 */
export function flattenDepartmentOptions(options: readonly DepartmentOption[]): DepartmentOptionRow[] {
  const byId = new Map(options.map((item) => [item.deptId, item]))
  const childrenByParent = new Map<string, DepartmentOption[]>()
  const roots: DepartmentOption[] = []
  for (const item of options) {
    const parentId = item.parentId && item.parentId !== '0' && item.parentId !== item.deptId && byId.has(item.parentId)
      ? item.parentId
      : ''
    if (!parentId) {
      roots.push(item)
      continue
    }
    const children = childrenByParent.get(parentId) || []
    children.push(item)
    childrenByParent.set(parentId, children)
  }

  const result: DepartmentOptionRow[] = []
  const visited = new Set<string>()
  const visit = (item: DepartmentOption, depth: number) => {
    if (visited.has(item.deptId)) return
    visited.add(item.deptId)
    const children = childrenByParent.get(item.deptId) || []
    result.push({ ...item, depth, hasChildren: children.some((child) => !visited.has(child.deptId)) })
    for (const child of children) visit(child, depth + 1)
  }
  for (const root of roots) visit(root, 0)
  // 只剩互相引用成环的异常数据时，仍按原顺序展示，不能让部门在下拉中消失。
  for (const item of options) visit(item, 0)
  return result
}

/**
 * 筛选栏的部门选项只保留一级部门（无上级、上级为 0/自身或上级不在列表中的根节点）。
 * 后端 /v1/dept/list 返回完整部门树，这里只收窄“可选部门”，不影响表单里选择二级部门。
 */
export function firstLevelDepartmentOptions<T extends DepartmentOption>(options: readonly T[]): T[] {
  const ids = new Set(options.map((item) => item.deptId))
  return options.filter((item) => {
    const parentId = item.parentId ? String(item.parentId) : ''
    if (!parentId || parentId === '0' || parentId === item.deptId) return true
    return !ids.has(parentId)
  })
}
