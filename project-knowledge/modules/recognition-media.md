# 采集成果、研判与算法目录

## 入口与作用

`RecognitionCenterView.vue` 在 `/recognition/:tab` 分发任务研判、算法、专题和采集数据；独立 `/data-results` 与 `/algorithms` 保留。用户检索采集成果、预览/下载照片视频、检查位置、人工上传图斑及进入后续治理。具体审核岗位待业务确认。

spots 子模式默认 flight（AI线索发现），scene 为场景异常，task-review 为核查任务研判。AI 名称和算法卡片不表示推理已接通；`FlightTaskReviewPanel/openAiRecognition/showAiUnavailable` 保留未开放提示，`AlgorithmRepositoryView.vue` 使用 `src/mocks/algorithm-catalog.ts`，新增为待接入提示。

## 核心链路：成果分页与预览

用户筛选/切部门 → `workspace-components/spot-identification/FlightTaskReviewPanel.vue/loadData` → `api/flight-review.ts/getFlightReviewResultPage` → POST `/v1/uav/flight-plan/result/page` → plans、resultTotal 等状态 → `rows/pageRows` → `openDetail/loadDetailPage` → `/v1/uav/flight-task/media/page` → detailMedia → `initializePreview` → 照片本机/原始/缩略图候选，视频 `prepareTranscodedVideo` → `SharedVideoPlayer`。函数签名见 [请求索引](../api-reference.md#flight-review)。

加载版本、分页缓存、当前素材ID和预览错误分别维护。媒体缺失、解码不支持、超时、图片失败有明确状态；Object URL、定时器、请求与播放器卸载要清理。服务端页数/总数与页面自动高度联动，不能改成只截取第一页然后本地翻页。

## 采集地图、定位与图斑

`DataResultsView.vue` 使用 `collection-media.ts` 的聚合/媒体接口、`patrol` 任务/汇总和 collection 组件；位置索引与地图视窗请求有不同边界，详见 [缓存](../data-and-state.md)。视频转码状态经 HTTP轮询，SRT及视频遥测辅助定位/投影；不是测绘级姿态保证。视频技术细节保留 [video-telemetry.md](../../docs/video-telemetry.md) 为专项来源。

通用图斑在 `SpotIdentificationPanel`、`GeneralSpotReviewPanel`、`SpotUploadDialog`、`ManualSpotCreatePanel` 与 `recognition-spot.ts`；用地专题图斑另经 `LandRecognitionView/land-recognition.ts`，避免把两种对象服务混用。核验边界编辑、审核状态、部门、关联任务、影像期次再创建任务；关键创建结果要来自服务端。

| 功能 | 实现定位 | 接口/状态与关联 | 验证入口 |
| --- | --- | --- | --- |
| 成果分页/详情 | `FlightTaskReviewPanel/loadData/loadDetailPage`、`flight-review.ts` | plans/resultTotal/detailMedia，用户部门 | `scripts/flight-review-result-page.test.mjs`、`flight-review-loading.test.mjs` |
| 采集数据地图 | `DataResultsView`、`CollectionPhotoMap/CollectionVideoProjection` | media clusters/page、inventory/pager | `npm run test:collection-pagination` |
| 视频/SRT/转码 | `SharedVideoPlayer`、`video-transcode.ts`、`video-telemetry.ts` | 本机/原始/转码地址、AbortSignal | `npm run test:video-telemetry`、`scripts/video-transcode.test.mjs` |
| 图斑创建/审核 | `SpotIdentificationPanel`、`recognition-spot.ts` | 图斑状态、几何、任务关联 | `npm run test:scene-recognition`；真实写入本次未验证 |
| 算法目录 | `AlgorithmRepositoryView`、`algorithm-catalog.ts` | 本地目录、筛选类别 | `node --test scripts/algorithm-catalog.test.mjs` |

改动检查：跨页共用播放器、地图、分页、位置与导航二维码；不同账号/部门缓存隔离；原始与转码地址选择、过期URL；本机图斑与服务端图斑差异；正常空页和明确失败。不得由依赖或UI标题补写算法服务已完成。
