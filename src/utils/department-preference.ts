/** 按账号隔离，退出登录保留偏好，不复用其他账号的 active_dept_id。 */
export function departmentPreferenceKey(userId: string) { return `last_department:${userId}` }

export function resolveLoginDepartment(departments: { deptId: string; isDefault?: boolean }[], remembered?: string | null, initial?: string) {
  const valid = (id?: string | null) => id && departments.some(item => String(item.deptId) === String(id)) ? String(id) : undefined
  const chosen = valid(remembered) || valid(initial) || departments.find(item => item.isDefault)?.deptId || departments[0]?.deptId
  return chosen == null ? undefined : String(chosen)
}
