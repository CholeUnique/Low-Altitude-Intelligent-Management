# 项目代码知识库

本仓库是低空智慧服务 Web 前端，承接无人机作业、采集成果研判、自然资源及农业专题、治理任务办理和后台管理。产品定位与角色含义见 [overview](overview.md)，所有实现结论须回到源码核对。

## 阅读顺序

每个新任务、上下文恢复或模块切换：先读根目录 [AGENTS.md](../AGENTS.md) 和 [项目交接](../docs/project-handover.md)，再读本页、[目录地图](directory-map.md)、[项目概览](overview.md)，执行 [project-context](../.agents/skills/project-context/SKILL.md)。涉及代码修改还要执行 [project-development](../.agents/skills/project-development/SKILL.md)。相关详情按任务读取，不要求无差别加载全库。

## 文档导航

| 文档 | 职责 |
| --- | --- |
| [overview.md](overview.md) | 当前产品边界、角色、事实与业务推断 |
| [tech-stack.md](tech-stack.md) | 实际技术使用、配置、版本依据 |
| [directory-map.md](directory-map.md) | 目录职责、关键符号、功能定位 |
| [architecture.md](architecture.md) | 启动、分层、数据流和依赖约束 |
| [routes-and-navigation.md](routes-and-navigation.md) | 路由、菜单、查询参数及访问限制 |
| [api-catalog.md](api-catalog.md) | 请求机制、模块服务索引、契约核对方法 |
| [api-reference.md](api-reference.md) | 从源码提取的请求点、签名、返回类型及引用证据 |
| [data-and-state.md](data-and-state.md) | 实体、四个 Pinia store、缓存与转换 |
| [development-guide.md](development-guide.md) | 环境、命令、按范围验证、排查和文档维护 |
| [source-inventory.md](source-inventory.md) | 可再生成的扫描范围、依赖导入证据、脚本清单 |
| [known-issues.md](known-issues.md) | 文档差异、未确认契约和覆盖盲区 |
| [change-log.md](change-log.md) | 知识库初始化基线及后续知识变更 |

## 按任务阅读

| 任务 | 阅读内容 |
| --- | --- |
| 新增页面或调整菜单 | [导航](routes-and-navigation.md)、[目录](directory-map.md)、[开发指南](development-guide.md)、所属模块 |
| 登录、部门切换、权限 | [身份与后台](modules/identity-admin.md)、[数据状态](data-and-state.md)、[导航](routes-and-navigation.md) |
| 接口联调 | [接口总览](api-catalog.md)、[源码请求索引](api-reference.md)、[数据状态](data-and-state.md)、所属模块 |
| 地图、图层、空间分析 | [专题与 GIS](modules/topics-gis.md)、[架构](architecture.md)、[地图专项](../docs/map-service-integration.md) |
| 无人机、直播、采集素材 | [飞行作业](modules/uav-patrol.md)、[采集研判](modules/recognition-media.md)、[视频专项](../docs/video-telemetry.md) |
| 治理任务与工作台 | [任务中心](modules/tasks-workbench.md)、[场景监管](modules/scene-supervision.md)、[工作台规范](../docs/workbench-layout.md) |
| 工程设施及扫码上报 | [设施](modules/facilities.md)、[任务中心](modules/tasks-workbench.md)、[身份与后台](modules/identity-admin.md) |
| 公共组件、布局与样式 | [目录](directory-map.md)、[架构](architecture.md)、[开发指南](development-guide.md)，用导入搜索确认真实使用方 |
| 构建与部署 | [技术栈](tech-stack.md)、[开发指南](development-guide.md)、[部署配置](../deploy/nginx.conf) |
| 排查缺陷或维护文档 | 对应模块的调用链、[已知问题](known-issues.md)、[变更记录](change-log.md) |

## 业务模块

| 模块说明 | 源码入口 |
| --- | --- |
| [身份与后台管理](modules/identity-admin.md) | `src/views/LoginView.vue`、`src/stores/user.ts`、`src/views/AccountManagementView.vue` |
| [单位总览](modules/dashboard.md) | `src/views/DashboardView.vue`、`src/components/DashboardMap.vue` |
| [飞行作业](modules/uav-patrol.md) | `src/views/UavTasksView.vue`、`src/api/patrol.ts` |
| [采集、研判和算法目录](modules/recognition-media.md) | `src/views/RecognitionCenterView.vue`、`src/views/DataResultsView.vue` |
| [专题与 GIS](modules/topics-gis.md) | `src/views/GeographicTopicsView.vue`、`src/api/spatial-analysis.ts` |
| [任务中心与工作台宿主](modules/tasks-workbench.md) | `src/views/TaskTodoView.vue`、`src/views/WorkspaceView.vue` |
| [自然资源与农业场景办理](modules/scene-supervision.md) | `src/stores/land-supervision.ts`、`src/workspace/config/registry.ts`、`src/workspace-components/` |
| [工程设施](modules/facilities.md) | `src/views/EngineeringFacilityLedger.vue`、`src/views/FacilityReportView.vue` |

## 分析基线与覆盖

初始化基线为提交 `09f40c264593d7286b532446a0f05a834df34e40` 及其当前工作区；开始时 `git status --short` 为空。完成后的未提交内容包含本次知识库、规则和 Skills，不能称为已提交快照。基线以本次源码检查为证，历史文档日期不构成当前验证。

已覆盖：根规则与现有资料入口、依赖及锁文件、启动配置、全部静态路由、一级页面分发、四个 store、API 文件与源码请求点索引、每个主要模块的代表性核心链路、现有脚本与 Nginx 配置。主要链路进行了人工核读，批量索引只提供定位证据，不等于逐分支语义审计。

未覆盖：全量 Vue 模板/样式分支、所有工作流字段组合、全部测试执行、实际身份下的页面验证、现网 Swagger 和响应、第三方平台行为、生产部署有效性。跳过 `node_modules/`、`dist/`、`.vite/`、`release/`、`output/`、`tmp/`、二进制和无关大文件；不读取环境文件的敏感值。不存在后端子项目或 Monorepo 包结构的发现证据；这不证明外部后端不存在。

重要待确认项集中在 [known-issues.md](known-issues.md)。`decisions/` 暂不建立空文件：未找到可核实的历史选型决策，未来发生真实重要决定时再记录。

## 维护约定

- **事实**：源码、配置和本次实际检查支持；给出路径及符号。**推断/待确认**：实现暗示但需业务或后端确认。**建议**：未来改进，不能写成已实现能力。
- 同一主题保留一个详细来源。工作台布局以 `docs/workbench-layout.md` 为规范；历史接口审计和需求文档保留原貌，通过链接追溯。新库描述当前实现，差异写入已知问题。
- 每轮迭代同步受影响的模块、导航、接口、状态、目录和验证说明；只更新变更记录不能替代正文修正。没有知识变化时在任务结果说明原因。
- 维护自动索引：`node project-knowledge/scripts/refresh-index.mjs`；检查相对链接、源码符号、路由和 API 文件覆盖：`node project-knowledge/scripts/check-docs.mjs`。两者是静态辅助，不能证明语义正确或 AI 实际阅读过文档。
- API 文档只记录前端证据。涉及接口开发时按根规则核对目标环境最新契约；记录环境与脱敏差异，不写 token、真实账号、个人数据、签名 URL 或环境敏感值。
