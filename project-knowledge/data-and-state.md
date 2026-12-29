# 数据模型、状态与缓存

## 核心模型

这是前端声明/使用视角，非完整后端 schema。字段细节以定义文件为唯一来源；只列影响跨模块理解的字段。

| 实体/类型 | 定义位置、关键字段 | 用途与约束 |
| --- | --- | --- |
| `EntityId`、`ApiResponse<T>` | `src/types/index.ts`；ID=string，code/msg/data | client 保护长整数并统一解包，禁止 Number 化主键 |
| `CurrentUser`、`UserDepartment` | 同上；id、role、deptList、deptId/defaultDeptId、isDeptAdmin | 真实身份；组织/菜单与部门管理员判断须核对，不仅看本地 role_id |
| `PortalTask`、`TaskWorkflowNode` | 同上；前端任务及 done/active/pending | UI/历史兼容模型；`governance-task/toPatrolTask` 转换，不能直接当后端节点实例 |
| `GovernanceTask`、`GovernanceTaskDetail` | `src/api/governance-task.ts`；sceneCode、taskStatus、assigneeId、currentHandlerId、comparisonImages、reportImages | 负责人≠当前办理人；详情响应有 task 嵌套；范围/媒体/异常另读 |
| `TaskGeometryFeatureCollection`、`TaskAbnormal` | 同上；geometry、boundaryGeoJson、longitude/latitude、handleStatus | GeoJSON 经适配；无几何时不编造位置，面积单位看具体字段 |
| `TaskWorkflow`、`WorkflowNode`、`WorkflowFile` | `src/api/task-workflow.ts`；flowInstanceId、currentNode、timeline、nodeInstId、resultData、submitTime | 节点实例为办理/附件边界；不能跨轮次按同名节点借附件 |
| `SceneWorkspaceConfig`、`WorkspaceNodeConfig` | `src/types/index.ts`；sceneId、nodes、component、module、externalRoute | `registry.ts` 提供前端配置，真实节点映射还在场景工具中 |
| `NonGrainWorkflowNode` | 同上；completed/active/pending/skipped/returned | 独立七节点 UI 模型；不同于后端 status 字符串和通用节点状态 |
| `LandTask`、`LandTaskCreate`、`LandTaskAction` | `src/types/land-supervision.ts`；stage、version、currentNode、sourceTaskId/linkedTaskId | `land-supervision-adapter` 转换流程，不能由意见字段代替实际关联结果 |
| `MonitorTask`、`MonitorNode`、`MonitorPhoto` | `src/api/monitor.ts`；taskStatus、monitorNodes、fetchStatus、photos | 任务状态和拉取/监测状态分开，`reclamation-monitor-status.ts` 派生 |
| `FacilityRecord`、`FacilityReportInput/Result` | `src/api/facility.ts`；id、geometryJson/geometryType、taskId、facilityBizStatus | 上报/核查使用真实设施与任务ID，匿名凭据随URL传入但不写文档值 |
| `MapServiceItem`、`SpatialInput/Source/OverlaySummary` | `src/api/map-service.ts`、`spatial-analysis.ts` | 服务ID/图层ID/筛选快照/结果ID；汇总与几何是不同结果，不能用分页图斑冒充完整面积 |
| `UploadedTopicLayer` | `src/utils/topic-upload.ts`；data、sourceCrs、encoding、mode、analyzable | 本机上传/绘制图层，Polygon 能否分析经校验；不等于发布服务 |
| 飞行/媒体 DTO 与展示类型 | `src/api/patrol.ts`、`flight-review.ts`、`collection-media.ts`、`src/adapters/dasFly.ts` | 空值、不同字段名与媒体地址经转换；原始和转码地址不能混用 |

## 四个 Pinia store

| store | 写入、读取与派生 | 重置/持久化 |
| --- | --- | --- |
| `user/useUserStore` | 登录 `setRealSession`、换签 `setDepartmentSession`、`setCurrentUser`；router/菜单/API和页面读取；`ensureMenuPermissions`、`hasPermission` | localStorage 会话及组织/角色；logout 清 token/user/dept/有效期，保留部门偏好；`clearMenuPermissions` 清菜单。权限失败置空并保留错误，不借用其他部门菜单 |
| `geographic-topics/useGeographicTopicsStore` | 默认专题随 organizationId；`addTopic`、`setPreference`；专题目录/图层读取 | `geographic-topics:v1:<account>:<dept或organization>`；scope变化恢复默认后校验缓存；只本机配置，有storageError |
| `farmland-comparison/useFarmlandComparisonStore` | `remember` 保存汇总和输入快照；总览/专题读取 `latest`；analysis 优先于 default | `farmland-comparison:v1:<account>:<dept>`；不存图斑几何；scope变化同步恢复、storage事件刷新、卸载监听清理；expectedScope 拦旧响应 |
| `land-supervision/useLandSupervisionStore` | regions/objects/page/create/detail/upload/action；演示与真实API分支 | demo任务/临时范围只内存；用户/部门/组织变更清演示、会话创建缓存与Object URL；真实读写受部门和环境开关约束 |

其他页面数据大多是局部 `ref/reactive/shallowRef`，例如任务分页、图层句柄、播放器、图斑选中项。API 模块也有自己的短期 Map/Promise 缓存，不能只查 Pinia 排查状态。

## 浏览器持久化与短期缓存

| 机制 | key/scope 与内容 | 失效/注意 |
| --- | --- | --- |
| localStorage 会话 | `access_token`、`current_user`、`active_dept_id`、`token_expires_at`、`auth_mode`、`organization_id`、`role_id` | `user.ts` 写读，client 401 条件清 token；有效期字段存在不等于已实现自动续期 |
| localStorage 部门偏好 | `last_department:<userId>`；`departmentPreferenceKey/resolveLoginDepartment` | logout可保留；下次仅恢复仍在允许列表中的部门，再由后端换签 |
| localStorage 专题/分析 | 上表两个按账号/部门 scope | 容错恢复/错误提示，不代表服务端共享或永久档案 |
| sessionStorage | `collection-map-view-v3:` + API base/账号/部门/token派生scope；仅筛选与视野 | `utils/collection-map-cache.ts`，24h，已不缓存素材聚合及签名文件地址 |
| IndexedDB 专题 | DB `geographic-topic-uploads`、store `topics`，按调用方传入 scope | `topic-upload-storage.ts`；本机图层几何/样式，恢复时验证；写入失败提示，仅本机可见 |
| IndexedDB 采集位置索引 | DB `collection-media-positions-v1`，tasks/manifests，API/账号/部门隔离 | `collection-inventory.ts`；6h、任务版本和总数指纹、3个有限并发元数据worker；缓存含素材地址元数据，非下载文件；不可与视野缓存混淆 |
| 内存直播 | `patrol.ts/liveShares/recentDevices`，token+dept scope | 分享码按过期时间复用，设备预显示窗口60s，`clearLiveCache`；App离开直播保留30s |
| 页面分页/几何缓存 | `collection-media-pager.ts`、`forestry-scopes.ts` 等 | 生命周期与调用上下文分别维护；修改时搜索具体清理函数，不承诺统一TTL |

这些 key 是结构说明，不应在文档写真实值。浏览器同源存储变化不能视为后端权限变更。

## 转换与一致性

当前 `LandMeshModelView.vue` 仅保存南京模型清单和最多两个GLB的局部状态，不写业务几何或浏览器持久缓存；切回二维取消fetch，释放纹理、GPU几何、控制器和观察器。清单定义源投影和原点，详见[OSGB专项](../docs/osgb-model-preview.md)。旧 `LandPointCloudView.vue` 的概览/8分块逻辑保留实验追溯，不是当前页面默认状态。

- API `normalize*` 与 adapter 负责字符串 ID、可选值及显示模型。兼容别名不是长期字段合同。
- 用地前端 sceneId 与后端 sceneCode 通过 `registry/resolveWorkspaceSceneId` 和专题工具映射，多个外部码可能归一；监测场景要保留原始码分区。
- GeoJSON 经纬度一般按 `[longitude, latitude]`，Leaflet LatLng 常用 `[latitude, longitude]`。工作台显示 CGCS2000/EPSG:4490 经 `location-coordinate`，导航使用原始经纬度；投影米坐标不能直接入 Leaflet。
- 异步页面普遍用 requestVersion、job 或 scope 丢弃旧结果；不能把一个模块的实现泛化成全局竞态保证。工作台同任务提交后保留最后有效流程，刷新失败禁止重复提交，细则见 [工作台规范](../docs/workbench-layout.md)。
- `workflow-todos-changed` 是待办刷新浏览器事件（如 `TaskTodoView`），不是跨设备消息协议。URL 的 `returnTo/node/topic/view` 承载导航上下文，详见 [导航](routes-and-navigation.md)。
