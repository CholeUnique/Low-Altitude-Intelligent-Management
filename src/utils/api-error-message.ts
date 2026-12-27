/**
 * 把接口失败转换成可操作的中文提示。
 *
 * 业务错误（ApiBusinessError）本身带中文 msg；这里主要处理 HTTP 层错误，
 * 避免界面直接显示 axios 的英文 "Request failed with status code 404"。
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback
  const response = (error as { response?: { status?: number } }).response
  const status = response?.status
  if (typeof status === 'number') {
    if (status === 404) return '接口不存在（404）：当前环境的服务端未提供该接口，请确认后端版本与 /api 代理地址。'
    if (status === 401) return '登录状态已失效（401），请重新登录后重试。'
    if (status === 403) return '当前账号没有该操作的权限（403）。'
    if (status === 405) return '请求方式不被支持（405），请确认后端接口定义。'
    if (status === 400) return '请求参数不正确（400），请检查填写内容后重试。'
    if (status >= 500) return `服务暂不可用（${status}），请稍后重试。`
    return `请求失败（${status}），请稍后重试。`
  }
  const code = (error as { code?: string }).code
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') return '请求超时，请检查网络后重试。'
  if (code === 'ERR_NETWORK') return '网络连接失败，请检查网络或服务地址。'
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' && message.trim() ? message : fallback
}
