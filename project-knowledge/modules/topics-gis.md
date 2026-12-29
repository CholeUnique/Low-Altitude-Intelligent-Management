# 专题、地图服务与空间分析

## 本地三维模型测试

用地预警分析管理当前使用异步 `LandMeshModelView.vue` 显示南京夫子庙两个OSGB转换后的纹理GLB，原Leaflet二维影像保留。源EPSG:4549及SRSOrigin、离线转换/清单、边界与验证见[OSGB专项](../../docs/osgb-model-preview.md)。这不是全平台三维GIS或全景区LOD服务。上一轮LAS实验组件保留但不在默认页面入口；缺少图斑高程时只作平面边界标示。

## 入口与作用

从 `/recognition/topics?topic=...` 进入，要求专题菜单权限及自然资源/农业部门。`RecognitionCenterView` 将普通专题交给 `GeographicTopicsView.vue`；用地、林业、监测与设施另走专属页面，不能在普通专题内寻找全部业务。用户选择服务图层、行政区、属性和显示方式，上传/绘制范围并提交空间分析，输出图层、属性、统计和导出数据；行政区、面积和业务口径以服务字段和后端结果为准。

## 核心链路：已发布面图层对比

`GeographicTopicsView/loadData` → `map-service/listAnalysisMapServices(activeDeptId,topic.id)` → `readTopicLayerCatalog`（`utils/topic-layer-catalog.ts`，调用 `expandMapServiceSublayers/getMapServiceLayerMetadata`）→ layers目录/偏好 → Leaflet图层。

用户打开分析 → `TopicOverlayAnalysis.vue/finish` 校验两种不同可分析面图层、筛选与最小面积 → 无本机输入的difference调用 `spatial-analysis/analyzeSpatialOverlay` → `spatialPost('/v1/spatial/overlay')` → `utils/spatial-compare-task.ts/waitForSpatialCalculation` 查询status → `loadSpatialOverlayFeatures` 读取结果 → `display` 渲染/统计 → 成功时按分析类型更新摘要。UI亩与API平方米通过转换工具处理，不能混用。

输入含上传层时走 `compareSpatialGeometries` 或覆盖分区计算；不是将所有几何计算放在浏览器完成。范围覆盖、高标田/永农对比与行政区裁切有独立分支，本次只追踪关键入口，未全量审计每种组合。

## 规则与异常

- 服务可展示、可分析、主开关、部门授权不是同一维度；查 `api/map-service.ts` 的 `listEnabledMapServices/listAnalysisMapServices/isMapServiceEnabled` 及 `utils/topic-map-service.ts` 的专题匹配。
- 请求使用 job/version/signal 防止切换上下文污染，取消和清理地图句柄需联动。`SpatialRequestError` 给出权限/超时/网络解释，不把失败返回空几何当成功。
- 完整统计与过滤后输出图斑分别计量；分页图斑不必覆盖所有面积，不能从当前已加载矢量重新伪造完整统计。
- 本机 Shapefile 解析由 `TopicUploadedLayers`、`topic-shapefile.worker.ts`、`topic-upload.ts`；DBF编码、CRS、几何规模和有效面需校验。默认阈值在工具中，调用方可能覆盖，不能套用于所有上传。
- 本机上传层 IndexedDB 按 scope 保存；不是后端发布服务。自规局多步上传/转换/导入另走 `land-shp-upload.ts`，不能因为文件上传成功就认定已导入对象。

| 功能 | 定位 | 接口/状态与关联 | 验证入口 |
| --- | --- | --- | --- |
| 服务目录/图层渲染 | `GeographicTopicsView/loadData`、`map-service-layer.ts`、`topic-layer-catalog.ts` | MapServiceItem、layers/handles、专题偏好 | `npm run test:map-services` |
| 空间对比/覆盖 | `TopicOverlayAnalysis/finish/display`、`spatial-analysis.ts` | SpatialInput/OverlaySummary/Collection、后端任务 | `npm run test:spatial-analysis` |
| 行政区裁切/统计 | `region-clip.ts`、`region-clip-layer.ts`、`region-statistics.ts` | RegionClipRequest/Status、分页几何 | `npm run test:region-clip` |
| 上传/绘制/导出 | `TopicUploadedLayers`、`topic-upload.ts`、`map-drawing.ts` | UploadedTopicLayer、本机存储、Worker | `scripts/topic-upload-analysis.test.mjs`、`npm run test:map-drawing` |
| 属性/搜索/悬浮/图例 | Topic系列组件、`topic-feature-fields/topic-layer-search/topic-renderer` | 字段别名、过滤、样式状态 | 相关 topic-*.test.mjs，渲染效果需浏览器 |

修改关联：后台地图服务配置、部门权限、总览、任务影像、设施地图共享渲染；更改服务解析前搜索 `map-service-layer` 所有导入方。协议实现与接入经验引用 [地图服务接入](../../docs/map-service-integration.md)、[专题制图](../../docs/topic-map-cartography.md)、[专题属性核查](../../docs/topic-inspector-review-20261118.md)。这些专项中历史后端状态需重新验证。
