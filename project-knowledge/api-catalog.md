# 接口目录与请求机制

本页记录前端事实。请求点详细表唯一来源是 [api-reference.md](api-reference.md)，由 [脚本](scripts/refresh-index.mjs) 提取函数、HTTP 方法、地址表达式、入参/返回类型线索和直接导入方。表中有函数定义或导入，不等于后端契约已确认或运行成功。全部34个 API 文件在 [源文件覆盖](source-inventory.md#api-文件覆盖) 列出；模块文档补充核心链路。

## 全局 HTTP

证据：[src/api/client.ts](../src/api/client.ts) 的 `apiClient`、`ApiBusinessError`、`parseJsonWithSafeIntegers`、`isMockMode`。

- Axios baseURL：`VITE_API_BASE_URL || '/api'`。大多数函数写 `/v1/...`，默认合成为同源 `/api/v1/...`。显式绝对地址、fetch、iframe 和媒体资源另行处理。
- 请求拦截器每次读取 `localStorage.access_token`，有值则添加 `Authorization: Bearer ...`。部门通常是业务函数显式入参 `deptId`，并非请求拦截器统一注入。
- JSON 解析在字符串外保护16位以上整数为字符串；不能把 ID 转成 Number。非 JSON 成功响应抛明确错误，HTTP 错误页保留 HTTP 状态处理。
- 有 `code` 的业务响应：`String(code)==='0'` 返回 `data`，否则抛 `ApiBusinessError(code,msg)`；无 code 的对象或 Blob 原样返回。Axios 静态泛型仍可能描述 AxiosResponse，实际运行已解包，许多调用用 `<never,T>` 对齐。
- HTTP401：仅在非 Mock 且失败请求的 token 与当前 token 相同时清除凭据，跳转 `/login?redirect=...`，避免旧请求破坏新会话。其他 HTTP 错误 Promise reject，页面或专用封装处理。
- 默认超时15000ms；空间分析、附件、上传等有独立覆盖。没有全局自动重试、refresh token 或取消策略的实现证据；部分请求支持 `AbortSignal`，重试/轮询需看对应工具。
- `isMockMode`：构建变量 true/false 优先，未配置才看 auth_mode。本地 Mock 登录已被路由/store 清除，不能把该工具的存在等同可使用 Mock 身份登录。

开发与 preview 的 `/api` 代理由 [vite.config.ts](../vite.config.ts) 的 `API_PROXY_TARGET` 决定，代理超时600000ms。生产样例 [deploy/nginx.conf](../deploy/nginx.conf) 保留 `/api/v1` 路径、不缓冲上传和响应。baseURL 指向别处时可能绕过代理；部署值和现网后端尚未核对。环境变量名称见 [开发指南](development-guide.md)。

## 按资源找服务

下表中的路径是资源族，不代替请求点表；多数为 POST 查询。类型通常就在对应 API 文件，通用类型在 `src/types/index.ts`。所有“错误”默认继承全局处理，额外行为列在最后一栏。

| API 文件（`src/api/`） | 资源族与核心函数 | 调用模块/响应使用 | 额外机制或注意 |
| --- | --- | --- | --- |
| `auth.ts` | `/v1/user`、`/v1/dept/options`；`loginWithPassword`、`switchDepartment` | 登录、组织切换；`LoginResult` 写 user store | 登录先取公钥；部门换签是独立请求 |
| `account-management.ts` | 用户/部门 CRUD；`getUserPage`、`getDepartmentList` | 后台及任务筛选；映射层级/字符串 ID | `withoutEmptyFilter`；管理员身份来源不能凭本地角色猜测 |
| `permission-management.ts` | 菜单及用户部门授权 | user store、权限面板 | 查询本人菜单与管理他人权限用途不同 |
| `scene.ts` | `/v1/biz/scene`；场景、负责人、异常类型 | 专题启用、创建/派发、后台 | 保留 sceneCode 与配置别名差异 |
| `metadata.ts`、`operation-log.ts` | 元数据与系统操作日志 | 管理面板、区域选项 | 日志 detailJson 可能嵌套转义 JSON，不可破坏长整数解析 |
| `admin-resources.ts` | `/v1/biz/${kind}/admin/*`；kind=task/abnormal；scope 特殊走 topic/object | `AdminResourceManagementPanel` | 普通删除、恢复、purge 的含义不同；scope 校验部门/专题/对象类型；force-status 定义存在，当前 UI 禁用 |
| `business-statistics.ts` | `/v1/biz/statistics/*`；`getBusinessDashboardStatisticsResults` | 总览5类统计独立呈现 | 必须有 deptId；Promise.allSettled 隔离失败，不回退 Mock |
| `patrol.ts` | `/v1/uav/*`；`getRoutes`、`getFlightPlans`、`getLiveStreams`、`getUavComponentUrl` | 作业、直播、首页、开放组件 | 设备/分享码有会话缓存；`adapters/dasFly` 转换；未返回有效 URL 抛错 |
| `request-ticket.ts` | 工单分页、类型、新增/修改/删除 | `RequestTicketPanel` | 保留 `isMockMode` 分支；具体端点见索引 |
| `flight-review.ts` | 飞行成果分页、媒体、SRT、区域重算 | `FlightTaskReviewPanel`、媒体/工作台 | Blob、跨域下载、signal、媒体类型校验；区域重算是写操作 |
| `collection-media.ts` | `/v1/uav/media/map/clusters`、`/media/page` | `DataResultsView` 与采集地图 | 视窗/zoom/筛选、signal；DTO 经 `toMediaList` |
| `playback-address.ts`、`geocoding.ts` | 后端播放地址查询/天地图 fetch | 视频地理位置与地址 | 天地图不携业务凭据、8s取消/超时、校验响应状态 |
| `governance-task.ts` | `/v1/biz/task/*`、任务图斑；`getGovernanceTaskPage/Detail/Geometry`、创建/绑定/执行等 | 任务、研判、总览、工作台；DTO规范化、`toPatrolTask` | `organizationId` 是前端参数，不发送；几何/ID/任务状态各自转换 |
| `governance-result.ts` | `/v1/biz/result/*` | 成果和影像展示 | 详情、图片列表先转换领域展示模型 |
| `task-workflow.ts` | `/v1/workflow/*`；`getTaskWorkflow`、`submitWorkflowNode`、附件/启动 | 多工作台、任务详情/待办 | 10501=未启动返回 undefined；10508=已存在的启动兼容；附件 POST Blob 自检 |
| `my-workflow-tasks.ts` | 聚合治理分页、todo 和流程详情 | `TaskTodoView`、header 通知 | 无独立传输端点；本人办理投影、告警与部分失败 |
| `workbench-users.ts` | `/v1/workflow/assignee/options` | 统一办理候选选择 | 只当前进入部门、排除ADMIN，分页去重，不补入未授权历史人 |
| `grid-dispatch-users.ts`、`non-grain-assignment.ts` | 用户/场景负责人聚合 | 网格/非粮化派发辅助 | 辅助封装并非新协议；当前工作台选人遵循 workbench-users 规则，修改前核查真实调用 |
| `recognition-spot.ts` | `/v1/biz/recognition/spot/*` 及 `/v1/biz/task/geometry/abnormal-update` | 通用研判、上传、创建任务 | 图斑模型/类型/审核与创建结果；前端 handleStatus 使用不构成长期后端枚举 |
| `forestry-scopes.ts` | `/v1/biz/topic/object/*`，林业 SCOPE | `ForestryScopeView`、地图、后台范围 | 范围/几何分页、缓存失效、部门/专题校验 |
| `land-recognition.ts` | topic/object 与任务关联 | `LandRecognitionView` | `createLandRecognitionTask` 核验几何/场景/已有任务；重复关联终止；不能据缓存跳过后端核验 |
| `land-shp-upload.ts` | `/v1/biz/upload/*` 及对象导入 | `LandShpUploadDialog`、林业/用地 | 文件组、多步上传/转换/导入，失败不可误报全部成功 |
| `land-supervision.ts` | 聚合 topic/object、biz/task、workflow | land-supervision store、专属工作台 | 环境开关、领域 stage 转换、创建会话去重；不少导出调用其他 API 无直接请求点 |
| `monitor.ts` | `/v1/biz/monitor/task/*` 和 topic/object | 复垦/供后监测 | ID 在路径中 encodeURIComponent；`monitorRange` 校验对象ID/topicCode/PLOT；不走审批流 |
| `facility.ts` | `/v1/biz/facility/*` | 设施总览/台账、扫码上报、二维码 | `FacilityReportInput` FormData；PNG/图片 Blob 错误自检；上报结果保留真实 taskId |
| `map-service.ts` | `/v1/map/service/*`；`listEnabledMapServices/listAnalysisMapServices` | 地图、后台服务配置、任务影像 | 展示/分析可用过滤不同；主开关与部门授权分开 |
| `spatial-analysis.ts` | `/v1/spatial/*`；`spatialPost`、overlay、spot/compare | `TopicOverlayAnalysis`、空间工具 | 专用 `SpatialRequestError`、进度轮询、信号取消、超时；不是全局重试 |
| `region-clip.ts` | `/v1/spatial/region-clip` + status/geojson | 专题行政区裁切 | `RegionClipRequest`、异步结果、分页1000、signal、cancel 字段 |
| `uav-media-match.ts` | 工作流无人机素材匹配/提取 | `UavReviewPhotoPicker` 等 | 照片提取关联节点、后续需重读凭证；详见 [专项](../docs/uav-review-media-match-20261113.md) |
| `pagination.ts` | `collectPages` 通用分页 | 候选、目录及业务聚合 | 无直接传输调用；分页一致性检查以实现为准 |

## HTTP 之外和动态地址

| 形式 | 地址来源、参数与边界 | 证据 |
| --- | --- | --- |
| 开放组件 iframe | `getUavComponentUrl(type,target)` 从后端取完整 URL；编辑要求 waylineId，座舱/回放要求 flightTaskId | `patrol.ts`、`RouteFlightPlanPanel.vue/loadDasFlyComponentUrl` |
| 直播媒体/iframe | 优先返回 playUrl；无播放地址则 embedUrl 或分享码。`VITE_DAS_FLY_LIVE_EMBED_URL` 中 `{code}` 替换，否则添加 share_code | `patrol/shareEmbedUrl/toDeviceLiveStream` |
| GIS SDK/图层请求 | Leaflet layer、服务配置 URL、图层 ID/查询/瓦片参数；台州转发等特殊路径由工具拼接 | `utils/map-service-layer.ts`、`utils/jiulong-arcgis-layers.ts`、[地图接入](../docs/map-service-integration.md) |
| 天地图 | token、坐标拼 URL；fetch `credentials:omit`，底图瓦片也独立请求 | `geocoding/getTiandituAddress`、各地图组件 |
| 媒体下载和 SRT | 后端本机资源路径、原始文件地址、encodeURIComponent(mediaId)；受跨域/签名有效期影响 | `flight-review.ts`、`utils/video-transcode.ts`、播放器 |
| WebSocket/SSE | 本次 src 扫描未发现 `new WebSocket` / `new EventSource`；嵌入供应商内部实现未知 | 不据规划文档补造端点 |

## 契约核验与证据状态

本次只读工作区，未连接目标环境 Swagger、未调用受保护接口。`docs/openapi-raw.json`、`openapi-summary.json` 和带日期审计是历史资料，不能认证当前字段/枚举。涉及接口变更时按 [交接流程](../docs/project-handover.md) 确认目标环境、最新文档、前端字段用途及脱敏响应；未能核对就明确列出差异。不要为了补目录执行创建、执行、同步、派发、删除或文件生成请求。

真实调用、Mock、演示、占位状态详见 [采集研判](modules/recognition-media.md)、[场景监管](modules/scene-supervision.md) 和 [已知问题](known-issues.md)。没有直接导入仅是静态未命中，不等同接口已废弃；必须继续搜索命名空间、别名、聚合导出和模板回调。
