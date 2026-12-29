# 架构与数据流

## 启动与页面承载

`index.html` 加载 `src/main.ts`。入口安装 `map-interaction`、两份全局样式、Pinia、router，注册 `OperationToast`、调用 `installMapTownshipLabels(pinia)` 后挂载 `App`。

`App.vue` 使用 `el-config-provider` 中文 locale：公开路由直接渲染，其余在 `BusinessLayout` 中渲染。`BusinessLayout` 根据 `hidePrimaryHeader` 控制 `PrimaryHeader`。router 没有嵌套 `children` 路由；TaskCenter 等 Layout 是页面内组合，专题页也是组件分发。不要用文件夹或视觉父子关系推断路由父子关系。

App 对直播页面保留单一原始路由节点，离开后最多保留30秒，避免移动 iframe 引发重新导航；账号、token、部门和直播权限变化会 `releaseLive`、`clearLiveCache` 并递增 generation。全局主题由公开页/工作台与组织品牌共同决定。

```mermaid
flowchart TD
  Main[main.ts] --> App[App.vue]
  Main --> Router[router/index.ts beforeEach]
  App --> Layout[BusinessLayout / PrimaryHeader]
  Layout --> View[views 页面与模块分发]
  View --> Panel[components / workspace-components]
  View --> Store[stores 四个 Pinia store]
  Panel --> API[api 业务请求与转换]
  Store --> API
  API --> Client[client.ts apiClient]
  Client --> Backend[外部后端 /api/v1]
  API --> Adapter[adapters / utils 数据转换]
  View --> GIS[map-service-layer / Leaflet]
  GIS --> Service[运行时 GIS 服务]
```

连线描述实际存在的依赖方向，不是强制架构分层：页面及业务面板常直接调用 API，转换有的在 API 文件内部完成。不能把 README 的 `View → API → Adapter` 理想描述成全项目统一约束。

## 四类关键数据流

1. **身份上下文**：`LoginView/submitReal` → `auth/loginWithPassword` → `user/setRealSession` → 个人信息与部门查询 → `switchDepartment` 换签 → `setDepartmentSession` → `ensureMenuPermissions` → router。后续页面以 `activeDeptId` 发请求。组织切换与后端换签是不同动作，修改时核查 `OrganizationSwitcher.vue`。
2. **服务数据到视图**：任务列表调用 `getGovernanceTaskPage`，内部过滤请求参数并规范化 DTO，页面投影当前办理状态；任务详情进一步读取几何、流程、图斑、媒体和日志，读失败有独立错误态。详情可见不等于可进入工作台。
3. **空间分析**：专题读取当前部门可用地图服务 → `readTopicLayerCatalog`/图层工具 → Leaflet；分析面板选择已发布或本机图层 → `analyzeSpatialOverlay` 或 `compareSpatialGeometries` → HTTP 提交/状态轮询 → 汇总、GeoJSON、分页 → 图层与统计。取消通过 signal 和任务轮询工具传递，不是全局请求重试。
4. **节点办理**：`WorkspaceView` 识别场景/任务 → 专属或通用面板 → `getTaskWorkflow` → 校验实际当前节点和候选 → 附件/表单提交 → `submitWorkflowNode` → 重读同任务流程 → 更新真实下一节点；监测任务另走 `monitor.ts`，不能强行启动审批流。

详尽的代表调用链、分支和检查点在 [模块索引](README.md#业务模块)。

## 边界与变更影响

预警分析三维测试采用Leaflet二维与异步Three.js画布切换；当前OSGB本地转GLB，按metadata投影和原点将业务GeoJSON转到同一局部米坐标，原几何不变。无图斑高程时只作平面边界围栏。静态模型包与业务后端分离，不新增store或替换全局地图引擎。详见[南京OSGB专项](../docs/osgb-model-preview.md)；旧LAS实验不再是默认入口。

| 边界 | 当前实现及维护要求 |
| --- | --- |
| 展示组织与后端部门 | `OrganizationId` 只有两个业务入口；真实部门 ID 来自接口，不能硬编码组织对应主键 |
| 外部 DTO 与界面模型 | `dasFly`、`governance-task`、`land-supervision-adapter` 有兼容映射；原始返回字段不是完整契约 |
| 通用组件与专属组件 | 筛选、分页、公共 header 等复用；设施表单、土地节点等保留在所属业务位置，先查导入方再提升公共层 |
| 场景与工作台节点 | `registry/resolveWorkspaceSceneId` 处理后端码与前端 ID；不同专属流程优先，不因共享配置而认定全部同一流程 |
| 当前处理与历史回看 | 后端实例 ID、实际办理人、提交时间分别展示；已完成节点只读，下一节点不能提前提交 |
| 短期页面状态与持久化 | 大量状态在页面 `ref/reactive`；只有四个 store。浏览器缓存按具体 scope 隔离，不是统一服务端缓存 |
| 外部实例生命周期 | Leaflet、ECharts、Three、播放器、Object URL、轮询、事件监听和 ResizeObserver 需要对应卸载/失效处理 |

工作台布局以 [现有规范](../docs/workbench-layout.md) 为权威，此文不复制尺寸等详细条款。架构选择历史未核实；未来新决定应记录真实背景与取舍后再建立 `decisions/`。
