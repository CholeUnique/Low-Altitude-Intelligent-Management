# 目录与功能定位

下表以项目根目录为基准。`@/` 映射到 `src/`（`vite.config.ts/resolve.alias` 与 `tsconfig.app.json/paths`）。不是文件逐项清单；复杂业务在模块文档展开。

| 目录/文件 | 职责与关键入口 | 关联功能 | 修改注意 |
| --- | --- | --- | --- |
| `index.html` → `src/main.ts` | `createApp`、Pinia、router、全局样式、地图交互安装 | 启动 | 保持初始化顺序及全局副作用清理 |
| `src/App.vue` | `BusinessLayout`、中文 Element Plus 配置、直播路由保留、主题 | 全局壳 | 直播 iframe 保留与 token/部门清缓存相连 |
| `src/router/index.ts` | 静态 `routes`、`requiredPermission`、`beforeEach` | 页面访问 | 同步菜单映射、专题部门和工作台例外 |
| `src/layouts/` | `BusinessLayout` 实际由 App 使用；`TaskCenterLayout`、`CockpitPageLayout`、`PatrolLayout` 等按页面引用 | 外壳和内容容器 | 不是 router 的嵌套路由；先搜索实际引用 |
| `src/views/` | 顶层页面及嵌入子页 | 全部业务 | 新页若需地址，修改 router；专题子页可能仅由 Recognition 分发 |
| `src/components/PrimaryHeader.vue` | 主菜单 | 一级导航 | 与 `access-control.ts` 和路由权限一致 |
| `src/components/` | 公共选择器、地图、管理面板、布局及主题 UI | 跨页复用 | 有些是业务专用面板，不应一律当无业务公共组件 |
| `src/components/task-center/` | `TaskHistory`、`TaskLinkedMedia`、`TaskWorkflowProgress` | 任务详情 | 同查任务 API 与工作流投影 |
| `src/components/collection/` | 采集地图与视频位置/投影 | 采集数据 | 生命周期、媒体 URL 与定位精度一起验证 |
| `src/components/land-supervision/` | 地图、对比、Shapefile 对话框 | 用地专题 | 坐标和文件组件要求不能只改文案 |
| `src/workspace/config/` | `registry.ts`、`workflow.ts`、各场景配置 | 场景识别、节点映射 | 别名和后端 sceneCode 不相同；改前读工作台规范 |
| `src/workspace-components/shared/` | `WorkbenchHeader`、`WorkspaceToolBall`、`use-backend-task`、附件/校验 | 公共工作台 | 由宿主统一挂载，严禁重复 header/工具球 |
| `src/workspace-components/fleet-overview/`、`route-flight-plan/`、`flight-plan/`、`realtime-cruise/`、`request-ticket/` | 各作业面板及地图 | 无人机作业 | 也可能被巡查页或工作台引用 |
| `src/workspace-components/spot-identification/` | 图斑、飞行成果、上传、媒体播放器等 | 研判与采集 | 搜索真实导入，避免影响跨页播放器/地图 |
| `src/workspace-components/non-grain/`、`farmland-facilities/`、`land-supervision/`、`land-supply/`、`forestry/`、`scene/` | 专属办理与监测 | 场景工作台 | 节点权限、历史回看、刷新一致性与附件范围 |
| `src/workspace-components/task-dispatch/`、`review-archive/` | 通用派发及复核面板 | 通用工作台 | 区分真实后端节点与展示/占位分支 |
| `src/api/` | `client.ts` 统一 Axios；按资源拆分调用及 DTO | 服务接入 | 详见 [API 总览](api-catalog.md)，不直接复制历史契约 |
| `src/adapters/` | `dasFly.ts`、`index.ts` 转换记录 | 无人机与概览 | 输入字段兼容不代表后端保证所有别名 |
| `src/stores/` | `user`、`geographic-topics`、`farmland-comparison`、`land-supervision` | 身份、配置、汇总、监管会话 | 按账号/部门隔离并丢弃旧异步响应 |
| `src/composables/` | `useTaskWorkbenchAccess`、`useSpotAddress`、`usePanelList`、`useMapFullscreen`、`useFillPage`、`useSidebarCollapse` | 权限/地址及界面复用 | 看调用方和 effect 清理 |
| `src/utils/` | 无人机适配辅助、工作流映射、地图服务、空间计算轮询、媒体与缓存 | 纯逻辑及浏览器服务 | `map-interaction.ts` 等含副作用；不要假定全部纯函数 |
| `src/types/` | `index.ts` 通用模型；`land-supervision.ts` 用地模型；补充声明 | 前端类型 | API 内部 DTO 也在 `src/api/*.ts`，并非全在此处 |
| `src/workers/topic-shapefile.worker.ts` | Shapefile 解析工作线程 | 本机图层 | 与 `topic-upload.ts` 校验/协议同步 |
| `src/mocks/` | `portal`、`data`、`route-planning`、`patrol-live`、`algorithm-catalog` | 展示数据/演示/目录 | 被真实页面引用也不代表后端数据 |
| `src/styles/` | `index.scss`、`system.scss` 入口；`system/_tokens.scss` 等主题和布局规则 | 全局 UI | 10px 面板间距、77px 指标条，注意全局覆盖 |
| `src/assets/`、`public/` | 图片、地理资源、模型及静态资源 | 地图与展示 | 本次只追踪使用入口，未审计全部资源内容 |
| `scripts/` | Node 测试、API smoke、辅助工具 | 验证 | 脚本能力/副作用各异，先看文件再运行 |
| `docs/` | 交接、工作台规范、专项说明、历史审计和接口快照 | 历史与规范 | 保留权威专项，不将历史报告当作现网事实 |
| `deploy/nginx.conf` | SPA fallback、同源 `/api/` 转发及超时 | 部署 | 外部服务器实际配置未核实 |
| `package.json`、`package-lock.json` | npm 脚本、声明范围/解析树 | 环境 | 不因知识库任务升级依赖 |
| `vite.config.ts`、`tsconfig*.json` | Vue 插件、自动导入、代理、chunks、TS strict | 构建与开发 | 只有明确要求才打包 |
| `AGENTS.md`、`.cursor/rules/`、`.agents/skills/` | 项目规则及任务步骤 | AI 协作 | AGENTS 为规则权威；Skill 不保证每次自动加载 |
| `project-knowledge/` | 当前源码知识库、索引生成/检查脚本 | 知识维护 | 修改正文与生成索引各有职责，见开发指南 |

## 从功能找实现

三维当前入口为 `src/components/land-supervision/LandMeshModelView.vue`，配合 `src/utils/georeferenced-model.ts`（坐标、清单及GLB校验）、`scripts/prepare-local-osgb.mjs`、`scripts/osgb-parser-adapter.cjs` 及 `scripts/osgb-model.test.mjs`。public/models/fuzimiao中的清单和两个小GLB随代码提交，详见[OSGB准备](../docs/osgb-model-preview.md)。旧 `LandPointCloudView.vue`、pointcloud-coordinates.ts及LAS脚本保留实验追溯，已退出默认入口。

| 功能 | 优先定位的文件/符号 | 后续跟踪 |
| --- | --- | --- |
| 登录/切换部门 | `LoginView.vue`、`OrganizationSwitcher.vue`、`user/setRealSession` | `api/auth.ts`、权限刷新及各页 watch |
| 菜单不可见 | `PrimaryHeader.vue`、`utils/access-control.ts` | `user/hasPermission`、router、专题启用过滤 |
| 直播墙 | `GlobalLiveCruisePanel.vue`、`App.vue/releaseLive` | `patrol/getLiveStreams`、iframe 和缓存 |
| 成果分页/播放 | `FlightTaskReviewPanel.vue/loadData`、`DataResultsView.vue` | `flight-review.ts`、`collection-media.ts`、视频工具 |
| 专题图层/空间分析 | `GeographicTopicsView.vue`、`TopicOverlayAnalysis.vue` | `map-service.ts`、`spatial-analysis.ts`、`region-clip.ts` |
| 任务列表/我的任务 | `TaskListsView.vue`、`TaskTodoView.vue` | `governance-task.ts`、`my-workflow-tasks.ts` |
| 工作台节点 | `WorkspaceView.vue`、`registry.ts` | 专属组件、`task-workflow.ts` 与模型 |
| 设施上报 | `FacilityReportView.vue/submit`、`FacilityReportDialog.vue` | `facility/reportFacilityIssue`、设施任务上下文 |
| 后台任务/图斑 | `AdminResourceManagementPanel.vue` | `admin-resources.ts/endpoint` |

新增功能遵循现有位置：页面进 `views`；领域请求进对应 `api`；跨组件共享状态有必要时才放 `stores`；纯计算优先领域 `utils`；组件按真实复用范围归位。详细修改检查见 [开发指南](development-guide.md)。
