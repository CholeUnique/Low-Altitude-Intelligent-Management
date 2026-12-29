# 技术栈与配置

版本的权威来源分别是 [package.json](../package.json) 声明范围和 [package-lock.json](../package-lock.json) 解析树。完整逐项版本与导入证据见 [自动依赖表](source-inventory.md#直接依赖声明与解析版本)，下表只解释职责，避免维护第二份完整版本表。当前没有找到可证明当年选型动机的决策材料；“实际用途”不等于“历史选型原因”。

| 技术 | 声明 → 锁定版本（主要项） | 当前职责/使用位置 | 配置与选型依据 |
| --- | --- | --- | --- |
| Vue / TypeScript | `^3.5.21` → `3.5.42`；`~5.8.3` → `5.8.3` | SFC `script setup`、Composition API；`src/main.ts` | `tsconfig.app.json` strict、noUnused；历史原因未记录 |
| Vite / plugin-vue | `^7.1.4` → `7.3.6`；插件版本见索引 | 开发服务、Vue 编译、资源构建 | `vite.config.ts`；开发5173，preview38081，`@/` alias |
| Vue Router | `^4.5.1` → `4.6.4` | history 路由、守卫、URL 上下文 | `src/router/index.ts`，静态声明，无 `addRoute` 发现证据 |
| Pinia | `^3.0.3` → `3.0.4` | 四个共享 store | `src/main.ts`、`src/stores/`；没有独立持久化插件依赖 |
| Axios | `^1.11.0` → `1.20.0` | 统一 HTTP、业务响应解包、安全整数解析 | `src/api/client.ts`，个别外部资源走 fetch |
| Element Plus / icons | `^2.11.1` → `2.14.5`；icons 见索引 | 弹窗、输入、配置、图标等 | `App.vue` 中文 locale；两个 unplugin 在 Vite 内解析 Element Plus 自动导入 |
| Sass | 版本见索引 | SCSS 及全局系统样式 | `styles/index.scss`、`styles/system.scss`，非独立业务库 |
| Leaflet / 天地图 | Leaflet `^1.9.4` → `1.9.4` | 总览、专题、范围、轨迹、照片地图；天地图底图/逆地理 | 多个 Map 组件；`VITE_TIANDITU_TOKEN` 名称见开发指南 |
| ECharts | `^6.1.0` → `6.1.0` | `BusinessTrendChart`、`DomainProgressChart`、`TaskOverviewView` | Vite 图表独立 chunk，其他总览视觉也使用模板/CSS |
| Three.js | `^0.181.2` → `0.181.2` | `utils/drone-model-marker.ts` 地图无人机模型；`LandMeshModelView.vue` OSGB转GLB纹理预览；旧LAS实验保留 | 不能据此推定整个平台使用三维 GIS |
| proj4 / shpjs / @terraformer/arcgis | 见索引 | 坐标投影、Shapefile、ArcGIS/GeoJSON 互转 | `topic-upload.ts`、`map-service-layer.ts`、`location-coordinate.ts` 等 |
| geotiff / @mapbox/shp-write / jszip | 见索引 | 地理影像处理、绘制范围/复核结果导出 | `review-geotiff.ts`、`image-georeference.ts`、`map-drawing.ts` |
| jsencrypt | `^3.5.4` → `3.5.4` | 登录密码使用服务端公钥加密 | `utils/authCrypto.ts`；这里只记录现有功能，不评估密码学强度 |
| qrcode / @types/qrcode | 见索引 | 已声明，未发现业务静态导入 | 当前二维码入口调用 `api/facility.ts/getContentQrcode` 等；不能据依赖声称前端 qrcode 已使用 |
| Node 内置 assert / node:test、TypeScript API | 非单独测试框架依赖 | `scripts/*.test.mjs`：有纯函数执行、转译及源码结构检查 | 命令由 `package.json` 给出；未发现 ESLint/Prettier 配置、专用测试框架或仓库 CI workflow |
| Nginx | 无依赖版本声明 | 静态部署、SPA fallback、同源后端代理 | `deploy/nginx.conf` 是配置样例，实际服务器未核验 |

专项能力以源码为界：GIS 服务由 `api/map-service.ts` 返回配置后经 `utils/map-service-layer.ts` 处理；空间分析由后端 HTTP 任务与轮询完成；AI 算法目录有本地条目和未接入提示，不应写成已集成 AI 推理。没有发现 Cesium、Mapbox 渲染器或 WebSocket/SSE 客户端的实际使用证据。旧 README 中的未来扩展不属于当前技术栈。

Node 项目未声明 `engines` 或包管理器版本约束；锁文件为 npm lockfileVersion 3。运行环境要求应结合已锁定 Vite 的 `engines` 检查，不能凭依赖名称指定未经确认的历史开发版本。可复现安装与检查见 [开发指南](development-guide.md)。
