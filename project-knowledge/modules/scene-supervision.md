# 自然资源与农业场景

## 配置和实现边界

`workspace/config/registry.ts` 注册11个场景配置：forestry-enforcement、new-illegal-land-warning、existing-illegal-land-rectification、land-supply-inspection、land-reclamation、non-grain-monitoring、planting-subsidy、pond-archive、yangtze-fishing-ban、farmland-facilities、farmland-construction。场景码别名通过 `resolveWorkspaceSceneId` 归一；后端实时启用/负责人配置另在接口。每个配置中节点名称只证明导航定义，不能证明对应办理已上线。

自然资源专题从 Recognition 分发到用地总览/分析、SceneTaskMap、ForestryScope；农业一般专题和设施见其他模块。办理入口统一 `/workspace/:sceneId/:taskId?`。业务服务对象可观察为相关部门授权用户/节点办理人；执法制度、法律判断和各角色真实职责待业务确认。

## 核心链路：用地图斑生成任务

预警分析的 `LandRecognitionView.vue` 提供三维模型切换，当前默认是南京夫子庙两个OSGB纹理模型块，绘制/编辑仍返回二维。保留原GeoJSON，范围外图斑不移动；南京演示任务及转换限制见[OSGB测试](../../docs/osgb-model-preview.md)。此前溱湖实验保留追溯，不是当前模型。没有改动整改场景工作流。

`LandRecognitionView.vue/save` → `saveLandRecognition/updateLandRecognition` 保存专题对象及前后期影像 → 用户创建任务 → `createTask` → `land-recognition/createLandRecognitionTask` → `getLandRecognitionDetail` 核对场景/审核/几何 → `listTaskLinks/findTask` 从后端核验已有任务 → 已有有效范围则复用 → 否则 `land-supervision/createLandTask` 直接 POST `/v1/biz/task/create` → 同函数 POST `/v1/biz/task/geometry/upsert` 写真实范围及影像/来源属性 → `getLandTask` 读回 → 刷新图斑 taskId → 详情或工作台入口。这里没有调用治理API文件中同资源的 create/upsert 包装函数，修改时注意两处实现。

创建会话缓存按 dept/scene/requestId，内容变化或结果不确定会阻止盲目重建；已创建但范围失败时保留ID供重试补范围。关联多条任务、分页不完整、错场景、无有效面、已驳回均应停止。`LandRecognitionView/createTask` 限制整改来源：预警转接或上传已确认图斑，不能任意手工图斑变整改任务。

## 各场景定位

| 场景/功能 | 入口与实现 | 服务/状态 | 修改验证 |
| --- | --- | --- | --- |
| 用地预警/存量整改 | `LandSupervisionTopicView`、`LandRecognitionView`、`land-supervision/LandSupervisionWorkspace/LandWorkflowNodePanel` | `land-supervision` store、`LandTask`、topic/object、biz/task、workflow | `npm run test:land-supervision`；现场采集/审核/转整改细则以工作台规范为准 |
| 林业范围 | `ForestryScopeView/saveScope/load`、`api/forestry-scopes.ts` | FOREST_LAW_ENFORCE、SCOPE；绘制/上传/几何/勾选 | `npm run test:forestry-scopes`；范围显示与真实几何按需读取 |
| 林业办理 | `forestry/ForestryWorkflowPanel`、`utils/forestry-workflow.ts` | 新FOREST_LAW_ENFORCE_FLOW和兼容分支、后端实例 | `npm run test:workflow-display`、`scripts/forestry-workflow.test.mjs` |
| 复垦/供后监测 | `SceneTaskMapView`、`land-supply/SupplyMonitoringWorkspace` | `monitor.ts`、时间节点/补拉/暂停/照片；两个sceneCode各自隔离 | `npm run test:monitor-topics`；不能启动普通审批流 |
| 非粮化办理 | `non-grain/NonGrainWorkspace` 及审核/现场核查/整改/复核/结案面板 | `non-grain-workflow`、`task-workflow`、workbench-users | workflow-access、non-grain-*.test.mjs；历史节点只读 |
| 通用场景及普通供后兼容 | `BoundWorkflowNode`、`DefaultWorkflowPanel`、配置及 supply-workflow工具 | DEFAULT_FLOW/节点映射、共享面板/占位 | `scripts/default-workflow.test.mjs`、`monitor-scene-parity.test.mjs`；完整业务组合未全量核查 |
| 工程设施办理 | 专属 FarmlandFacilitiesWorkspace | 设施任务与流程 | 见 [设施模块](facilities.md) |

## 特别注意

- `getSharedWorkspaceConfig` 的注释仍描述共享五节点；实际宿主优先多种专属流程。不要把该注释写成全部场景统一五节点的事实。
- `land-supervision` store 的 `enableDemo` 是显式本地交互演示；切换上下文清空，真实 `assertLive` 要求 `VITE_LAND_SUPERVISION_ENABLED==='true'`。演示ID不能用于真实操作。
- `api/land-supervision.ts/actOnLandTask` 当前读取后抛“契约未提供”错误，属于保留兼容入口；专属节点面板通过 `submitLandWorkflowNode/submitWorkflowNode` 等真实路径处理，不能推断用地全部无法办理，也不能把该 helper 写为可用动作API。
- 上传 Shapefile 分组、坐标、转换和对象导入是多个阶段；前端范围边界校验不代替后端导入验证。现有需求/审计见 [用地专项](../../docs/land-supervision-backend.md) 和 [坐标问题](../../docs/shp-upload-coordinate-issue.md)，其中旧结论需重新核实。

改动需检查 sceneCode/sceneId、候选范围、当前实例、sourceTaskId/linkedTaskId、影像期次、几何与权限。预警转整改由后端创建与启动关联任务，必须读回 linkedTaskId 再报告成功；不要由前端再创建一份。小场景仅覆盖配置与分发，未声称全量业务验收。
