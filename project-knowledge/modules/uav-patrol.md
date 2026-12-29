# 飞行作业与公共巡查

## 服务与入口

作业页面供获授权用户查看机队、需求工单、航线、计划和直播回放；是否承担真实飞控操作取决于嵌入供应商组件及后端授权，不能只据按钮宣称已验证执行。主要入口 `/uav-tasks/:tab`，公共页 `/patrol/route-plan`、`/patrol/live`；分发和权限见 [导航](../routes-and-navigation.md)。

`src/views/UavTasksView.vue/syncRoutePanel` 将 route 的 `action=create/edit/cockpit` 交给 `RouteFlightPlanPanel`；plan 调 `openFlightPlanCreate`，schedule 显示日历；没有 plan 自动改写 URL 到 route 的逻辑。机队和工单有独立业务面板。

## 核心链路：开放组件

航线子菜单 → `UavTasksView/selectRouteMenuAction/syncRoutePanel` → `RouteFlightPlanPanel/openWaylineCreate/openWaylineEdit/openCockpit/openFlightPlanCreate` → 必要时选择航线/飞行任务 → `loadDasFlyComponentUrl` → `api/patrol.ts/getUavComponentUrl(type,target)` → POST `/v1/uav/component/url` → 校验返回非空字符串 → 面板 iframe 承载第三方页面。

`WAYLINE_EDIT` 要求有效 waylineId；`COCKPIT/TRAJECTORY_PLAYBACK` 要求 flightTaskId。组件类型能力与下拉选项由 `utils/uav-component-capabilities.ts` 等辅助。第三方内部状态、交互成功及权限不由此链路静态证明；前端不会据成功取得 URL 宣称飞行已执行。

## 直播与设备数据

`GlobalLiveCruisePanel/loadOverview/loadLive` → `patrol/getLiveStreams` → 设备分页 → 在线设备 → child_json 子机 SN/离线回退机巢画面 → `cachedLiveShare/getLiveShareCode` → `toDeviceLiveStream` → playUrl 或 embedUrl → 单份直播墙。Promise.allSettled 允许单设备失败，在线设备不等于有可播放流。

分享码缓存按 token+部门，App监听身份变更清缓存并销毁保留页。离开直播墙最多保留30秒，不能替换为移动 iframe 的 KeepAlive 而忽略重载行为。播放协议标签不意味着项目自带所有协议解码 SDK。状态、轨迹和采集媒体各自经 HTTP API 或嵌入页获取；供应商内部通信未知。

| 功能 | 源码与关键符号 | 服务/状态 | 验证入口 |
| --- | --- | --- | --- |
| 设备/子机总览 | `fleet-overview/FleetOverviewPanel.vue`、`patrol/getUavDeviceOptions/parseDeviceChildren` | 设备、告警、统计、选中状态 | `scripts/fleet-device-selection.test.mjs`、`fleet-device-children.test.mjs` |
| 航线/座舱/计划起飞 | `route-flight-plan/RouteFlightPlanPanel.vue` | component URL、`adapters/dasFly.ts` | `npm run test:component-capabilities`；界面与外部组件需实际浏览器 |
| 飞行日历 | `flight-plan/FlightPlanCalendarPanel.vue`、`utils/flight-calendar.ts` | `patrol/getFlightPlans/getFlightPlanDetail` | `scripts/flight-calendar.test.mjs` |
| 监控回放 | `GlobalLiveCruisePanel`、`App/releaseLive` | 直播、任务列表、轨迹组件 | `npm run test:video-wall`、`scripts/live-retention.test.mjs` |
| 需求工单 | `request-ticket/RequestTicketPanel.vue` | `api/request-ticket.ts`，含 Mock分支 | 检查新增/编辑输入与请求转换；本次未执行真实工单写入 |

修改关联：`patrol.ts` 与 `dasFly.ts` 规范化、App直播保留、UavTasks菜单、公共巡查页、Dashboard直播、媒体采集使用方。避免把治理任务 ID、飞行任务 ID、计划 ID 和设备SN互换。媒体流后续见 [采集研判](recognition-media.md)。
