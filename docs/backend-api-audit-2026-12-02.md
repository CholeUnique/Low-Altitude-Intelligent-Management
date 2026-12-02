# 后端接口文档快照更新（2026-12-02）

- 接口文档：`http://223.2.41.169:8080/v3/api-docs`
- 读取日期：2026-12-02（北京时间）
- 文档标题/版本：TzScene 用户认证与管理 API / v1.0.0
- 对比基线：`docs/backend-task-snapshot/openapi-current.json`（2026-11-13，202 个操作）
- 本次快照：`docs/backend-task-snapshot/openapi-current.json`（234 个操作，234 条路径，437 个 schema）

## 变化概览

- 操作：新增 32，删除 0，说明变更 3（202 → 234）
- 路径：202 → 234
- Schema：新增 56，删除 0（381 → 437）

## 新增接口

| 方法 | 路径 | 分组 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/uav/media/transcode/file/{mediaId}` | 无人机-媒体素材 | 本地转码文件服务（GET 二进制流） |
| POST | `/api/v1/biz/monitor/task/create` | 专题分析-通用监测任务 | 创建监测任务 |
| POST | `/api/v1/biz/monitor/task/delete` | 专题分析-通用监测任务 | 删除监测任务 |
| POST | `/api/v1/biz/monitor/task/detail/{taskId}` | 专题分析-通用监测任务 | 监测任务详情 |
| POST | `/api/v1/biz/monitor/task/page` | 专题分析-通用监测任务 | 监测任务分页 |
| POST | `/api/v1/biz/monitor/task/status` | 专题分析-通用监测任务 | 暂停/启动监测 |
| POST | `/api/v1/biz/monitor/task/update-nodes` | 专题分析-通用监测任务 | 全量替换监测节点 |
| POST | `/api/v1/biz/monitor/task/{taskId}/fetch` | 专题分析-通用监测任务 | 手动触发拉取 |
| POST | `/api/v1/biz/task/geometry/abnormal-update` | 业务任务 | 更新识别图斑边界 |
| POST | `/api/v1/biz/topic/object/audit` | 专题分析-自规局专题对象 | 预警疑似违规审核 |
| POST | `/api/v1/biz/topic/object/delete` | 专题分析-自规局专题对象 | 专题对象批量删除 |
| POST | `/api/v1/biz/topic/object/detail` | 专题分析-自规局专题对象 | 专题对象详情 |
| POST | `/api/v1/biz/topic/object/draw` | 专题分析-自规局专题对象 | 手工绘制新增专题对象 |
| POST | `/api/v1/biz/topic/object/geojson` | 专题分析-自规局专题对象 | 专题对象 GeoJSON（FeatureCollection） |
| POST | `/api/v1/biz/topic/object/import-from-dataset` | 专题分析-自规局专题对象 | 从上传数据集转入专题对象 |
| POST | `/api/v1/biz/topic/object/page` | 专题分析-自规局专题对象 | 专题对象分页 |
| POST | `/api/v1/biz/topic/object/stats` | 专题分析-专题统计 | 专题对象计数（看板） |
| POST | `/api/v1/biz/topic/object/update` | 专题分析-自规局专题对象 | 覆盖编辑已有图斑 |
| POST | `/api/v1/biz/topic/stats` | 专题分析-专题统计 | 专题任务状态分布 |
| POST | `/api/v1/biz/topic/task/page` | 专题分析-专题统计 | 专题内任务列表（只读分页） |
| POST | `/api/v1/biz/upload/convert` | 业务-通用上传 | 联动导入识别图斑（PRD §3.4） |
| POST | `/api/v1/biz/upload/delete` | 业务-通用上传 | 数据集删除（基于 id） |
| POST | `/api/v1/biz/upload/page` | 业务-通用上传 | 数据集分页查询（六级共享） |
| POST | `/api/v1/biz/upload/shp/upload` | 业务-通用上传 | shp 通用上传（自动保存） |
| POST | `/api/v1/uav/device/drone-summary` | 无人机-设备 | 飞行器飞行汇总 |
| POST | `/api/v1/uav/flight-plan/devices` | 无人机-飞行计划 | 按计划批量查询关联执行设备 |
| POST | `/api/v1/uav/flight-plan/result/page` | 无人机-飞行计划 | 按飞行计划汇总采集素材分页 |
| POST | `/api/v1/uav/media/recover` | 无人机-媒体素材 | 恢复下载（支持已清理素材） |
| POST | `/api/v1/uav/media/transcode` | 无人机-媒体素材 | 受理视频 H.264 播放转码（异步） |
| POST | `/api/v1/uav/media/transcode/status` | 无人机-媒体素材 | 查询视频转码状态 |
| POST | `/api/v1/workflow/assignee/options` | 工作流 | 下一节点办理人候选 |
| POST | `/api/v1/workflow/file/view` | 工作流 | 节点附件查看（二进制流例外） |

## 说明文字变更

| 方法 | 路径 | 原说明 | 现说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/uav/media/file/{mediaId}` | 本地素材文件服务（GET 二进制流） | 素材文件服务（GET 二进制流 / 302 兜底） |
| POST | `/api/v1/biz/recognition/spot/upload/confirm` | 上传导入识别图斑-第二步：映射确认落库 | 上传导入识别图斑-第二步：映射确认落库（已废弃） |
| POST | `/api/v1/biz/recognition/spot/upload/preview` | 上传导入识别图斑-第一步：解析预览（multipart） | 上传导入识别图斑-第一步：解析预览（multipart，已废弃） |

## 新增 Schema

- `AbnormalGeometryUpdateReq`
- `AbnormalGeometryUpdateVO`
- `Attachment`
- `BaseRspAbnormalGeometryUpdateVO`
- `BaseRspBizSceneStatVO`
- `BaseRspBizUploadDatasetVO`
- `BaseRspListUavDroneSummaryVO`
- `BaseRspListUavPlanDeviceVO`
- `BaseRspMonitorFetchResultVO`
- `BaseRspPageVOBizUploadDatasetVO`
- `BaseRspPageVOTopicObjectVO`
- `BaseRspPageVOUavFlightPlanResultVO`
- `BaseRspPageVOWfAssigneeOptionVO`
- `BaseRspTopicObjectVO`
- `BaseRspUavMediaRecoverVO`
- `BaseRspUavMediaTranscodeStatusVO`
- `BizUploadConvertReq`
- `BizUploadDatasetVO`
- `BizUploadDeleteReq`
- `BizUploadPageReq`
- `BizUploadShpUploadReq`
- `BizWarnRectifySourceVO`
- `DeviceVO`
- `MonitorFetchResultVO`
- `MonitorNodeUpdateReq`
- `MonitorNodeVO`
- `MonitorPageReq`
- `MonitorTaskCreateReq`
- `MonitorTaskOpReq`
- `Node`
- `NodePhoto`
- `NodeResult`
- `PageVOBizUploadDatasetVO`
- `PageVOTopicObjectVO`
- `PageVOUavFlightPlanResultVO`
- `PageVOWfAssigneeOptionVO`
- `TopicAuditReq`
- `TopicDrawReq`
- `TopicImportReq`
- `TopicObjectIdReq`
- `TopicObjectIdsReq`
- `TopicObjectUpdateReq`
- `TopicObjectVO`
- `TopicPageReq`
- `UavDeviceChildVO`
- `UavDroneSummaryReq`
- `UavDroneSummaryVO`
- `UavFlightPlanResultPageReq`
- `UavFlightPlanResultVO`
- `UavMediaRecoverVO`
- `UavMediaTranscodeStatusVO`
- `UavPlanDeviceVO`
- `UavPlanDevicesReq`
- `WfAssigneeOptionReq`
- `WfAssigneeOptionVO`
- `WfNodeFileViewReq`

## 快照文件

- `docs/backend-task-snapshot/openapi-current.json`：本次更新，与线上 `/v3/api-docs` 一致
- `docs/openapi-raw.json`：本次同步更新（供 `docs/parse-openapi.mjs` 解析）
- `docs/openapi-summary.json`：由 `docs/parse-openapi.mjs` 从原始快照重新生成
