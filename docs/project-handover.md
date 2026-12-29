# 海陵区自然资源综合监管平台 · 项目交接

接手时先看 [开发规范](../AGENTS.md) 和 `git status --short`。首次运行见 [本地开发](../PROJECT_INIT.md)，业务背景见 [项目总览](../README.md)。复现问题时保留当前部门、角色、完整路径及查询参数。

[目录结构](#目录结构) · [代码入口](#代码入口) · [专题与工作台](#专题与工作台) · [影像管理](#影像管理) · [接口核对](#接口变更如何核对) · [验证索引](#按需验证)

## 目录结构

本仓库是 Vue 3 + TypeScript 单页前端。下图列出开发中常用的目录和配置文件，`@` 指向 `src/`。

```text
.
├── index.html                    浏览器入口，挂载点 #app
├── package.json / package-lock.json  npm 命令、依赖及锁定版本
├── vite.config.ts                别名、组件自动导入、开发和预览代理
├── tsconfig*.json                根配置引用 app 与 node 两个子项目
├── .env*                         环境配置，本机覆盖用 .env.development.local
├── src/
│   ├── main.ts / App.vue         应用初始化、页面外壳、主题和直播保留
│   ├── router/                   路由、访问守卫、入口重定向
│   ├── layouts/                  业务外壳、任务中心、巡查等页面布局
│   ├── views/                    路由页面和专题子页
│   ├── components/               通用控件、总览、专题和后台面板
│   │   ├── collection/           采集成果地图、视频投影、回放定位
│   │   ├── imagery/              影像目录、发布、预览、边界补齐
│   │   ├── land-supervision/     土地专题地图、影像对比、SHP 上传
│   │   └── task-center/          任务记录、关联素材、流程进度
│   ├── workspace/config/         场景注册、别名、工作流及节点配置
│   ├── workspace-components/     工作台及飞行、研判共用的业务面板
│   │   └── shared/               工作台页头、步骤、工具球和区域演变
│   ├── stores/                   Pinia 用户、地理专题、土地监管与农田比对状态
│   ├── api/                      Axios 客户端和各业务接口
│   ├── adapters/                 第三方数据适配，如 dasFly.ts
│   ├── types/                    领域类型及外部模块声明
│   ├── composables/              分页、侧栏、全屏和工作台准入等组合函数
│   ├── utils/                    地图图层、几何计算、媒体及业务规则
│   ├── workers/                  专题 Shapefile 解析线程
│   ├── styles/                   全局入口、页面样式与 system/ 共享规则
│   ├── assets/                   随源码导入的图片、图标、地理数据和模型
│   └── mocks/                    本地目录数据、示例和部分模块的模拟数据
├── public/                       按原路径提供的静态资源及许可文件
├── scripts/                      模块回归测试、联调及辅助脚本
├── docs/                         专项规范、接口快照、审计和验证记录
└── deploy/nginx.conf             生产静态站点和同源代理配置示例
```

**运行入口**　[main.ts](../src/main.ts) 注册 Pinia、路由和全局提示，依次加载 `styles/index.scss` 和 `styles/system.scss`。[App.vue](../src/App.vue) 将公开页直接交给路由，其余页面包在 [BusinessLayout.vue](../src/layouts/BusinessLayout.vue) 中。公开页和工作台默认浅色，其他业务页默认深色。

**目录边界**　`node_modules/`、`.vite/`、`dist/` 分别是依赖、缓存和构建产物。仓库还保留了 `dist.zip`、`tmp/`、`output/` 及工具生成的历史文件，其中部分已受 Git 跟踪。定位线上逻辑从源代码入手，避免批量清理这些目录。

当前源码知识入口为 [project-knowledge/README.md](../project-knowledge/README.md)，固定阅读与项目Skills由根规则规定。模块调用链、接口索引和覆盖限制在知识库维护；本文继续负责简短交接与专项导航，避免复制详细说明。

## 代码入口

先看 [路由表](../src/router/index.ts)，再找视图中的条件渲染和实际挂载组件。下表的视图位于 `src/views/`，飞行、研判业务面板的子目录相对于 `src/workspace-components/`。

| 模块 | 路由 | 入口及定位方式 |
| --- | --- | --- |
| 登录、扫码上报 | `/login`、`/facility-report` | `LoginView.vue`、`FacilityReportView.vue` 为公开页。登录状态见 [user.ts](../src/stores/user.ts) |
| 单位总览 | `/dashboard`、`/dashboard/:sceneId` | `DashboardView.vue` 与 `src/components/DashboardMap.vue`，图层、统计和清屏联动 |
| 飞行作业 | `/uav-tasks/:tab` | `UavTasksView.vue` 将 `fleet`、`ticket`、`schedule` 分别分发至 `fleet-overview/`、`request-ticket/`、`flight-plan/`。`route` 与 `plan` 共用 `route-flight-plan/` |
| 监控回放、独立巡查 | `/uav-tasks/live`、`/patrol/live`、`/patrol/route-plan` | 多屏直播见 `realtime-cruise/GlobalLiveCruisePanel.vue`，跨页保留和释放见 `App.vue`。独立巡查页分别为 `PatrolLiveView.vue` 和 `PatrolRoutePlanView.vue` |
| 任务研判 | `/recognition/spots` | [RecognitionCenterView.vue](../src/views/RecognitionCenterView.vue) 按 `analysis` 分发至 `spot-identification/`。AI 线索发现（`flight`）用 `FlightTaskReviewPanel.vue`，场景异常识别（`scene`）用 `SpotIdentificationPanel.vue`，核查任务研判（`task-review`）用 `GeneralSpotReviewPanel.vue` |
| 算法、采集数据 | `/recognition/algorithms`、`/recognition/data` | `AlgorithmRepositoryView.vue`、`DataResultsView.vue` 也分别有 `/algorithms`、`/data-results` 独立入口。采集地图见 `src/components/collection/` |
| 专题分析 | `/recognition/topics` | `RecognitionCenterView.vue` 根据部门、场景启用状态与 `topic`、`view` 分发，详见下表 |
| 任务中心 | `/tasks/overview`、`/tasks/list`、`/tasks/todo`、`/tasks/:taskId` | `TaskOverviewView.vue`、`TaskListsView.vue`、`TaskTodoView.vue`、`TaskDetailView.vue` |
| 任务工作台 | `/workspace/:sceneId/:taskId?` | `WorkspaceView.vue` 与 `src/workspace-components/`，修改前必读 [工作台规范](workbench-layout.md) |
| 后台管理 | `/account-management/:section` | `AccountManagementView.vue`，任务和图斑共用 [资源管理面板](../src/components/AdminResourceManagementPanel.vue)，地图服务见 [地图服务管理](../src/components/MapServiceManagementPanel.vue)。异常类型子页为 `/account-management/scenes/:sceneId/abnormal-types` |

## 专题与工作台

例如，排查林业监管对象时从 `/recognition/topics?topic=FOREST_LAW_ENFORCE&view=objects` 进入。把 `view` 改为 `recognition` 才会进入同一专题的分析管理。若专题不可见，先核对 [部门与专题映射](../src/utils/topic-access.ts)、专题权限和当前部门启用的场景。

| 专题 | 总览与子页 | 分析管理或地图 |
| --- | --- | --- |
| 新增违法预警、存量违法整改 | `LandSupervisionTopicView.vue` | `view=recognition` → [LandRecognitionView.vue](../src/views/LandRecognitionView.vue) |
| 林业执法、复垦、供后 | `SceneTaskMapView.vue`。林业的 `view=objects` → `ForestryScopeView.vue` | `view=recognition` → [SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue)，通过 `scopedSceneCode` 限定场景 |
| 工程设施 | `EngineeringFacilitiesDashboard.vue`，`view=ledger` → `EngineeringFacilityLedger.vue` | `view=map` → `EngineeringFacilitiesOverview.vue` |
| 其他地理专题 | [专题目录与状态](../src/stores/geographic-topics.ts) | `GeographicTopicsView.vue` 与 `src/components/Topic*.vue` |

工作台先从 [registry.ts](../src/workspace/config/registry.ts) 解析场景码和别名，再看 [WorkspaceView.vue](../src/views/WorkspaceView.vue) 的实际组件分支。以下目录均位于 [workspace-components/](../src/workspace-components/)。

| 场景或功能 | 主要目录和入口 |
| --- | --- |
| 复垦、供后监测 | 共用 [land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue) |
| 新增违法预警、存量违法整改 | 共用 `land-supervision/LandSupervisionWorkspace.vue`，节点表单见同目录的 `LandWorkflowNodePanel.vue` |
| 林业、非粮化、工程设施 | `forestry/ForestryWorkflowPanel.vue`、`non-grain/NonGrainWorkspace.vue`、`farmland-facilities/FarmlandFacilitiesWorkspace.vue` |
| 通用节点、下发和复核 | `scene/BoundWorkflowNode.vue`、`task-dispatch/TaskDispatchPanel.vue`、`review-archive/ReviewArchivePanel.vue` |
| 页头与工具球 | `shared/WorkbenchHeader.vue`、`shared/WorkspaceToolBall.vue`，区域演变从 `shared/AreaEvolution.vue` 进入 |

**排查“按钮可见，进入后无权限”**　先核对 [权限映射](../src/utils/access-control.ts) 和路由守卫，再检查 [工作台准入](../src/composables/useTaskWorkbenchAccess.ts) 与宿主分支。复垦、供后依赖 [监测场景判断](../src/utils/monitor-scene.ts) 及真实任务归属，其他流程核对节点参与记录。返回入口与 `returnTo` 见 [workspace-navigation.ts](../src/utils/workspace-navigation.ts)。

## 影像管理

系统管理员从 `/account-management/imagery` 进入 [影像目录](../src/components/imagery/ImageryManagementPanel.vue)。[ImageryEditor.vue](../src/components/imagery/ImageryEditor.vue) 负责登记、从地图服务导入和发布本地 DOM。[ImageryPreview.vue](../src/components/imagery/ImageryPreview.vue) 绘制边界，[usePreviewLayers.ts](../src/components/imagery/usePreviewLayers.ts) 管理各来源图层。接口集中在 [imagery.ts](../src/api/imagery.ts)。

- **发布**　可选 1～10 份本地 DOM。发布前叠加所选来源的在线瓦片，后选在上，“定位全部”查看所有来源。确认发布前须有核验通过的边界。最终合并结果在发布成功后查看。手工登记和本地发布均由后端同步注册地图服务。
- **边界**　提取期间的黄虚线优先取来源 `boundingGeojson`，缺失时可用图层矩形范围。青色实线显示 `/imagery/boundary/extract` 返回的 `boundaryGeojson` 或手绘、粘贴的边界。自动提取按 TIF 分块外边界求并集，可能包含透明区域。上次核对时自动提取支持 EPSG:4549，自定义使用 WGS84 面边界，修改后需重新核验。
- **缓存**　当前影像管理页在内存中最多保留 10 组自动提取成功结果，同组文件 5 分钟内可复用。缓存键包含文件 ID、成果 ID、下载时间和大小。“重新提取”可强制刷新。
- **导入**　从地图服务预填服务信息，以服务时间作为影像日期的初始值，需核对拍摄或成图日期。`/imagery/add` 会新建地图服务，需显式确认副本，默认隐藏，原服务和授权不变。原服务 ID 无法随登记提交。
- **统计**　影像数量按部门查询，不随目录筛选变化。可发布数取 `/imagery/source/page` 各页 `localExists` 为真的文件 ID 去重，扣除本机已发布和发布中的文件。来源接口不接收部门参数。已有同名或同址服务仅用于提醒核对。
- **发布记录**　按浏览器、用户及部门保留最近 50 条，重进页面会恢复进度查询。停止跟踪不会取消服务端任务。跨设备去重、完整历史和原服务直接绑定需要后端支持。

[区域演变](area-evolution-api.md)只使用地图服务的有效 `boundaryGeojson` 进行覆盖判断。系统管理员可在地图服务管理中手工配置或勾选历史服务补齐边界，影像详情可核对关联服务的边界同步情况。本地 XYZ 地址使用影像 ID，只有同源 `/api/v1/imagery/tile/{imageryId}/{z}/{x}/{y}.png` 会由[地图图层加载器](../src/utils/map-service-layer.ts)附带登录凭证。部署时需保证该路径通过同源代理直达后端。

## 接口变更如何核对

**接口、部署地址和状态枚举都可能变化。** 以下链接记录最近一次在线核对的文档来源。联调先确认目标环境，避免把不同部署的接口混用。

1. 核对 [Vite 配置](../vite.config.ts) 和当前环境的 `API_PROXY_TARGET`，注意本地环境覆盖。开发代理与文档服务器可能不同。请求封装见 [client.ts](../src/api/client.ts)，各业务请求在 `src/api/`。
2. 优先使用用户新提供的文档。[2026-12-28 接口审计](backend-api-audit-2026-12-28.md) 使用了 [Swagger UI](http://223.2.41.169:8080/swagger-ui/index.html#/) 和 [OpenAPI JSON](http://223.2.41.169:8080/v3/api-docs)。地址变更时从新 Swagger 配置确认实际文档地址。
3. 对照目标接口的方法、路径、参数、响应结构、空值、分页和枚举。文档与现网响应冲突时记录环境和脱敏样例，向后端确认差异。无法访问时明确标注未验证部分。
4. 更新快照时先确认返回的是有效 OpenAPI 文档，再对比 [原始快照](openapi-raw.json)。从仓库根目录运行 `node docs/parse-openapi.mjs` 会读取原始文件并覆盖 [摘要](openapi-summary.json)，不会下载文档。同步记录差异，检查受影响的调用和测试。不要写入令牌、账号或原始业务数据。

## 近期进度与待确认项

- **界面布局**　公共变量见 [样式变量](../src/styles/system/_tokens.scss)，面板间距见 [间距规则](../src/styles/system/_panel-spacing.scss)。近期补齐了专题地图四周留白。排查间距时同时量外层 padding、容器 gap 和子项 margin，留意全局样式与组件样式的覆盖关系。
- **算法分析**　两个子页共用 `AlgorithmRepositoryView.vue`。已移除页首简介，新增按钮移到筛选栏右端，卡片随容器高度调整。当前算法目录使用本地数据，新增按钮仍提示待后端接入。
- **任务与图斑**　后台图斑分为异常图斑和监测范围图斑。切换至监测范围时保留筛选栏布局，默认选中林业执法监管。异常图斑 `handleStatus = -1` 显示“待人工审核”。复垦任务的任务状态与监测状态含义仍待统一，后台任务的“变更状态”按钮保持禁用。接口变更后同步核对筛选值、列表和详情。
- **采集视频**　[播放源选择](../src/utils/video-transcode.ts) 优先使用可用转码地址。播放及地图投影不设固定帧率上限。排查卡顿时分开检查实际播放地址、解码能力和地图绘制频率。
- **林业监管**　范围列表以 12 条初始化，`useFillPage` 按可见高度调整页大小。切换查看对象时保留勾选状态。上传前提示 Shapefile 组件和坐标系要求，避免在浏览器中全量解析大文件。变更格式要求前核对后端导入规则。

## 按需验证

在仓库根目录运行。根 [tsconfig.json](../tsconfig.json) 只引用子项目，类型检查需指定目标。应用代码用 `npm run type-check -- -p tsconfig.app.json`，Vite 配置用 `npm run type-check -- -p tsconfig.node.json`。

下表是常用回归入口。第二列为 `npm run` 后面的脚本名，例如 `npm run test:workflow-access`。第三列是独立测试文件名，按 `node scripts/文件名` 运行。完整组合见 [package.json](../package.json)，独立用例见 [scripts/](../scripts/)。

| 改动范围 | npm 脚本 | 可单独补测 |
| --- | --- | --- |
| 身份、部门、路由 | `test:registration`、`test:workflow-access` | `task-workbench-access.test.mjs`、`topic-access.test.mjs` |
| 单位总览 | `test:dashboard-loading`、`test:dashboard-media` | `dashboard-layer-interactions.test.mjs` |
| 飞行作业、直播 | `test:component-capabilities`、`test:video-wall` | `live-stream-loading.test.mjs` |
| 任务研判、算法 | `test:scene-recognition`、`test:uav-review-media` | `algorithm-catalog.test.mjs` |
| 采集照片、视频、遥测 | `test:collection-pagination`、`test:video-telemetry` | `collection-photo-map.test.mjs` |
| 土地、林业、监测专题 | `test:land-supervision`、`test:forestry-scopes`、`test:monitor-topics` | `topic-scene-status.test.mjs` |
| 地理专题、地图服务 | `test:map-services`、`test:map-service-editor`、`test:map-drawing`、`test:region-clip`、`test:spatial-analysis` | `topic-inspector-view.test.mjs` |
| 任务中心 | `test:task-overview`、`test:task-list`、`test:task-detail` | `task-workflow-state.test.mjs` |
| 工作台、工具球 | `test:workspace-tools`、`test:workflow-display`、`test:facility-workbench` | `area-evolution.test.mjs` |
| 后台管理 | `test:admin-delete-dialogs`、`test:operation-log` | `admin-resources.test.mjs`、`admin-user-contract.test.mjs` |
| 影像目录、发布预览 | 直接运行右侧文件 | `imagery-catalog.test.mjs`、`imagery-preview-layers.test.mjs`、`dom-preview.test.mjs` |

- 页面变更还需按实际身份检查布局、折叠、滚动和切换。测试脚本通过不能代替浏览器验证。仅在用户明确要求时打包。
- `npm run test:deployment` 断言预设的代理及公开地址。本地覆盖可能导致差异，排查时保留本机配置。`npm run smoke:api` 会访问真实后端，需要已授权环境和登录凭据。

交接时只更新发生变化的结论、验证范围和待办。详细接口差异放入带日期的专项文档，避免在此累积对话记录。
