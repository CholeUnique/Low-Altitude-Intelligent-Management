# 后端接口快照更新（2026-12-17）

本次从 [Swagger UI](http://223.2.41.169:8080/swagger-ui/index.html#/) 的 [配置](http://223.2.41.169:8080/v3/api-docs/swagger-config) 确认文档地址，读取 [OpenAPI JSON](http://223.2.41.169:8080/v3/api-docs)。文档为 OpenAPI 3.1.0，标题为 TzScene 用户认证与管理 API，版本仍为 v1.0.0。本次只核对接口声明与前端调用代码，未发起业务请求。

## 与 12 月 8 日快照的差异

| 比较项 | [12 月 8 日](../tmp/openapi-20261208.json) | 12 月 17 日 | 新增 | 删除 | 原有定义变更 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 接口（HTTP 方法和路径） | 250 | 256 | 6 | 0 | 8 |
| 数据模型（components.schemas） | 453 | 461 | 8 | 0 | 8 |

当前共 36 个分组，252 个 POST、4 个 GET。接口变更数按操作自身的定义计算，含说明与鉴权变化。另有 14 个原有接口通过引用 `MapServiceVO` 受影响，涉及监测任务、识别图斑、业务任务和地图服务详情。原有模型的必填字段清单均未改变。

## 新增接口

下表均为 POST，路径省略公共前缀 `/api/v1`。

| 路径 | 请求模型 | 约定 |
| --- | --- | --- |
| `/biz/task/admin/batch-delete` | `BizTaskIdsReq` | 按 `ids` 批量删除任务，有成果的任务会阻止整批删除。 |
| `/biz/abnormal/admin/batch-delete` | `BizAbnormalIdsReq` | 按 `ids` 批量删除图斑，存在未删除的派生任务时返回 `10220`。 |
| `/biz/task/admin/purge` | `BizTaskIdReq` | 按单个 `id` 彻底删除回收站任务、关联记录及成果和节点附件文件。 |
| `/biz/abnormal/admin/purge` | `BizAbnormalIdReq` | 按单个 `id` 彻底删除回收站图斑、边界几何及参考影像关联。 |
| `/map/service/master/status` | `MapServiceStatusReq` | 系统管理员传 `id`、`status` 控制总启停。总停用后仅管理员后台列表可见。 |
| `/uav/media/page` | `UavMediaSearchReq` | 跨任务检索素材，按拍摄时间倒序分页，`pageSize` 取 1 至 200。 |

批量删除要求 `ids` 至少含一个 ID，任一条失败则整批回滚。两种 `purge` 操作都不可恢复，目标未进入回收站时返回 `10230`。以上四个接口的 `deptId` 表示部门视角。

素材检索支持拍摄时间、区划、任务、设备、类型和关键词筛选。`droneSn` 对应飞行器，`gatewaySn` 对应机巢。返回的 `data.records` 中，`transcodeFileUrl` 仅在 H.264 转码完成且文件未清理时提供。

## 现有接口的关键变化

### 专题监管范围

`POST /api/v1/biz/topic/object/geojson` 的请求模型从 `TopicPageReq` 改为 `TopicGeojsonReq`。旧参数 `pageNum`、`pageSize` 会被忽略，新模型也未声明 `deletedFilter`。返回的 `data` 为 GeoJSON FeatureCollection。文档在响应说明中描述了该结构，未给出具体的 200 响应模型。

- `bbox` 按 WGS84 经纬度传入 `[minLng, minLat, maxLng, maxLat]`。服务端按对象中心点筛选，跨越视窗边界的多边形可能因中心点在窗外而被排除。
- `simplify` 默认开启，概览边界按 0.0002° 容差抽稀。获取单个对象的完整边界应按 `id` 调用 `POST /api/v1/biz/topic/object/detail`。
- 相同视窗和筛选条件下，可将上次的 `meta.dataVersion` 作为 `knownVersion` 回传。收到 `notModified=true` 和空 `features` 时应保留原有图层。视窗或筛选条件变化后需重新请求对应数据。
- 超过服务端要素上限时会返回 `meta.truncated=true`。文档未声明客户端可传 `maxFeatures`，也未给出上限数值。

**前端影响**　[林业范围查询](../src/api/forestry-scopes.ts) 将一次概览请求的几何与分页属性按 ID 合并。[GeoJSON 解析函数](../src/utils/land-supervision-adapter.ts) 仅读取 `features`。若概览被截断，列表可能有记录而地图缺少边界。后续可按视窗加载并检查截断标记，选中对象后再取完整几何。

### 其余 7 个变更接口

下表均为 POST，路径省略公共前缀 `/api/v1`。

| 路径 | 最新约定 |
| --- | --- |
| `/dept/options` | 允许未登录访问，仅返回启用部门的 `id`、`name`、`code`，按 `sort` 升序排列。 |
| `/biz/recognition/spot/reclamation/create` | 同时支持复垦 `LAND_RECLAMATION_SUPERVISE` 和供后 `LAND_SUPPLY_POST_SUPERVISE`，按场景隔离。仍要求 4 个监测节点，按时间升序、相邻间隔大于 7 天，名称不得重复。 |
| `/map/service/status` | 仅控制首页展示，隐藏后仍可供业务调用。服务总启停使用新增的 `/map/service/master/status`。 |
| `/map/service/add` | 可传所属期 `mapPeriod`，非空值须来自启用的 `MAP_SERVICE_PERIOD` 元数据条目。 |
| `/map/service/update` | 省略 `mapPeriod` 保留原值，传空字符串清除所属期。 |
| `/map/service/list` | 支持按 `mapPeriod`、首页展示 `status` 和总状态 `masterStatus` 筛选。总状态筛选仅对管理员生效。 |
| `/map/service/region/tree` | 排除总停用服务，默认只统计首页展示项。区划节点新增 `periods`，按所属期对直属服务分组，祖先节点仅聚合计数。 |

## 快照与校验

[当前快照](backend-task-snapshot/openapi-current.json) 与 [原始 JSON](openapi-raw.json) 均保留服务端返回的原始字节。SHA-256 为 `7307df393f680960d147e10773d9c658083b0f309eb2f805bcdd8ad0edd6c6a1`。在项目根目录运行 `node docs/parse-openapi.mjs` 生成 [接口摘要](openapi-summary.json)。本次快照中的 1,237 处内部引用均可解析。
