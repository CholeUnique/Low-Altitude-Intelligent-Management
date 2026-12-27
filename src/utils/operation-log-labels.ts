/**
 * 系统操作日志的模块与操作类型中文名。
 *
 * 后端 /oper-log/page 只返回英文编码（module / operateType），不返回中文说明；
 * 页面和筛选下拉都走这里统一翻译，新增操作码时只需补充字典。
 */
export interface OperationLogLabelFields {
  module?: string | null
  moduleDesc?: string | null
  moduleName?: string | null
  operateType?: string | null
  operateTypeDesc?: string | null
  operateTypeName?: string | null
}

/** 模块编码与中文名。后端既有 USER 这类短码，也有 BIZ_ABNORMAL 这类表名风格的编码。 */
export const operationLogModuleNames: Record<string, string> = {
  USER: '用户管理',
  DEPT: '部门管理',
  DEPARTMENT: '部门管理',
  PERM: '权限管理',
  PERMISSION: '权限管理',
  SCENE: '场景管理',
  BIZ_SCENE: '场景管理',
  MAP_SERVICE: '地图服务',
  METADATA: '元数据管理',
  META_TYPE: '元数据类型',
  META_ITEM: '元数据条目',
  SPATIAL_ANALYSIS: '空间分析',
  TASK: '业务任务',
  BIZ_TASK: '任务管理',
  WORKFLOW: '工作流',
  BIZ_ABNORMAL: '图斑管理',
  ABNORMAL: '图斑管理',
  BIZ_GEOMETRY: '图斑几何',
  GEOMETRY: '图斑几何',
  BIZ_ABNORMAL_TYPE: '图斑类型',
  ABNORMAL_TYPE: '图斑类型',
  BIZ_TOPIC: '专题分析',
  BIZ_TICKET: '需求工单',
  BIZ_RESULT_FILE: '成果文件',
  BIZ_FACILITY_IMAGE: '设施上报照片',
  RESULT: '业务成果',
  BIZ_RESULT: '业务成果',
  BIZ_TASK_RESULT: '业务成果',
  BIZ_TOPIC_OBJECT: '专题对象',
  TOPIC_OBJECT: '专题对象',
  BIZ_MONITOR_TASK: '监测任务',
  MONITOR_TASK: '监测任务',
  BIZ_UPLOAD: '数据上传',
  BIZ_UPLOAD_DATASET: '上传数据集',
  BIZ_UPLOAD_FEATURE: '上传要素',
  BIZ_RECOGNITION_SPOT: '识别图斑',
  RECOGNITION: '识别图斑',
  BIZ_FACILITY: '工程设施',
  BIZ_FACILITY_REPORT: '设施问题上报',
  BIZ_TASK_MEDIA: '任务影像',
  BIZ_TASK_MAP_SERVICE: '任务影像服务',
  REQUEST_TICKET: '需求工单',
  UAV_REQUEST_TICKET: '需求工单',
  UAV_MEDIA: '媒体素材',
  UAV_MEDIA_FILE: '媒体素材',
  UAV_DEVICE: '设备',
  UAV_FLIGHT_TASK: '飞行任务',
  UAV_FLIGHT_PLAN: '飞行计划',
  UAV_PROJECT: '项目',
  UAV_WAYLINE: '航线',
  UAV_ASSET: '建模成果',
  UAV_LIVE: '直播',
  UAV_DEPT_EXCLUDE: '部门可见性例外',
  SYSTEM: '系统管理',
  SYS: '系统管理',
  SYS_OPER_LOG: '操作日志',
  SYS_USER: '用户管理',
  SYS_ROLE: '权限管理',
  SYS_PERM: '权限管理',
  SYS_DEPT: '部门管理',
}

/** 操作类型编码与中文名。 */
export const operationLogOperationNames: Record<string, string> = {
  ADD: '新增',
  CREATE: '创建',
  UPDATE: '修改',
  EDIT: '编辑',
  DELETE: '删除',
  PURGE: '彻底删除',
  RESTORE: '恢复',
  STATUS: '修改状态',
  ENABLE: '启用',
  DISABLE: '停用',
  LOGIN: '登录',
  LOGOUT: '退出登录',
  REGISTER: '注册',
  RESET_PASSWORD: '重置密码',
  PASSWORD_RESET: '重置密码',
  PASSWORD: '修改密码',
  GRANT: '授予权限',
  REVOKE: '回收权限',
  SAVE: '保存',
  BIND: '关联',
  UNBIND: '解绑',
  OVERLAY: '叠加分析',
  SPOT_COMPARE: '图斑对比分析',
  SPOT_COMPARE_UPLOAD: '图斑对比分析（SHP 上传）',
  REGION_CLIP: '行政区裁切',
  REGION_RECALC: '行政区重算',
  EXPORT: '导出',
  IMPORT: '导入',
  QUERY: '查询',
  UPLOAD: '上传',
  DOWNLOAD: '下载',
  RECOVER: '恢复下载',
  CLEAN: '清理素材',
  START: '启动',
  STOP: '停止',
  PAUSE: '暂停',
  RESUME: '恢复',
  CANCEL: '取消',
  FINISH: '完成',
  SUBMIT: '提交',
  REJECT: '退回',
  TRANSFER: '转办',
  REASSIGN: '改派',
  AUDIT: '审核',
  REVIEW: '审核',
  IGNORE: '忽略',
  SET_DEPT_ADMIN: '设置部门管理员',
  BATCH_DELETE: '批量删除',
  FORCE_STATUS: '强制变更任务状态',
  MASTER_STATUS: '总状态启停',
  TASK_CREATE: '创建任务',
  TASK_UPDATE: '修改任务',
  TASK_DELETE: '删除任务',
  TASK_EXECUTE: '触发执行',
  TASK_CANCEL: '取消任务',
  TASK_FINISH: '完成任务',
  GEOMETRY_UPSERT: '保存任务范围',
  ABNORMAL_UPDATE: '更新图斑边界',
  ABNORMAL_CREATE: '新增图斑',
  ABNORMAL_DELETE: '删除图斑',
  ABNORMAL_BATCH_DELETE: '批量删除图斑',
  ABNORMAL_RESTORE: '恢复图斑',
  ABNORMAL_PURGE: '彻底删除图斑',
  ABNORMAL_BATCH_PURGE: '批量彻底删除图斑',
  SPOT_CREATE: '新增识别图斑',
  SPOT_UPDATE: '修改识别图斑',
  SPOT_DELETE: '删除识别图斑',
  SPOT_AUDIT: '审核识别图斑',
  SPOT_REVIEW: '审核识别图斑',
  SPOT_IGNORE: '忽略识别图斑',
  SPOT_REVOKE: '撤销识别图斑',
  SPOT_UPLOAD: '上传识别图斑',
  MONITOR_CREATE: '创建监测任务',
  MONITOR_UPDATE: '修改监测任务',
  MONITOR_DELETE: '删除监测任务',
  MONITOR_FETCH: '拉取监测影像',
  MONITOR_NODES: '修改监测节点',
  MONITOR_STATUS: '监测任务启停',
  TOPIC_CREATE: '新增专题对象',
  TOPIC_UPDATE: '修改专题对象',
  TOPIC_DELETE: '删除专题对象',
  TOPIC_AUDIT: '审核专题对象',
  TOPIC_IMPORT: '导入专题对象',
  TASK_START: '启动任务',
  TASK_ASSIGN: '派发任务',
  TASK_GEOMETRY: '保存任务范围',
  TICKET_CREATE: '提交需求工单',
  TICKET_UPDATE: '修改需求工单',
  TICKET_DELETE: '删除需求工单',
  TICKET_REPLY: '回复需求工单',
  TICKET_CLOSE: '关闭需求工单',
  TICKET_ASSIGN: '派发需求工单',
  FACILITY_CREATE: '新增工程设施',
  FACILITY_UPDATE: '修改工程设施',
  FACILITY_DELETE: '删除工程设施',
  FACILITY_REPORT: '上报设施问题',
  WORKFLOW_START: '启动工作流',
  WORKFLOW_SUBMIT: '提交办理',
  WORKFLOW_REJECT: '退回',
  WORKFLOW_TRANSFER: '转办',
  WORKFLOW_REASSIGN: '改派',
  WORKFLOW_FINISH: '结束流程',
  WORKFLOW_FILE_UPLOAD: '上传节点附件',
  WORKFLOW_FILE_DELETE: '删除节点附件',
  FILE_UPLOAD: '上传附件',
  FILE_DELETE: '删除附件',
  RESULT_UPLOAD: '上传成果',
  RESULT_PARSE: '解析成果',
  RESULT_DELETE: '删除成果',
  SRT_GENERATE: '生成字幕',
  THUMB_BACKFILL: '补生成缩略图',
  ASSIGNEE_ADD: '新增负责人',
  ASSIGNEE_UPDATE: '修改负责人',
  IMPORT_FROM_DATASET: '从数据集导入',
}

/** 组合编码兜底用词：仅在整段编码没有直接字典项时逐段翻译。 */
const operationTokens: Record<string, string> = {
  ADD: '新增', CREATE: '创建', UPDATE: '修改', EDIT: '编辑', DELETE: '删除', PURGE: '彻底删除', RESTORE: '恢复',
  STATUS: '状态', ENABLE: '启用', DISABLE: '停用', RESET: '重置', PASSWORD: '密码', GRANT: '授权',
  REVOKE: '撤销', SAVE: '保存', BIND: '关联', UNBIND: '解绑', COMPARE: '对比', SPOT: '图斑', REGION: '行政区',
  CLIP: '裁切', EXPORT: '导出', IMPORT: '导入', QUERY: '查询', DOWNLOAD: '下载', UPLOAD: '上传', PARSE: '解析',
  TASK: '任务', ABNORMAL: '图斑', GEOMETRY: '范围', UPSERT: '保存', WORKFLOW: '工作流', FILE: '附件',
  MASTER: '总', BATCH: '批量', FORCE: '强制', SET: '设置', DEPT: '部门', ADMIN: '管理员', START: '启动',
  FINISH: '完成', CANCEL: '取消', EXECUTE: '执行', SUBMIT: '提交', REJECT: '退回', TRANSFER: '转办',
  REASSIGN: '改派', REVIEW: '审核', AUDIT: '审核', IGNORE: '忽略', RECOVER: '恢复下载', CLEAN: '清理',
  BACKFILL: '回填', THUMB: '缩略图', SRT: '字幕', GENERATE: '生成', PAUSE: '暂停', RESUME: '恢复', SYNC: '同步',
  ASSIGNEE: '负责人', NODES: '节点', UPLOAD_DATASET: '上传数据集', RECOGNITION: '识别', FACILITY: '设施',
  RECALC: '重算', MONITOR: '监测', TOPIC: '专题', TICKET: '工单', REPLY: '回复',
  CLOSE: '关闭', ASSIGN: '派发',
}

/** 模块编码兜底用词；例如 BIZ_ABNORMAL 未在字典中时也能拼出中文。 */
const moduleTokens: Record<string, string> = {
  BIZ: '业务', UAV: '无人机', SYS: '系统', SYSTEM: '系统', USER: '用户', DEPT: '部门', PERM: '权限',
  PERMISSION: '权限', SCENE: '场景', MAP: '地图', SERVICE: '服务', METADATA: '元数据', META: '元数据',
  TYPE: '类型', ITEM: '条目', SPATIAL: '空间', ANALYSIS: '分析', TASK: '任务', WORKFLOW: '工作流',
  ABNORMAL: '图斑', RESULT: '成果', TOPIC: '专题', OBJECT: '对象', MONITOR: '监测', UPLOAD: '上传',
  DATASET: '数据集', FEATURE: '要素', FACILITY: '设施', REPORT: '上报', RECOGNITION: '识别', REQUEST: '需求',
  TICKET: '工单', MEDIA: '素材', FILE: '文件', DEVICE: '设备', FLIGHT: '飞行', PLAN: '计划', PROJECT: '项目',
  WAYLINE: '航线', ASSET: '成果', LIVE: '直播', EXCLUDE: '可见性例外',
  GEOMETRY: '几何', RECALC: '重算', OPER: '操作', LOG: '日志', ROLE: '角色',
}

function textOf(value?: string | null) {
  return value?.trim() || ''
}

/** 中文说明不应被全大写下划线编码绕过；只有真正的说明文字才直接展示。 */
function isRawCode(value: string) {
  return /^[A-Z][A-Z0-9_]*$/.test(value)
}

function translateByTokens(value: string, tokens: Record<string, string>) {
  const parts = value.split('_').filter(Boolean)
  if (!parts.length || !parts.every((part) => tokens[part])) return ''
  return parts.map((part) => tokens[part]).join('')
}

export function operationLogModuleLabel(row: OperationLogLabelFields) {
  const code = textOf(row.module).toUpperCase()
  const desc = textOf(row.moduleDesc) || textOf(row.moduleName)
  if (desc && !isRawCode(desc)) return desc
  if (code && operationLogModuleNames[code]) return operationLogModuleNames[code]
  const combined = translateByTokens(code, moduleTokens)
  if (combined) return combined
  return desc || code || '—'
}

export function operationLogOperationLabel(row: OperationLogLabelFields) {
  const raw = textOf(row.operateType)
  const code = raw.toUpperCase()
  const desc = textOf(row.operateTypeDesc) || textOf(row.operateTypeName)
  if (desc && !isRawCode(desc)) return desc
  if (!code) return desc || '—'
  if (operationLogOperationNames[code]) return operationLogOperationNames[code]
  // 带模块前缀的操作编码仅在两部分均已知时翻译，例如 MAP_SERVICE_MASTER_STATUS。
  for (const [prefix, label] of Object.entries(operationLogModuleNames)) {
    if (code.startsWith(`${prefix}_`)) {
      const rest = code.slice(prefix.length + 1)
      if (operationLogOperationNames[rest]) return `${label} · ${operationLogOperationNames[rest]}`
    }
  }
  const combined = translateByTokens(code, operationTokens)
  if (combined) return combined
  return desc || raw
}
