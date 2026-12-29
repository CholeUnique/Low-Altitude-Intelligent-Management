# 开发、验证与维护

## 环境与启动

依据 `package.json`、`package-lock.json`、`vite.config.ts`、`tsconfig*.json`、`deploy/nginx.conf`。仓库未声明 engines/packageManager；npm锁文件版本3。已安装 Vite 包元数据要求 Node `^20.19.0 || >=22.12.0`，这是当前工具依赖要求，不是已证明的项目历史运行版本。本次检查环境 Node `v22.14.0`、npm `11.4.1`。

| 命令 | 来源与作用 | 注意 |
| --- | --- | --- |
| `npm ci` | package-lock，按锁安装 | 需网络/依赖源，本次未执行，避免覆盖现有node_modules |
| `npm run dev` | package.json → vite | server host=true，默认5173；/api代理 |
| `npm run type-check` | vue-tsc --noEmit | 声明存在，不代表本次运行；业务修改按需要执行 |
| `npm run test:<name>` | [脚本全表](source-inventory.md#npm-命令原文) | 按模块选择，不能假设有 `npm test` 或全部测试入口 |
| `node --test scripts/algorithm-catalog.test.mjs` | 现有测试文件和交接说明 | 单项运行示例，需本地TypeScript依赖 |
| `npm run smoke:api` | scripts/api-smoke.mjs | 需要 SMOKE_PASS 和目标环境；会登录和请求分享码等，不为文档任务自动执行 |
| `npm run build` | vue-tsc -b && vite build | **仅用户明确要求打包才执行** |
| `npm run preview` | vite preview | 需已有dist，本地38081、strictPort及同源代理，不是生产服务 |
| `node project-knowledge/scripts/refresh-index.mjs` | 本库维护脚本 | 重新生成请求点/版本/脚本静态索引，不调用接口 |
| `node project-knowledge/scripts/check-docs.mjs` | 本库维护检查 | 本地链接、锚点、源码引用和索引覆盖；不验证业务语义或AI阅读 |

本次实际执行结果记录在 [change-log](change-log.md)，命令发现与执行结果不能混写。没有发现仓库CI workflow、ESLint或Prettier配置；Node脚本含源码断言、转译执行与部分浏览器辅助脚本，不能统称完整端到端测试。

## 环境变量（仅名称与用途）

未将 `.env*` 实际值纳入知识库；下表来自源码读取位置。Vite客户端变量是构建时暴露，`API_PROXY_TARGET` 仅由服务配置读取。修改环境后需按运行方式重启开发服务或在授权下重新构建，不能期待所有值动态生效。

| 名称 | 用途/读取位置 | 必需性与兜底 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | client.ts/baseURL | 可选，默认 `/api`；绝对值会影响代理/跨域 |
| `API_PROXY_TARGET` | vite.config.ts/loadEnv | 可选，有源码兜底；目标环境必须另行确认；生产Nginx不读取此变量 |
| `VITE_USE_MOCK` | client.ts/isMockMode | 可选；true/false优先；不重新开放Mock身份登录 |
| `VITE_TIANDITU_TOKEN` | 多个地图/逆地理组件 | 天地图相关能力需有效配置；不得记录真实token |
| `VITE_DAS_FLY_EMBED` | RouteFlightPlanPanel/useDasFlyEmbed | 缺省启用，显式false关闭对应嵌入分支 |
| `VITE_DAS_FLY_LIVE_EMBED_URL` | patrol/shareEmbedUrl | 可选，分享码模板/查询参数，源码有兜底 |
| `VITE_PUBLIC_APP_URL` | facility.ts | 可选，二维码前端基础地址；需手机可达 |
| `VITE_FACILITY_REPORT_URL` | facility.ts/resolveFacilityReportUrl | 可选，覆盖完整上报页；未配置按站点/源码兜底 |
| `VITE_JIULONG_ARCGIS_BASE_URL` | jiulong-arcgis-layers.ts | 可选，专项服务地址覆盖 |
| `VITE_LAND_SUPERVISION_ENABLED` | land-supervision.ts | true 才开启真实用地监管封装；演示独立 |
| `BASE_URL` | router/index.ts | Vite内建值，来自base配置，不是业务自定义开关 |
| `SMOKE_BASE_URL`、`SMOKE_USER`、`SMOKE_PASS` | scripts/api-smoke.mjs/process.env | smoke专用；密码必需，其他有兜底；不写账号/密码值 |

## 推荐修改位置与关联核查

先执行两个项目Skill：定位边界、读实际调用链再修改。页面放 `views` 并检查 router/菜单；业务组件保留所属模块；跨页可复用组件放 `components` 但先查已有实现。API放资源对应文件、使用 `apiClient`；共享状态确有跨页需求才新增store；校验/转换优先领域utils；工作台先读 [统一规范](../docs/workbench-layout.md)。

界面遵循根规则：面板留白/间距复用 `--ui-panel-gap=10px`，指标条复用 `--ui-metric-height=77px`，筛选栏无控件上方小标题但保留可访问名称，“全部类型”可重新选择，编辑表单有标签。`system.scss` 对组件样式有全局覆盖，检查计算样式而非只改单处 scoped CSS。

异步改动核查请求失效、signal、账号/部门范围、重复提交和所有实例清理；公共能力用 `rg` 搜索导入和模板调用方。测试按改动范围选择 [模块中的验证入口](README.md#业务模块)，有行为变化同时检查正常和直接异常分支；低影响文档改动无需机械新增业务测试。

## 排查导航

| 症状 | 优先检查 | 本次证据边界 |
| --- | --- | --- |
| 登录后无数据/无菜单 | 换签是否成功、activeDeptId、permissionsError、Network实际base/代理 | 从 submitReal、ensureMenuPermissions 和页面watch确认有这些分支，现网未复现 |
| 同接口类型不符/ID错乱 | client响应已解包、16位ID处理、normalize函数、接口最新schema | `api-json-numbers.test.mjs` 是现有验证入口 |
| 专题为空 | 部门、special-analysis权限、scene启用、topic别名与完整query | 目录过滤与路由双重控制，不能直接补Mock |
| 工作台不可进入 | 查看权限≠办理权限、myTaskWorkState、监测任务归属、系统管理员特殊限制 | 看router、useTaskWorkbenchAccess和模块实际状态 |
| 上报后流程未核实 | report结果taskId、flow/detail、10501/10508、弹窗提示 | 禁止为核验失败重复上报；匿名页与台账链路不同 |
| 图层位置错误/照片无定位 | CRS/坐标顺序、源几何、SRT、地图服务可用性 | 不填猜测点，空间显示/导航转换各自核查 |
| 视频播放失败 | 实际选中的原始/本机/转码地址、响应格式、跨域/过期、解码、地图绘制 | [视频专项](../docs/video-telemetry.md) 为历史经验，当前环境另验证 |
| 面板间距异常 | 外层padding、grid gap、子margin和全局样式覆盖 | 规则有依据；具体页面仍需量测 |

## 部署边界

预警分析当前三维测试使用南京OSGB转换包，工具安装在忽略的release目录，准备命令、限制及清单见[OSGB测试](../docs/osgb-model-preview.md)。源模型只读；两个小测试GLB及manifest.json共约2.08MB随仓库提交，合并时不可漏掉public/models/fuzimiao中的这三个文件。检查运行 `node scripts/osgb-model.test.mjs`，可传原Data目录比对源坐标和JPEG；资源缺失会失败。旧LAS测试文档保留追溯；依旧仅明确要求时才打包。

`deploy/nginx.conf` 展示 dist 静态目录、/api 转发、SPA fallback、512m上传上限及长超时。Vite preview仅用于本地已有产物；真实服务器路径、TLS、端口、后端版本和访问控制未在本次验证。README 的旧部署段落是历史信息，不能用来认定目标环境。部署或接口联调先核对用户指定环境，不进行未经请求的发布。

## 每轮知识维护

规则接入：根 `AGENTS.md` 是本项目规则权威；本轮会话由用户提供了该规则入口。`.cursor/rules/project-knowledge.mdc` 沿用现有MDC/frontmatter机制，`alwaysApply: true` 只负责引用；原 `.cursor/rules/workbench-layout.mdc` 继续按作用域生效，不修改其条款。两个Skills位于 `.agents/skills/<name>/SKILL.md`，有标准name/description frontmatter，路径以项目根为准。本次验证了文件与格式，没有验证Codex/Cursor在新会话中的重新扫描或实际自动调用；当前会话初始Skill目录也未包含这两份新文件。宿主未发现时按AGENTS直接读取并执行SKILL.md，可显式指定文件或在宿主发现后使用 `$project-context` / `$project-development`。description不保证触发，Markdown不构成技术访问控制。

按 [project-development](../.agents/skills/project-development/SKILL.md) 的变更类型矩阵更新正文：目录/导航/模块/请求/模型/状态/依赖/验证/已知问题；必要时重生成两个索引，运行检查，复核 `git diff`。新增模块同步README索引；移除实现同时清失效链接；只改变更日志不算同步完成。没有真实决定不创建空ADR，没有知识变化说明原因。记录通过/失败/未执行/环境受阻，不能将静态链接检查称为功能验收。
