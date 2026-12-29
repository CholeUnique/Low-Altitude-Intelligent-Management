# 单位与场景总览

## 可观察流程

`/dashboard` 与 `/dashboard/:sceneId` 进入 `src/views/DashboardView.vue`，主菜单要求 `unit-overview`。页面按当前单位/部门显示任务、统计、场景、范围图层、直播预览和媒体概览；实际单位岗位及指标业务口径待业务确认。输入用户/部门上下文、场景和图层选择，输出可交互的地图与分区统计，并可进入任务/专题/作业入口。

## 核心链路：独立加载任务和统计

页面身份/部门 watch → `DashboardView/loadBusinessStatistics(resetExisting)` → 无部门时 `establishDepartmentContext` 初始化换签 → 并行 `getGovernanceTaskPage` 与 `business-statistics/getBusinessDashboardStatisticsResults` → 任务先独立提交 `currentUnitTasks`，经 `isTaskVisibleForOrganization` 过滤 → 五种统计 Promise.allSettled 各自写入 `statistics` → 派生场景与地图展示 → `loadTaskRanges` 按需几何、`loadLivePreview` 独立直播/素材。

所有结果提交前核对 `statisticsRequestVersion`；切换身份清上一单位展示，后台轮询不先清空成功数据。统计部分失败显示提示，不借 Mock 填补；任务首读失败显示空状态，后台刷新失败可保留最后有效数据。任务请求当前首页首批 pageSize=100，不能据此声称地图覆盖后端所有任务；该范围限制需随代码再次确认。

| 功能 | 实现定位 | 接口/状态 | 关联验证 |
| --- | --- | --- | --- |
| 单位统计 | `DashboardView/loadBusinessStatistics` | `BusinessStatisticsResults`、statistics | `npm run test:dashboard-loading` |
| 地图/边界/任务范围 | `DashboardMap.vue`、`DashboardView/loadTaskRanges` | 治理几何、地图服务、taskRanges | `scripts/dashboard-boundary.test.mjs`、`dashboard-layer-interactions.test.mjs` |
| 媒体和直播预览 | `DashboardView/loadLivePreview` | `patrol/getLiveStreams/getUavMediaSummary` | `npm run test:dashboard-media`；真实播放另需浏览器 |
| 场景/专题卡片 | 页面 activeScene 及 `DashboardTopicOverview.vue` | scene配置、`farmland-comparison` 汇总 | `scripts/dashboard-topics.test.mjs` |
| 趋势和进度视觉 | `BusinessTrendChart`、`DomainProgressChart`、Dashboard系列组件 | 统计数据/空值 | 图表/布局变化需页面验证，不能仅路径检查 |

依赖身份、治理任务、地图服务、无人机和高标田分析摘要。修改总览必须检查部门切换、异步版本、加载态与空/部分失败、图层勾选和视野保留、统计单位与来源。地图运动与叠加设计另见 [专项](../../docs/dashboard-motion-and-overlay.md)，其中历史验证结论不代表本次运行结果。
