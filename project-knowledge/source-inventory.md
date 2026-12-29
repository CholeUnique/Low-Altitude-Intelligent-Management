# 源码静态索引

由 [refresh-index.mjs](scripts/refresh-index.mjs) 生成，不读取环境值，不执行项目业务。人工语义覆盖见 [README](README.md)。

## 扫描范围

共 405 个 src 下 ts/vue/scss/css 文件，API 目录 35 个 TS 文件；辅助索引不表示全部逐行阅读。

| 范围 | 扫描文件数 |
| --- | --- |
| `src/views/` | 24 |
| `src/api/` | 35 |
| `src/stores/` | 4 |
| `src/composables/` | 6 |
| `src/workspace/config/` | 15 |
| `src/workspace-components/` | 77 |
| `src/components/` | 85 |
| `src/utils/` | 114 |
| `src/workers/` | 1 |

## 直接依赖：声明与解析版本

package.json 为声明范围，package-lock.json 为根安装位置解析版本；可再生成，升级后须同时更新技术栈解释。只检测静态文本导入，未命中不代表未通过类型、插件或传递依赖使用。package.json 命中只证明声明/脚本，不证明业务使用。选型历史未记录。

| 依赖 | 声明范围 | 根解析版本 | src 导入证据（最多四项） | 配置/声明命中 |
| --- | --- | --- | --- | --- |
| `@element-plus/icons-vue` | `^2.3.2` | `2.3.2` | [src/components/DashboardMap.vue](../src/components/DashboardMap.vue)<br>[src/components/FilterDateRange.vue](../src/components/FilterDateRange.vue)<br>[src/components/PanelCollapseToggle.vue](../src/components/PanelCollapseToggle.vue)<br>[src/components/RegionStepSelect.vue](../src/components/RegionStepSelect.vue)<br>另 25 处源码导入命中 | [package.json](../package.json) |
| `@mapbox/shp-write` | `^0.4.3` | `0.4.3` | [src/utils/map-drawing.ts](../src/utils/map-drawing.ts)<br>[src/utils/review-geotiff.ts](../src/utils/review-geotiff.ts) | [package.json](../package.json) |
| `@terraformer/arcgis` | `^2.2.2` | `2.2.2` | [src/utils/farmland-region-filter.ts](../src/utils/farmland-region-filter.ts)<br>[src/utils/map-service-layer.ts](../src/utils/map-service-layer.ts)<br>[src/utils/map-township-labels.ts](../src/utils/map-township-labels.ts)<br>[src/utils/region-clip-layer.ts](../src/utils/region-clip-layer.ts)<br>另 3 处源码导入命中 | [package.json](../package.json) |
| `@types/qrcode` | `^1.5.6` | `1.5.6` | 未检出直接源码导入；类型/构建工具另见配置 | [package.json](../package.json) |
| `axios` | `^1.11.0` | `1.20.0` | [src/api/client.ts](../src/api/client.ts) | [package.json](../package.json) |
| `echarts` | `^6.1.0` | `6.1.0` | [src/components/BusinessTrendChart.vue](../src/components/BusinessTrendChart.vue)<br>[src/components/DomainProgressChart.vue](../src/components/DomainProgressChart.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue) | [vite.config.ts](../vite.config.ts)、[package.json](../package.json) |
| `element-plus` | `^2.11.1` | `2.14.5` | [src/App.vue](../src/App.vue)<br>[src/components/FacilityNearbyPhoto.vue](../src/components/FacilityNearbyPhoto.vue)<br>[src/components/OperationToast.vue](../src/components/OperationToast.vue)<br>[src/components/RegionStepSelect.vue](../src/components/RegionStepSelect.vue)<br>另 7 处源码导入命中 | [package.json](../package.json) |
| `geotiff` | `^3.0.5` | `3.0.5` | [src/utils/image-georeference.ts](../src/utils/image-georeference.ts)<br>[src/utils/review-geotiff.ts](../src/utils/review-geotiff.ts) | [package.json](../package.json) |
| `jsencrypt` | `^3.5.4` | `3.5.4` | [src/utils/authCrypto.ts](../src/utils/authCrypto.ts) | [package.json](../package.json) |
| `jszip` | `^3.10.1` | `3.10.2` | [src/utils/map-drawing.ts](../src/utils/map-drawing.ts) | [package.json](../package.json) |
| `leaflet` | `^1.9.4` | `1.9.4` | [src/components/DashboardMap.vue](../src/components/DashboardMap.vue)<br>[src/components/FacilityLedgerMap.vue](../src/components/FacilityLedgerMap.vue)<br>[src/components/OverviewMapScale.vue](../src/components/OverviewMapScale.vue)<br>[src/components/TaskRangeMap.vue](../src/components/TaskRangeMap.vue)<br>另 30 处源码导入命中 | [vite.config.ts](../vite.config.ts)、[package.json](../package.json) |
| `pinia` | `^3.0.3` | `3.0.4` | [src/main.ts](../src/main.ts)<br>[src/stores/farmland-comparison.ts](../src/stores/farmland-comparison.ts)<br>[src/stores/geographic-topics.ts](../src/stores/geographic-topics.ts)<br>[src/stores/land-supervision.ts](../src/stores/land-supervision.ts)<br>另 2 处源码导入命中 | [package.json](../package.json) |
| `polygon-clipping` | `^0.15.7` | `0.15.7` | [src/utils/area-evolution.ts](../src/utils/area-evolution.ts)<br>[src/utils/imagery-boundary.ts](../src/utils/imagery-boundary.ts) | [package.json](../package.json) |
| `proj4` | `^2.22.0` | `2.22.0` | [src/utils/collection-photo-map.ts](../src/utils/collection-photo-map.ts)<br>[src/utils/georeferenced-model.ts](../src/utils/georeferenced-model.ts)<br>[src/utils/image-georeference.ts](../src/utils/image-georeference.ts)<br>[src/utils/land-shp-coordinate.ts](../src/utils/land-shp-coordinate.ts)<br>另 5 处源码导入命中 | [package.json](../package.json) |
| `qrcode` | `^1.5.4` | `1.5.4` | 未检出直接源码导入；类型/构建工具另见配置 | [package.json](../package.json) |
| `shpjs` | `^6.2.0` | `6.2.0` | [src/utils/topic-upload.ts](../src/utils/topic-upload.ts) | [package.json](../package.json) |
| `three` | `^0.181.2` | `0.181.2` | [src/components/land-supervision/LandMeshModelView.vue](../src/components/land-supervision/LandMeshModelView.vue)<br>[src/components/land-supervision/LandPointCloudView.vue](../src/components/land-supervision/LandPointCloudView.vue)<br>[src/utils/drone-model-marker.ts](../src/utils/drone-model-marker.ts) | [package.json](../package.json) |
| `vue` | `^3.5.21` | `3.5.42` | [src/App.vue](../src/App.vue)<br>[src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue)<br>[src/components/BusinessTrendChart.vue](../src/components/BusinessTrendChart.vue)<br>[src/components/ContinuousScrollList.vue](../src/components/ContinuousScrollList.vue)<br>另 165 处源码导入命中 | [vite.config.ts](../vite.config.ts)、[tsconfig.app.json](../tsconfig.app.json)、[package.json](../package.json) |
| `vue-router` | `^4.5.1` | `4.6.4` | [src/App.vue](../src/App.vue)<br>[src/components/DashboardTopicOverview.vue](../src/components/DashboardTopicOverview.vue)<br>[src/components/OrganizationSwitcher.vue](../src/components/OrganizationSwitcher.vue)<br>[src/components/PrimaryHeader.vue](../src/components/PrimaryHeader.vue)<br>另 30 处源码导入命中 | [package.json](../package.json) |
| `@types/leaflet` | `^1.9.20` | `1.9.22` | 未检出直接源码导入；类型/构建工具另见配置 | [package.json](../package.json) |
| `@types/node` | `^24.3.0` | `24.13.3` | 未检出直接源码导入；类型/构建工具另见配置 | [package.json](../package.json) |
| `@types/three` | `^0.181.0` | `0.181.0` | 未检出直接源码导入；类型/构建工具另见配置 | [package.json](../package.json) |
| `@vitejs/plugin-vue` | `^6.0.1` | `6.0.8` | 未检出直接源码导入；类型/构建工具另见配置 | [vite.config.ts](../vite.config.ts)、[package.json](../package.json) |
| `@vue/tsconfig` | `^0.8.1` | `0.8.1` | 未检出直接源码导入；类型/构建工具另见配置 | [tsconfig.app.json](../tsconfig.app.json)、[package.json](../package.json) |
| `sass` | `^1.92.0` | `1.104.0` | 未检出直接源码导入；类型/构建工具另见配置 | [package.json](../package.json) |
| `typescript` | `~5.8.3` | `5.8.3` | 未检出直接源码导入；类型/构建工具另见配置 | [package.json](../package.json) |
| `unplugin-auto-import` | `^20.0.0` | `20.3.0` | 未检出直接源码导入；类型/构建工具另见配置 | [vite.config.ts](../vite.config.ts)、[package.json](../package.json) |
| `unplugin-vue-components` | `^29.0.0` | `29.2.0` | 未检出直接源码导入；类型/构建工具另见配置 | [vite.config.ts](../vite.config.ts)、[package.json](../package.json) |
| `vite` | `^7.1.4` | `7.3.6` | 未检出直接源码导入；类型/构建工具另见配置 | [vite.config.ts](../vite.config.ts)、[tsconfig.node.json](../tsconfig.node.json)、[package.json](../package.json) |
| `vue-tsc` | `^3.0.6` | `3.3.11` | 未检出直接源码导入；类型/构建工具另见配置 | [package.json](../package.json) |

## npm 命令原文

发现命令不代表本次已执行。只在用户明确要求时运行 build。smoke:api 需要外部凭据，可能调用生成分享码等服务端操作，运行前阅读脚本。

| 命令 | package.json 脚本 |
| --- | --- |
| `npm run dev` | `vite` |
| `npm run build` | `vue-tsc -b && vite build` |
| `npm run type-check` | `vue-tsc --noEmit` |
| `npm run test:workflow-access` | `node scripts/workbench-users.test.mjs && node scripts/department-preference.test.mjs && node scripts/workspace-navigation.test.mjs && node scripts/task-workflow-state.test.mjs && node scripts/non-grain-navigation.test.mjs` |
| `npm run test:component-capabilities` | `node scripts/uav-component-capabilities.test.mjs && node scripts/live-cruise-pagination.test.mjs && node scripts/video-wall-fullscreen.test.mjs && node scripts/video-wall-iframe-reuse.test.mjs` |
| `npm run test:video-wall` | `node scripts/video-wall-fullscreen.test.mjs && node scripts/video-wall-iframe-reuse.test.mjs` |
| `npm run test:admin-delete-dialogs` | `node scripts/admin-delete-confirm-dialogs.test.mjs` |
| `npm run test:registration` | `node scripts/registration.test.mjs && node scripts/department-preference.test.mjs` |
| `npm run test:collection-pagination` | `node scripts/collection-media-pagination.test.mjs && node scripts/collection-photo-map.test.mjs && node scripts/collection-map-inventory.test.mjs && node scripts/collection-inventory.test.mjs && node scripts/video-projection-clock.test.mjs && node scripts/video-visual-motion.test.mjs && node scripts/video-ground-projection.test.mjs && node scripts/drone-model-marker.test.mjs` |
| `npm run test:video-telemetry` | `node scripts/video-telemetry.test.mjs && node scripts/telemetry-location.test.mjs && node scripts/telemetry-panel.test.mjs && node scripts/photo-location-placement.test.mjs && node scripts/srt-inspector.test.mjs && node scripts/collection-video-telemetry.test.mjs && node scripts/collection-map-controls.test.mjs && node scripts/imagery-overlay-groups.test.mjs && node scripts/map-layout-controls.test.mjs` |
| `npm run test:imagery-overlay-groups` | `node scripts/imagery-overlay-groups.test.mjs` |
| `npm run test:dashboard-media` | `node scripts/dashboard-media-summary.test.mjs` |
| `npm run test:dashboard-loading` | `node scripts/dashboard-loading.test.mjs && node scripts/dashboard-topics.test.mjs` |
| `npm run test:map-service-editor` | `node scripts/map-service-editor.test.mjs` |
| `npm run test:map-drawing` | `node scripts/map-drawing.test.mjs && node scripts/topic-drawing-load.test.mjs` |
| `npm run test:uav-review-media` | `node scripts/uav-review-media.test.mjs` |
| `npm run test:workspace-tools` | `node scripts/workspace-tools.test.mjs && node scripts/workflow-display.test.mjs && node scripts/panel-resize.test.mjs && node scripts/workbench-calendar.test.mjs` |
| `npm run test:workflow-display` | `node scripts/forestry-workflow.test.mjs && node scripts/workflow-display.test.mjs` |
| `npm run test:task-detail` | `node scripts/task-detail-readonly.test.mjs` |
| `npm run test:task-list` | `node scripts/task-list-department-filter.test.mjs && node scripts/task-list-delete.test.mjs` |
| `npm run test:scene-recognition` | `node scripts/scoped-topic-recognition.test.mjs && node scripts/scene-spot-delete.test.mjs && node scripts/task-review-delete.test.mjs && node scripts/spot-detail-layout.test.mjs && node scripts/delete-confirm-dialogs.test.mjs && node scripts/spot-panel-collapse.test.mjs` |
| `npm run test:spot-panel-collapse` | `node scripts/spot-panel-collapse.test.mjs` |
| `npm run test:spot-detail-layout` | `node scripts/spot-detail-layout.test.mjs` |
| `npm run test:operation-log` | `node scripts/operation-log-labels.test.mjs` |
| `npm run test:monitor-topics` | `node scripts/monitor-scene-parity.test.mjs && node scripts/monitor-scene-contract.test.mjs && node scripts/monitor-scene-filter.test.mjs && node scripts/reclamation-monitor-defaults.test.mjs && node scripts/reclamation-monitor-status.test.mjs && node scripts/supply-monitor-todo.test.mjs && node scripts/supply-topic-route.test.mjs && node scripts/scene-task-map.test.mjs && node scripts/monitor-range.test.mjs && node scripts/monitor-photos.test.mjs` |
| `npm run test:task-overview` | `node scripts/task-overview-filters.test.mjs` |
| `npm run test:forestry-scopes` | `node scripts/forestry-scopes.test.mjs && node scripts/land-shp-dialog.test.mjs && node scripts/forestry-scope-actions.test.mjs` |
| `npm run test:deployment` | `node scripts/deployment.test.mjs` |
| `npm run test:land-supervision` | `node scripts/land-supervision.test.mjs && node scripts/land-supervision-api.test.mjs && node scripts/land-recognition.test.mjs && node scripts/land-workflow-upload.test.mjs && node scripts/land-field-collection.test.mjs && node scripts/land-shp-coordinate.test.mjs && node scripts/land-topic-interaction.test.mjs && node scripts/land-workbench-context.test.mjs` |
| `npm run test:facility-workbench` | `node scripts/farmland-facility-workflow.test.mjs && node scripts/facility-task-details.test.mjs && node scripts/facility-workbench-context.test.mjs && node scripts/facility-workbench-form.test.mjs` |
| `npm run test:spatial-analysis` | `node scripts/spatial-compare-task.test.mjs && node scripts/spatial-analysis.test.mjs && node scripts/spatial-full-statistics.test.mjs && node scripts/topic-upload-analysis.test.mjs && node scripts/topic-compatibility.test.mjs && node scripts/feature-hover.test.mjs && node scripts/topic-area.test.mjs && node scripts/farmland-analysis.test.mjs && node scripts/farmland-region-comparison.test.mjs && node scripts/topic-layer-color.test.mjs && node scripts/topic-layer-search.test.mjs` |
| `npm run test:region-clip` | `node scripts/api-json-numbers.test.mjs && node scripts/region-clip.test.mjs && node scripts/region-clip-layer.test.mjs && node scripts/map-service-layer.test.mjs && node scripts/region-statistics.test.mjs && node scripts/farmland-region-filter.test.mjs && node scripts/topic-inspector-view.test.mjs` |
| `npm run test:map-services` | `node scripts/map-service-status.test.mjs && node scripts/map-service-access.test.mjs && node scripts/map-service-layer.test.mjs && node scripts/taizhou-forwarder.test.mjs && node scripts/dashboard-boundary.test.mjs && node scripts/dashboard-layer-interactions.test.mjs && node scripts/ogc-services.test.mjs && node scripts/matrix-tiles.test.mjs && node scripts/geographic-topic.test.mjs && node scripts/topic-map-service.test.mjs && node scripts/map-render-requests.test.mjs && node scripts/geographic-topics-store.test.mjs && node scripts/topic-feature-fields.test.mjs && node scripts/topic-layer-catalog.test.mjs && node scripts/map-measurement.test.mjs && node scripts/map-location.test.mjs` |
| `npm run smoke:api` | `node scripts/api-smoke.mjs` |
| `npm run preview` | `vite preview` |

## API 文件覆盖

请求点见 [api-reference](api-reference.md)；无直接请求点的聚合/辅助文件也列于此。

- [src/api/account-management.ts](../src/api/account-management.ts)
- [src/api/admin-resources.ts](../src/api/admin-resources.ts)
- [src/api/auth.ts](../src/api/auth.ts)
- [src/api/business-statistics.ts](../src/api/business-statistics.ts)
- [src/api/client.ts](../src/api/client.ts)
- [src/api/collection-media.ts](../src/api/collection-media.ts)
- [src/api/facility.ts](../src/api/facility.ts)
- [src/api/flight-review.ts](../src/api/flight-review.ts)
- [src/api/forestry-scopes.ts](../src/api/forestry-scopes.ts)
- [src/api/geocoding.ts](../src/api/geocoding.ts)
- [src/api/governance-result.ts](../src/api/governance-result.ts)
- [src/api/governance-task.ts](../src/api/governance-task.ts)
- [src/api/grid-dispatch-users.ts](../src/api/grid-dispatch-users.ts)
- [src/api/imagery.ts](../src/api/imagery.ts)
- [src/api/land-recognition.ts](../src/api/land-recognition.ts)
- [src/api/land-shp-upload.ts](../src/api/land-shp-upload.ts)
- [src/api/land-supervision.ts](../src/api/land-supervision.ts)
- [src/api/map-service.ts](../src/api/map-service.ts)
- [src/api/metadata.ts](../src/api/metadata.ts)
- [src/api/monitor.ts](../src/api/monitor.ts)
- [src/api/my-workflow-tasks.ts](../src/api/my-workflow-tasks.ts)
- [src/api/non-grain-assignment.ts](../src/api/non-grain-assignment.ts)
- [src/api/operation-log.ts](../src/api/operation-log.ts)
- [src/api/pagination.ts](../src/api/pagination.ts)
- [src/api/patrol.ts](../src/api/patrol.ts)
- [src/api/permission-management.ts](../src/api/permission-management.ts)
- [src/api/playback-address.ts](../src/api/playback-address.ts)
- [src/api/recognition-spot.ts](../src/api/recognition-spot.ts)
- [src/api/region-clip.ts](../src/api/region-clip.ts)
- [src/api/request-ticket.ts](../src/api/request-ticket.ts)
- [src/api/scene.ts](../src/api/scene.ts)
- [src/api/spatial-analysis.ts](../src/api/spatial-analysis.ts)
- [src/api/task-workflow.ts](../src/api/task-workflow.ts)
- [src/api/uav-media-match.ts](../src/api/uav-media-match.ts)
- [src/api/workbench-users.ts](../src/api/workbench-users.ts)
