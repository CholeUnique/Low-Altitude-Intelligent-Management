# 路由、菜单与跳转

依据：[router/index.ts](../src/router/index.ts) 的 `routes`、`requiredPermission`、`beforeEach`；[access-control.ts](../src/utils/access-control.ts) 的权限映射；[PrimaryHeader.vue](../src/components/PrimaryHeader.vue) 及各分发页。全部为静态声明，history 使用 `import.meta.env.BASE_URL`。没有发现 `addRoute`、嵌套 `children` 或独立404页面；未知路径重定向总览。

## 静态路由全表

组件路径均以 `src/views/` 为前缀；共享 layout 见 [架构](architecture.md)。权限为前端守卫含义，后端数据授权另行校验。

| 页面/route name | path | 页面组件/重定向 | 主要入口、参数与跳转 | 权限 |
| --- | --- | --- | --- | --- |
| 根 | `/` | → `/login` | 站点入口 | 重定向后按登录状态处理 |
| `login` | `/login` | `LoginView.vue` | `redirect` 保存原地址；成功去首个允许页面 | public；已登录自动离开 |
| `facility-report` | `/facility-report` | `FacilityReportView.vue` | 二维码：`facilityId`、`ts`、`sign` | public；表单要求三项，服务端核验 |
| `forbidden` | `/forbidden` | `ForbiddenView.vue` | 守卫拒绝；`from`、`reason` | 仍需登录，无菜单要求 |
| `dashboard` | `/dashboard` | `DashboardView.vue` | 一级菜单；可进入场景、任务和专题 | `unit-overview` |
| `dashboard-scene` | `/dashboard/:sceneId` | 同上 | `sceneId` 场景筛选 | `unit-overview` |
| 作业默认 | `/uav-tasks` | → `/uav-tasks/fleet` | 守卫可改去首个可用作业页 | 对应 tab 权限 |
| `uav-tasks` | `/uav-tasks/:tab(fleet\|live\|ticket\|route\|plan\|schedule)` | `UavTasksView.vue` | 机队/监控/工单/航线/飞行/日历；`plan` 打开计划起飞组件；route 的 `action=create/edit/cockpit` 控制开放组件 | `uavTabPermission` |
| 研判默认 | `/recognition` | → `/recognition/spots` | 守卫可改首个可用研判页 | 对应 tab 权限 |
| `recognition` | `/recognition/:tab(algorithms\|spots\|data\|topics)` | `RecognitionCenterView.vue` | `analysis`、`topic`、`view` 等，见下表 | `recognitionTabPermission`，专题另查部门 |
| `data-results` | `/data-results` | `DataResultsView.vue` | 独立采集入口，另在研判页嵌入 | `data-management` |
| `tasks` | `/tasks` | → `/tasks/overview` | 可按权限改默认子页 | 对应任务权限 |
| `task-overview` | `/tasks/overview` | `TaskOverviewView.vue` | 任务菜单，跳转列表/详情 | `task-overview` |
| `task-list` | `/tasks/list` | `TaskListsView.vue` | `sceneId`、`sceneCode` 初始筛选；详情 | `task-list` |
| 旧列表 | `/taskLists` | → `/tasks/list` | 兼容入口 | 同列表 |
| `task-todo` | `/tasks/todo` | `TaskTodoView.vue` | 本人待办/已办；详情/工作台 | `task-todo` |
| `task-detail` | `/tasks/:taskId` | `TaskDetailView.vue` | `taskId`，`returnTo` 保存来源 | 登录即可过此项守卫；接口决定数据可见 |
| `patrol-route-plan` | `/patrol/route-plan` | `PatrolRoutePlanView.vue` | 公共巡查航线页 | `route-planning` |
| `patrol-live` | `/patrol/live` | `PatrolLiveView.vue` | 公共实时巡航 | `live-monitoring` |
| `workspace` | `/workspace/:sceneId/:taskId?` | `WorkspaceView.vue` | `node`、`returnTo`、可选 `taskId`；隐藏主 header | 通常 `task-list` + 场景/任务/办理身份限制 |
| `algorithms` | `/algorithms` | `AlgorithmRepositoryView.vue` | 独立算法目录，也可嵌入 | `algorithm-analysis` |
| 后台默认 | `/account-management` | → name `account-management`, section `profile` | 保留 query | 登录 |
| `account-scene-abnormal-types` | `/account-management/scenes/:sceneId/abnormal-types` | `AccountManagementView.vue` | 场景异常类型；隐藏主 header | 按 scenes 后台权限 |
| `account-management` | `/account-management/:section(profile\|users\|departments\|scenes\|permissions\|tasks\|spots\|metadata\|map-services\|imagery\|logs)` | 同上 | `section`，`returnTo`；隐藏主 header | profile 为登录用户，其余见角色规则 |
| 未知路径 | `/:pathMatch(.*)*` | → `/dashboard` | 没有独立404 | 总览权限 |

## 菜单与组件分发

主导航由 `PrimaryHeader` 根据 `user.hasPermission` 控制；作业/研判/任务子菜单分别在 `UavTasksView`、`RecognitionCenterView`、`TaskCenterLayout`。不是每个 Vue 视图都有独立路由。

`uavTabPermission`：fleet=`fleet-overview`；ticket=`request-ticket`；route=`route-planning`；plan/schedule=`flight-plan`；live=`live-monitoring`。研判 tab：spots=`smart-recognition`；algorithms=`algorithm-analysis`；data=`data-management`；topics=`special-analysis`。

| 研判 query/条件 | 真实组件与行为 |
| --- | --- |
| spots `analysis=flight` | `FlightTaskReviewPanel`，默认 AI 线索发现 |
| spots `analysis=scene` | `SpotIdentificationPanel` 场景异常识别 |
| spots `analysis=task-review` | `GeneralSpotReviewPanel`；旧 general 归一化为 task-review |
| topics `topic` 为用地预警/整改 | `LandSupervisionTopicView`；`view=recognition` → `LandRecognitionView` |
| topics 林业、复垦、供后 | `SceneTaskMapView`；`view=recognition` → 限定场景的 `SpotIdentificationPanel`；林业 `view=objects` → `ForestryScopeView` |
| topics `HIGH_STANDARD_FACILITIES` | `view=overview`/缺省 → `EngineeringFacilitiesDashboard`；map → `EngineeringFacilitiesOverview`；ledger → `EngineeringFacilityLedger` |
| 其他有效专题 | `GeographicTopicsView`；专题来自 `geographic-topics` store；自然资源默认专题还受后端启用状态过滤 |
| 旧 data `dataTab=topics` 或 `analysis=topics` | 守卫转 topics；不会继续保留所有旧 query |

跨页面细节：设施台账地图联动的 query 见 `utils/facility-navigation.ts`；工作台返回经 `utils/workspace-navigation.ts/workspaceEntryOrigin/workspaceReturnPath`，不能替换为固定专题地址。巡查返回行为要按 `PatrolLayout.vue` 当前实现检查。外部组件 URL 经 `patrol/getUavComponentUrl`，导航二维码经 `NavigationQrDialog.vue`，不属于 Vue 内部路由。

## 守卫与权限顺序

预警分析管理原路由内提供三维模型切换，当前默认南京夫子庙两个OSGB纹理块，没有新增路由；仍受当前部门/专题权限约束。查询参数及操作见[OSGB测试](../docs/osgb-model-preview.md)。

1. 清除历史 `auth_mode=mock` 会话，改为 real。无 token 的非公开路由去 `/login?redirect=...`。
2. 登录后 `ensureMenuPermissions`；ADMIN 菜单全开，普通/部门管理员按当前部门返回的菜单 code/name 别名匹配。
3. 专题检查自然资源/农业部门和 topic 类型，部分后端 sceneCode 别名规范化。
4. 新增/存量违法用地工作台要求自然资源部门。系统管理员不能进入若干普通办理场景；监测场景则要求具体任务 ID，后续还核验任务归属。
5. 非 profile 后台通常 ADMIN；当前部门管理员可 users/departments/scenes/permissions/tasks/spots，不能 metadata/map-services/logs。异常类型页按 scenes 判断。
6. 检查页面菜单权限。无 task-list 的当前部门管理员访问具体监测工作台存在受控例外：`canManageMonitorTask` 查询成功且用户/部门上下文未变才允许。
7. 写入工作台/详情 `returnTo`。页面内还会核验 `myTaskWorkState`、节点办理人及后端任务上下文。前端规则和 Markdown 都不是后端授权边界。

静态分析无法保证运行时菜单响应、场景启用、签名参数有效或某账号实际可访问。复现问题必须保留完整 URL、当前部门和脱敏权限信息。
