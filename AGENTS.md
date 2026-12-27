# 项目协作要求

新对话接手项目时，先阅读 [项目交接文档](docs/project-handover.md)，再按本次任务查看相关源码和专项文档。

## 项目任务固定入口

每个新任务、恢复丢失上下文或切换模块时，必须读取当前作用域规则，以及知识库 [README](project-knowledge/README.md)、[目录地图](project-knowledge/directory-map.md)、[项目概览](project-knowledge/overview.md)，执行 [project-context Skill](.agents/skills/project-context/SKILL.md)，按索引阅读相关详情并核对源码；涉及代码修改时执行 [project-development Skill](.agents/skills/project-development/SKILL.md)。同一任务已读且上下文仍在时无需每次工具调用重复加载，也不要求全库通读。

知识库缺失时按源码补建；文档过期先核实再修正；无法访问或验证时明确限制，不得声称已阅读/验证。Skill未被工具自动发现时，直接读取上述SKILL.md并执行；description不保证自动触发。规则接入状态见 [开发指南](project-knowledge/development-guide.md)。

## 项目任务完成条件

每轮迭代结束前检查技术栈/配置/命令，目录/入口/职责，页面/路由/导航，功能/业务规则/流程，接口/调用链/模型，状态/组件/跨模块依赖，以及已知问题/验证方法的变化。受影响知识库与代码同轮同步，修正文档正文与失效链接，不只追加日志；未同步不得称全部完成。确无知识变化时简要说明原因。知识库维护检查见 `node project-knowledge/scripts/check-docs.mjs`，静态检查不能证明业务正确或AI实际阅读。

## 开发与验证

- 仅在用户明确要求打包时运行 `npm run build` 或等价打包命令。平时按改动范围做针对性测试、静态检查或页面验证。
- 修改前查看工作区已有变更，保留与当前需求无关的代码和业务行为。
- 后端接口会变更。涉及接口时，核对目标环境的最新接口文档和前端调用，必要时核对脱敏响应。仓库快照和交接记录仅供追溯。无法核实时说明待确认项，避免将旧字段、枚举或地址视为长期约定。

## 界面一致性

- 常规页面的面板间距和外侧留白参考机队总览，复用 `--ui-panel-gap`（10px）。全幅地图保留画布尺寸，调整浮动面板位置。
- 顶部统计横条参考采集数据页，保留标题、数量及单位两行，复用 `--ui-metric-height`（77px）。
- 筛选栏参考采集数据页，去掉控件上方的小标题，保留可访问名称。允许不限条件的下拉框用“全部类型”等明确文案，并允许重新选择该项。编辑表单保留字段标签。

## 任务工作台

新增或修改任何任务工作台（含 `src/views/WorkspaceView.vue`、`src/workspace-components/**`、工作台配置）前，必须先读取 `docs/workbench-layout.md`。

所有工作台复用 `WorkbenchHeader.vue` 与由公共宿主挂载的单个 `WorkspaceToolBall.vue`。不得另建一套header、节点操作人时间提示或悬浮位置工具。具体尺寸、层级、坐标和导航规范见该文档。
