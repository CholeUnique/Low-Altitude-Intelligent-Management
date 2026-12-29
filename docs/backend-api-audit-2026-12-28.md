# 2026-12-28 后端接口变更核对

本次从 [Swagger UI](http://223.2.41.169:8080/swagger-ui/index.html#/) 的初始化脚本找到 [Swagger 配置](http://223.2.41.169:8080/v3/api-docs/swagger-config)，依配置下载 [OpenAPI JSON](http://223.2.41.169:8080/v3/api-docs)。该环境与本机开发代理一致。基线为提交 `9d1bc48` 中的 [12 月 17 日快照](backend-api-audit-2026-12-17.md)。两份文档均为 OpenAPI 3.1.0，API 版本均为 v1.0.0。下文仅对照文档和前端源码，未调用业务接口。

## 后续复核 · 地图服务覆盖边界

以提交 `71d80ae` 的快照为基线，再次读取同一开发环境的 OpenAPI，现有 276 个接口和 504 个模型。新增 `POST /api/v1/map/service/boundary/backfill`，地图服务新增、修改接口已接受 `boundary`。列表和详情均引用 `MapServiceVO`，其中 `boundaryGeojson` 为可空的 WGS84 GeoJSON 字符串。下方记录保留首次比对结论，覆盖边界的最新接入方式见[区域演变](area-evolution-api.md)。本次未登录的列表和详情请求均返回 401，未对业务库执行回填。

## 变更概览

| 项目 | 12 月 17 日 | 12 月 28 日 | 新增 | 删除 | 原有定义变化 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 接口（方法与路径） | 256 | 275 | 19 | 0 | 40 |
| 数据模型 | 461 | 501 | 40 | 0 | 15 |
| 分组 | 36 | 38 | 2 | 0 | 0 |

- 当前有 270 个 POST、5 个 GET。新增分组为「影像管理」「无人机-素材地图聚合」。
- 40 个原有操作中，34 个仅操作标识 `operationId` 改名，另 6 个有说明或请求体变化。按路径调用的前端不受标识改名影响。原有操作的鉴权声明、路径参数、响应直接定义均未改变。
- 15 个原有模型合计增加 19 个字段，没有移除字段或改变既有字段类型、必填清单、枚举约束。其余修改在字段说明中，包含排序与筛选语义。
- 递归跟踪模型引用后，34 个原有接口引用了有改动的模型，其中 16 个也在上述 40 个中。两者去重后共 58 个，见文末明细。
- 以下路径均省略 `/api/v1`，除注明 GET 外均为 POST。

> 核对后的接入进展：下文的前端差异保留核对时的状态。现已接入[影像管理](../src/api/imagery.ts)的 12 个业务 POST、[同源本地瓦片](../src/utils/map-service-layer.ts)及[区域演变边界匹配](area-evolution-api.md)。未开放运维回填操作。浏览器验证使用模拟响应，实际发布、切片及数据权限仍需服务端联调。

## 新增的 14 个影像管理接口

| 路径 | 请求 | 作用及注意事项 |
| --- | --- | --- |
| `/imagery/page` | ImageryPageReq | 可按名称、展示状态、来源和日期筛选。按影像日期、ID 倒序，每页 1～200 条。普通用户仅看展示中的影像。 |
| `/imagery/detail` | ImageryIdReq | 按影像 ID 查询，返回边界、外包框、服务地址和关联地图服务 ID。 |
| `/imagery/add` | ImageryAddReq | 手工登记已有影像。必填 name、serviceUrl、boundary，自动注册地图服务。 |
| `/imagery/update` | ImageryUpdateReq | 按 id 部分更新，remark 空串清空。同步关联地图服务，必要时补建。 |
| `/imagery/status` | ImageryStatusReq | id、status 必填，0 隐藏、1 展示。同步地图服务 status，与 masterStatus 分开。 |
| `/imagery/delete` | ImageryIdReq | 逻辑删除影像及关联地图服务，默认保留磁盘文件。 |
| `/imagery/source/page` | ImagerySourcePageReq | 查询下载完成的 DOM 压缩包。onlyAvailable 仅在当页过滤，total 仍是数据库分页总数。需检查 localExists。 |
| `/imagery/boundary/extract` | ImageryBoundaryExtractReq | 用 1～10 个 assetFileIds 预览合并边界。自动提取目前仅支持 EPSG:4549，可手填边界。 |
| `/imagery/merge/accept` | ImageryMergeAcceptReq | 必填 assetFileIds、name。单幅发布或多幅合并，返回 jobId 和 cached。 |
| `/imagery/merge/status` | ImageryJobIdReq | 按 jobId 轮询 RUNNING、SUCCEEDED、FAILED，含 progress、stage、error。 |
| `/imagery/merge/detail` | ImageryJobIdReq | 成功后取 imagery 和 mapServiceId。未成功时返回 10903。 |
| GET `/imagery/tile/{imageryId}/{z}/{x}/{y}.png` | 4 个路径参数 | 本地 XYZ 二进制 PNG，要求鉴权。影像不存在、不可见或缺失瓦片均可能返回 404。 |
| `/imagery/spot/query` | ImagerySpotQueryReq | 按 boundary、bbox、imageryId 的优先顺序查相交图斑。支持 ABNORMAL、UPLOAD_FEATURE、TOPIC_OBJECT。结果按时间升序，检查 meta.truncated 和截断前的 meta.total。 |
| `/imagery/bbox/backfill` | ImageryBboxBackfillReq | 运维写操作。table 可选 GEOMETRY、UPLOAD_FEATURE、TOPIC_OBJECT，单次最多 500 条。 |

维护操作按影像管理分组说明限超级管理员。影像来源为 SINGLE、MERGE 或 MANUAL。请求中的 boundary 可传 WGS84 Polygon / MultiPolygon 几何对象或 JSON 字符串，返回的 boundaryGeojson 是字符串。imageryTime 精确到日期。发布时缺省时间可能取首个来源资产创建日期或当天，按真实拍摄时间回放时应核实日期来源。

## 其余 5 个新增接口

| 路径 | 请求 | 业务约定 |
| --- | --- | --- |
| `/uav/media/map/clusters` | UavMediaClusterReq | 全量统计与视野统计分开。zoom 缺省 14，范围 0～30，返回 visibleCount、cellMeters、clusters 等。每个点带代表素材、缩略图、数量与实际包络。 |
| `/biz/recognition/spot/reclamation/monitor/create` | BizSpotMonitorTaskCreateReq | 复垦和供后共用，必填 abnormalId、nodes，返回 spotId、spotNo、taskId。复用审核通过且未派生任务的图斑，自动生成范围并回填任务，不启动普通核查流程。 |
| `/biz/abnormal/admin/update` | BizAbnormalAdminUpdateReq | id 必填，title 最多 200 字、description 最多 1000 字，缺省不改、空串清空。限定未删除、未派生有效核查任务且状态为 -1、0、1 的图斑。 |
| `/biz/abnormal/admin/batch-purge` | BizAbnormalIdsReq | 回收站异常图斑批量彻底删除，仍被未删除专题对象引用时拒绝。 |
| `/biz/task/admin/batch-purge` | BizTaskIdsReq | 回收站任务批量彻底删除，级联清理成果、流程、附件等，关联图斑解绑。 |

两个批量彻底删除接口均要求 ids，单次 1～200 条，失败整批回滚，成功返回数量。文档未提供专题对象批量彻底删除。监测创建要求 4 个节点、名称不重复、相邻间隔严格大于 7 天，可传最长 64 字符的 idempotencyKey，24 小时内同键复用结果。文档声明系统管理员及当前视角所属一级部门管理员可创建，后者还需 SMART_RECOG 或 SPECIAL_ANALYSIS 权限。创建权限与工作台访问权限需分别判断。

## 原有接口与前端影响

### 影像与区域演变

- `MapServiceVO.boundaryGeojson` 新增可空的 WGS84 GeoJSON 字符串。本地发布的影像会回填，其他服务允许为空。列表、详情、区划树等共 23 个原有接口直接或间接引用此模型。普通地图服务新增、编辑请求没有新增该参数。
- [地图服务类型](../src/api/map-service.ts) 暂未声明该字段，[区域演变](../src/workspace-components/shared/AreaEvolution.vue) 仍使用服务元数据中的矩形覆盖范围。后续可优先用真实边界，按区划与所属期分组求并集，再校验是否覆盖整个任务。缺失边界需区分未知或近似结果。
- 新增的相交查询返回图斑，接触边缘也可命中。影像分页没有任务范围过滤条件。文档中仍未找到按任务 ID 查询完整覆盖期次的接口，详见[区域演变接口建议](area-evolution-api.md)。
- 在前端源码中未发现直接调用上述 14 个影像专用接口。[图层加载](../src/utils/map-service-layer.ts) 使用 Leaflet 模板瓦片，不能假设自动继承业务请求的 Authorization。接入本地瓦片时需单独验证受信任的同源瓦片请求鉴权，并区分 imageryId 与 mapServiceId。

### 采集数据

- `/uav/statistics/media-summary` 的请求由 UavStatisticsReq 改为 UavMediaSummaryReq。保留 deptId、startTime、endTime，新增关键字、设备、任务、区划、素材类型、定位、四个范围条件和 previewableOnly。响应 UavMediaSummaryVO 新增 locatedCount、unlocatedCount、taskCount、deviceCount。设备按机巢 SN 去重，无机巢按飞行器 SN 去重。
- `/uav/media/page` 的 UavMediaSearchReq 增加 clusterId、hasLocation、previewableOnly、minLongitude、maxLongitude、minLatitude、maxLatitude。范围四参同传。clusterId 按「网格米_网格X_网格Y」原值回传。PHOTO 排除辅助文件，未传类型仍查全部。previewableOnly 只表示已下载且未清理。
- [采集地图与素材分页](../src/api/collection-media.ts) 和 [统计](../src/api/patrol.ts) 已有对应调用。聚合 totalCount、locatedCount、unlocatedCount 不受视野限制，visibleCount 仅统计视野内的有定位素材。

### 专题与任务

- `/biz/topic/object/import-from-dataset` 的 TopicImportReq 增加可选 beforeImageId、afterImageId。同批共用。分页与详情的 TopicObjectVO 增加这两个 ID 及 beforeImage、afterImage。[专题导入](../src/api/land-shp-upload.ts) 已传入影像 ID，[图斑恢复](../src/api/land-recognition.ts) 已按 ID 读取。
- TopicPageReq 明确 deletedFilter 省略或 0 为正常、1 为回收站、-1 为全部。[后台资源](../src/api/admin-resources.ts) 已区分林业范围与异常图斑，已接入图斑编辑和任务、异常图斑批量彻底删除。
- BizUploadConvertReq、BizTaskCreateReq、BizSpotConfirmReq、BizSpotReclamationCreateReq、BizSpotAddReq 的 mapServiceIds 按提交顺序保存，重复项取首次。BizTaskVO、BizSpotVO 的 mapServices 按提交顺序返回，历史记录按关联 ID 兜底。前后期顺序不能从排序去重后的 service_combo 推断。
- Node.name 说明补充四个默认节点名。已有图斑创建监测任务在 [recognition-spot.ts](../src/api/recognition-spot.ts) 已有对应调用。BizSpotReclamationCreateVO.taskId 注释写的是详情请求体传参，实际接口定义为 `POST /biz/monitor/task/detail/{taskId}`，[monitor.ts](../src/api/monitor.ts) 按路径传参，建议后端同步注释。
- `/dept/options` 响应 DeptOptionVO 增加 parentId，[部门选项](../src/api/auth.ts) 已支持平铺层级。

## 原有接口完整变更清单

下表均为 POST。标识列中的箭头表示 operationId 变更，引用列包含嵌套模型及仅修改字段说明的模型。

<details>
<summary>展开查看 58 个接口</summary>

| 路径 | 操作自身的变化 | 发生变化的引用模型 |
| --- | --- | --- |
| `/biz/abnormal/admin/delete` | delete_12 → delete_13 | — |
| `/biz/abnormal/admin/detail` | detail_19 → detail_20 | — |
| `/biz/abnormal/admin/page` | page_18 → page_19 | — |
| `/biz/facility/add` | add_6 → add_7 | — |
| `/biz/facility/delete` | delete_11 → delete_12 | — |
| `/biz/facility/detail` | detail_18 → detail_19 | — |
| `/biz/facility/page` | page_17 → page_18 | — |
| `/biz/facility/update` | update_7 → update_8 | — |
| `/biz/monitor/task/create` | — | Node、BizTaskVO、MapServiceVO |
| `/biz/monitor/task/delete` | delete_10 → delete_11 | — |
| `/biz/monitor/task/detail/{taskId}` | detail_17 → detail_18 | BizTaskVO、MapServiceVO |
| `/biz/monitor/task/page` | page_16 → page_17 | BizTaskVO、MapServiceVO |
| `/biz/monitor/task/update-nodes` | — | Node |
| `/biz/recognition/spot/add` | add_5 → add_6 | BizSpotAddReq |
| `/biz/recognition/spot/api-import` | — | BizSpotAddReq |
| `/biz/recognition/spot/detail` | detail_16 → detail_17 | BizSpotVO、MapServiceVO |
| `/biz/recognition/spot/page` | page_15 → page_16 | BizSpotVO、MapServiceVO |
| `/biz/recognition/spot/reclamation/create` | — | BizSpotReclamationCreateReq、Node |
| `/biz/recognition/spot/upload/confirm` | — | BizSpotConfirmReq |
| `/biz/result/detail` | detail_15 → detail_16 | — |
| `/biz/result/page` | page_14 → page_15 | — |
| `/biz/scene/add` | add_4 → add_5 | — |
| `/biz/scene/delete` | delete_9 → delete_10 | — |
| `/biz/scene/detail` | detail_14 → detail_15 | — |
| `/biz/scene/update` | update_6 → update_7 | — |
| `/biz/task/abnormal/create` | — | BizTaskVO、MapServiceVO |
| `/biz/task/admin/delete` | delete_8 → delete_9 | — |
| `/biz/task/admin/detail` | detail_13 → detail_14 | BizTaskVO、MapServiceVO |
| `/biz/task/admin/page` | page_13 → page_14 | BizTaskVO、MapServiceVO |
| `/biz/task/create` | — | BizTaskCreateReq、BizTaskVO、MapServiceVO |
| `/biz/task/delete` | delete_7 → delete_8 | — |
| `/biz/task/detail` | detail_12 → detail_13 | BizTaskVO、MapServiceVO |
| `/biz/task/my-todo/page` | — | BizTaskVO、MapServiceVO |
| `/biz/task/page` | page_12 → page_13 | BizTaskVO、MapServiceVO |
| `/biz/task/update` | update_5 → update_6 | — |
| `/biz/topic/object/audit` | — | TopicObjectVO、MapServiceVO |
| `/biz/topic/object/delete` | delete_6 → delete_7 | — |
| `/biz/topic/object/detail` | detail_11 → detail_12、说明 | TopicObjectVO、MapServiceVO |
| `/biz/topic/object/draw` | — | TopicObjectVO、MapServiceVO |
| `/biz/topic/object/import-from-dataset` | 说明 | TopicImportReq |
| `/biz/topic/object/page` | page_11 → page_12、说明 | TopicPageReq、TopicObjectVO、MapServiceVO |
| `/biz/topic/object/stats` | — | TopicPageReq、TopicObjectVO、MapServiceVO |
| `/biz/topic/object/update` | update_4 → update_5 | TopicObjectVO、MapServiceVO |
| `/biz/topic/stats` | — | TopicPageReq |
| `/biz/topic/task/page` | — | BizTaskVO、MapServiceVO |
| `/biz/upload/convert` | — | BizUploadConvertReq |
| `/biz/upload/delete` | delete_5 → delete_6 | — |
| `/biz/upload/page` | page_10 → page_11 | — |
| `/dept/delete` | delete_4 → delete_5 | — |
| `/dept/detail` | detail_10 → detail_11 | — |
| `/dept/options` | 说明 | DeptOptionVO |
| `/dept/update` | update_3 → update_4 | — |
| `/map/service/add` | — | MapServiceVO |
| `/map/service/detail` | — | MapServiceVO |
| `/map/service/list` | — | MapServiceVO |
| `/map/service/region/tree` | — | MapServiceVO |
| `/uav/media/page` | 说明 | UavMediaSearchReq |
| `/uav/statistics/media-summary` | 说明、请求体 | UavMediaSummaryVO |

</details>

## 快照复核

[原始文档](openapi-raw.json) 保留接口原文。在仓库根目录运行 `node docs/parse-openapi.mjs` 可重建[摘要](openapi-summary.json)。本次修正摘要脚本对 5 个 multipart 请求模型与 8 个二进制响应的识别，摘要中的 binary 表示二进制流。这些展示修正单独统计，未计入服务端变更数量。
