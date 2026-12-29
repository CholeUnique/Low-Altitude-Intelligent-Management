# 项目概览

## 已确认的当前实现

这是单个浏览器 SPA。`package.json` 的名称为 `low-altitude-smart-service`，版本 `0.4.0`，使用 Vue 3、TypeScript、Vite。没有在本仓库发现服务端应用入口；业务数据经 `/api` 请求外部后端。页面以中文展示，地图和治理工作流是主要交互。

`src/mocks/portal.ts` 与 `src/stores/user.ts/useUserStore` 定义自然资源、农业农村两个组织入口，组织用于界面展示与场景导航；真实权限和数据请求依赖后端用户、当前 `activeDeptId` 和菜单。不能把本地组织枚举当作完整后端部门表。

| 可观察能力 | 当前入口与边界 |
| --- | --- |
| 单位及场景统计总览 | `DashboardView.vue`；统计、地图、直播预览各自加载 |
| 无人机作业 | `UavTasksView.vue`；机队、需求工单、航线、飞行日历、监控回放，部分操作通过后端返回的第三方组件 URL 承接 |
| 采集与研判 | `RecognitionCenterView.vue`；成果分页、照片/视频展示、图斑研判和任务关联；AI 按钮不等于已具备推理服务 |
| 专题 GIS | `GeographicTopicsView.vue`；服务图层、行政区、上传图层、空间计算；自然资源专题和设施页另有分发 |
| 治理任务 | `TaskListsView.vue`、`TaskDetailView.vue`、`TaskTodoView.vue`；列表、只读详情、本人办理状态与工作台跳转 |
| 场景工作台 | `WorkspaceView.vue`；按场景和后端流程分发，通用宿主统一工具球，具体节点各有适用条件 |
| 工程设施 | `EngineeringFacilityLedger.vue`、`FacilityReportView.vue`；台账、地图、二维码、带凭据的匿名问题上报及后续任务 |
| 后台 | `AccountManagementView.vue`；个人信息、用户、部门、场景、权限、任务/图斑资源、元数据、地图服务及日志 |

## 角色与业务含义

**事实**：`CurrentUser`（`src/types/index.ts`）保留字符串 `role`、`deptList`；`src/utils/user-role.ts` 判断部门管理员。`ADMIN` 可跳过菜单权限加载，但部分场景工作台另有限制；部门管理员与普通用户分别有不同后台入口。工作流提交还需核验实际节点办理人，详见 [任务模块](modules/tasks-workbench.md)。

**待业务确认**：具体岗位名称、哪些组织承担执法/审批、每种场景的法律意义、项目商业目标和成效指标。前端菜单只能证明提供了相关操作界面，不能证明政务业务闭环已上线验收。

## 系统边界

前端负责页面、交互、局部/共享状态、数据适配、地图渲染、浏览器文件处理及权限入口提示；后端提供认证、部门隔离、工作流、统计、业务持久化、文件和第三方组件访问地址。后端实现未包含在本次分析范围，不能由调用注释推定其完整行为。

第三方及外部依赖包括天地图、服务配置中提供的 GIS 服务、低空大师开放组件/直播和文件资源。真实地址和可用性受运行环境影响。未发现直接使用 WebSocket 或 SSE 构造器的业务实现证据，实时感来自 HTTP 轮询、媒体播放或嵌入组件，不据此声称整个系统没有实时服务。

保留的 Mock 数据、本地专题配置、交互演示、占位面板与真实业务接口并存。登录页目前走真实登录，守卫会清除旧 Mock 会话；`VITE_USE_MOCK` 对部分请求分支仍有效，两者不能混为一谈。详见 [已知差异](known-issues.md) 与 [各模块](README.md#业务模块)。
