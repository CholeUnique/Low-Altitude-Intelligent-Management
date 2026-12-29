# 海陵区自然资源综合监管平台 · 项目交接

接手时先看 [协作要求](../AGENTS.md) 和 `git status --short`，按需求查下表。工作区可能已有未提交修改。新对话只需补充本次目标、当前身份、页面路径及必要截图。

当前源码知识入口为 [project-knowledge/README.md](../project-knowledge/README.md)，固定阅读与项目Skills由根规则规定。模块调用链、接口索引和覆盖限制在知识库维护；本文继续负责简短交接与专项导航，避免复制详细说明。

## 代码入口

前端使用 Vue 3、TypeScript、Vite、Element Plus 和 Leaflet。运行 `npm run dev` 启动开发服务。[路由表](../src/router/index.ts) 负责页面入口，[项目总览](../README.md) 介绍业务流程。下表中的视图文件均位于 `src/views/`。

| 模块 | 路由 | 入口及定位方式 |
| --- | --- | --- |
| 单位总览 | `/dashboard` | `DashboardView.vue`，图层、统计面板、清屏联动 |
| 飞行作业 | `/uav-tasks/:tab` | `UavTasksView.vue`，机队、工单、航线、计划和监控 |
| 智能研判 | `/recognition/:tab` | `RecognitionCenterView.vue`，按 `spots`、`algorithms`、`data`、`topics` 分发 |
| 任务中心 | `/tasks/overview`、`/tasks/list`、`/tasks/todo`、`/tasks/:taskId` | `TaskOverviewView.vue`、`TaskListsView.vue`、`TaskTodoView.vue`、`TaskDetailView.vue` |
| 任务工作台 | `/workspace/:sceneId/:taskId?` | `WorkspaceView.vue` 与 `src/workspace-components/`，修改前必读 [工作台规范](workbench-layout.md) |
| 后台管理 | `/account-management/:section` | `AccountManagementView.vue`，任务和图斑共用 [资源管理面板](../src/components/AdminResourceManagementPanel.vue) |

专题分析通过 `topic` 和 `view` 区分场景及子页。复现时保留完整查询参数，核对当前部门、权限和场景启用状态。自规局专题总览主要在 `LandSupervisionTopicView.vue` 和 `SceneTaskMapView.vue`，林业监管对象在 `ForestryScopeView.vue`。分析管理按场景进入 `LandRecognitionView.vue` 或 `SpotIdentificationPanel.vue`。其他专题可从 `GeographicTopicsView.vue` 和工程设施相关视图查起。

系统管理员可通过 `/account-management/imagery` 进入[影像管理](../src/components/imagery/ImageryManagementPanel.vue)，接口见 [imagery.ts](../src/api/imagery.ts)。手工登记或从 1～10 个本地 DOM 成果发布影像时，由后端同步注册地图服务。发布前需预览边界，自动提取目前仅支持 EPSG:4549，也可手填 WGS84 面边界。受理后在当前标签页按用户和部门保存任务编号，重进页面继续查询进度。停止跟踪不会取消服务端任务。

[区域演变](area-evolution-api.md)优先使用地图服务的 `boundaryGeojson`。本地 XYZ 地址使用影像 ID，只有同源 `/api/v1/imagery/tile/{imageryId}/{z}/{x}/{y}.png` 会由[地图图层加载器](../src/utils/map-service-layer.ts)附带登录凭证。部署时需保证该路径通过同源代理直达后端。

## 接口变更如何核对

**接口、部署地址和状态枚举都可能变化。** 以下链接记录最近一次在线核对的文档来源。联调先确认目标环境，避免把不同部署的接口混用。

1. 核对 [Vite 配置](../vite.config.ts) 和当前环境的 `API_PROXY_TARGET`，注意本地环境覆盖。开发代理与文档服务器可能不同。请求封装见 [client.ts](../src/api/client.ts)，各业务请求在 `src/api/`。
2. 优先使用用户新提供的文档。[2026-12-28 接口审计](backend-api-audit-2026-12-28.md) 使用了 [Swagger UI](http://223.2.41.169:8080/swagger-ui/index.html#/) 和 [OpenAPI JSON](http://223.2.41.169:8080/v3/api-docs)。地址变更时从新 Swagger 配置确认实际文档地址。
3. 对照目标接口的方法、路径、参数、响应结构、空值、分页和枚举。文档与现网响应冲突时记录环境和脱敏样例，向后端确认差异。无法访问时明确标注未验证部分。
4. 更新快照时先确认返回的是有效 OpenAPI 文档，再对比 [原始快照](openapi-raw.json)，检查 [摘要脚本](parse-openapi.mjs) 的输入输出，同步 [摘要](openapi-summary.json)、变更记录及受影响的调用和测试。不要写入令牌、账号或原始业务数据。

## 近期进度与待确认项

- **界面布局**　公共变量见 [样式变量](../src/styles/system/_tokens.scss)，面板间距见 [间距规则](../src/styles/system/_panel-spacing.scss)。近期补齐了专题地图四周留白。排查间距时同时量外层 padding、容器 gap 和子项 margin，留意全局样式与组件样式的覆盖关系。
- **算法分析**　两个子页共用 `AlgorithmRepositoryView.vue`。已移除页首简介，新增按钮移到筛选栏右端，卡片随容器高度调整。当前算法目录使用本地数据，新增按钮仍提示待后端接入。
- **任务与图斑**　后台支持场景和状态筛选。复垦任务的任务状态与监测状态含义仍待统一，后台所有任务的“变更状态”按钮按用户要求保持禁用。当前图斑 `handleStatus = -1` 显示“待人工审核”。接口变更后同步核对筛选值、列表和详情。
- **采集视频**　[播放源选择](../src/utils/video-transcode.ts) 优先使用可用转码地址。播放及地图投影不设固定帧率上限。排查卡顿时分开检查实际播放地址、解码能力和地图绘制频率。
- **林业监管**　范围列表每页默认 12 条。切换查看对象时保留勾选状态。上传前提示 Shapefile 组件和坐标系要求，避免在浏览器中全量解析大文件。变更格式要求前核对后端导入规则。

## 按需验证

算法目录可运行 `node --test scripts/algorithm-catalog.test.mjs`，专题可运行 `node --test scripts/topic-inspector-view.test.mjs scripts/topic-scene-status.test.mjs`。视频与采集相关测试见 `npm run test:collection-pagination`，工作流入口见 `npm run test:workflow-access`。界面调整还需按对应身份检查实际布局、折叠及滚动。仅在用户要求时打包。

交接时只更新发生变化的结论、验证范围和待办。详细接口差异放入带日期的专项文档，避免在此累积对话记录。
