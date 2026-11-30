/** 只接受站内前置页面，防止返回到登录页、其他工作台或外部地址。 */
export function workspaceReturnPath(value: unknown, fallback = '/tasks/todo') {
  if (typeof value !== 'string' || !value.startsWith('/') || /^\/\/|[\\\x00-\x20]/.test(value)) return fallback
  const path = value.split(/[?#]/)[0]!
  if (/^\/(?:workspace|login|forbidden)(?:\/|$)/.test(path)) return fallback
  return value
}

export function workspaceEntryOrigin(from: { name?: unknown; fullPath: string; query: Record<string, unknown> }) {
  if (from.name === 'workspace') return workspaceReturnPath(from.query.returnTo, '')
  if (!from.name) return ''
  return workspaceReturnPath(from.fullPath, '')
}
