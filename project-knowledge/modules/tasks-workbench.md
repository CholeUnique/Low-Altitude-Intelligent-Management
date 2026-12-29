# 任务中心与工作台宿主

## 入口和职责

任务总览、任务列表、我的任务、详情分别在 `/tasks/overview`、`/tasks/list`、`/tasks/todo`、`/tasks/:taskId`。它们管理治理任务而非仅无人机飞行任务。详情用于读取上下文，工作台用于当前办理或历史回看，两者访问边界不同。用户岗位和审批职责待业务确认，不能把当前可见列表当全部数据权限。

## 核心链路：我的任务到办理页

`TaskTodoView/loadTasks` → `api/my-workflow-tasks.ts/getMyWorkflowTasks(userId,activeDeptId)` → 场景负责人配置 + `getMyTodoTaskPage/getGovernanceTaskPage/getWorkflowTodos` 分页 → 合并候选，缺失任务补详情 → 分批并发4查询 `getTaskWorkflow` → `myTaskWorkState` 和已完成本人节点/场景负责人规则 → `MyWorkflowTask(records,warnings)` → 页面筛选 → `openWorkspace` 跳 `sceneCode/taskId` → router/`useTaskWorkbenchAccess` → `WorkspaceView/loadTaskContext` → 专属或通用节点组件。

核心分页任一失败抛有端点的错误；场景配置/单任务详情或流程失败汇入 warnings，不能把部分成功写成全量待办。当前处理、历史办理、场景可见与旧供后记录分 `pending/handled/scene/legacy`；只有可办理/已办理入口不能扩大为任何可见任务均可操作。

## 列表、详情与工作台

`TaskListsView` 调用治理分页、部门/用户/场景筛选和工作流投影；负责人和当前处理人筛选分别为 assigneeId/currentHandlerId。删除入口由系统/部门管理员判断，使用资源管理API；文档检查不执行真实删除。详情 `TaskDetailView/loadTask` 再读取任务、流程、范围、图斑、影像、日志等，支持监测、设施和用地分支；只读展示不直接开放所有办理。

工作台配置先 `resolveWorkspaceSceneId`。`WorkspaceView/ActivePanel` 根据专属流程、默认流程和节点 component 分发；非粮化、设施、用地、监测有自己的宿主内容，普通节点可能是 `BoundWorkflowNode` 或占位。单独存在 config 不等于每个配置都已完全接通后端。

`task-workflow/getTaskWorkflow` 明确10501才视为未启动；其他失败不推算节点。`startTaskWorkflow` 接受10508后重读。提交一般经 `submitWorkflowNode`，各专属节点校验 resultData，成功重读后端真实下一节点。附件以 nodeInstId 和当前轮次为边界，历史只读。

所有工作台必须遵循 [docs/workbench-layout.md](../../docs/workbench-layout.md)。`WorkbenchHeader`、`WorkflowSteps`、`WorkflowActorBadge` 负责实际步骤/办理信息；`WorkspaceView` 外层只挂载一个 `WorkspaceToolBall`。本文不另维护尺寸及坐标细节。

| 功能 | 源码/关键符号 | API/状态 | 关联验证 |
| --- | --- | --- | --- |
| 总览/列表 | `TaskOverviewView`、`TaskListsView`、`task-list-workflow.ts` | GovernanceTask、分页/投影/筛选 | `npm run test:task-overview`、`npm run test:task-list` |
| 本人待办/已办 | `TaskTodoView/loadTasks`、`getMyWorkflowTasks` | 流程节点、MyWorkflowTask、warnings | `npm run test:workflow-access`、`scripts/task-workbench-access.test.mjs` |
| 只读详情 | `TaskDetailView/loadTask/openWorkspace` | TaskDetail/Workflow、returnTo | `npm run test:task-detail`、task-history/task-imagery测试 |
| 工作台访问/分发 | `WorkspaceView`、`useTaskWorkbenchAccess`、`registry.ts` | 当前用户/部门、sceneCode、taskId、flow | workflow-access 与各场景测试；身份切换需运行环境 |
| 公共工具/布局 | shared组件、`workspace-tools-layout.ts`、`workspace-navigation.ts` | 位置几何、导航、节点query | `npm run test:workspace-tools`，实际拖拽/层级需浏览器 |

修改影响：治理 API DTO、流程、候选用户、详情入口、专题入口和待办通知要一起检查。刷新旧响应、重复提交、未知节点、无权限/无几何和任务切换是直接异常分支。具体场景见 [监管场景](scene-supervision.md) 与 [设施](facilities.md)。
