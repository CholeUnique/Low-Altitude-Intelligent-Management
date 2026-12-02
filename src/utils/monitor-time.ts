/** 监测接口使用本地时间字符串，不做时区转换；兼容分钟和秒两种输入。 */
export function monitorNodeTime(value: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value)
  if (!match) return undefined
  const [, year, month, day, hour, minute, second = '00'] = match
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second))
  if (date.getFullYear() !== Number(year) || date.getMonth() + 1 !== Number(month) || date.getDate() !== Number(day) || date.getHours() !== Number(hour) || date.getMinutes() !== Number(minute) || date.getSeconds() !== Number(second)) return undefined
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`
}

export function monitorErrorMessage(reason: unknown, fallback: string): string {
  const response = (reason as { response?: { data?: { msg?: unknown } } } | null)?.response?.data
  if (typeof response?.msg === 'string' && response.msg.trim()) return response.msg
  return reason instanceof Error ? reason.message : fallback
}
