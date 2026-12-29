# 工程设施、问题上报与核查

## 入口和操作

专题 `topic=HIGH_STANDARD_FACILITIES` 下 `view=overview/map/ledger` 分发总览、地图、台账；另有公开 `/facility-report?facilityId=...&ts=...&sign=...` 承接扫码上报。登录用户在台账查看/维护/上报，匿名扫码用户持 URL 凭据提交描述/照片；精确业务岗位及二维码有效期由业务/后端确认。输入设施筛选、几何、表单与问题照片，输出设施记录、统计、二维码和真实核查任务。

## 核心链路：台账上报生成任务

`EngineeringFacilityLedger/openReport` → `components/FacilityReportDialog.vue/submit` → `api/facility.ts/reportFacilityIssue` 将 `FacilityReportInput` 转 FormData → POST `/v1/biz/facility/report` → `FacilityReportResult(taskId,taskNo,...)` → 发 reported 更新台账 → `task-workflow/ensureFacilityWorkflowStarted` 查询流程，10501时补启动、10508兼容并发已启动 → 重读 → 显示已启动/无办理人/核验失败等信息 → `workflow-todos-changed` 刷新待办。

上报成功而流程核验失败时，UI保留成功结果并提示核查，不重复上报。服务端是否真的创建/启动等必须依实际响应和重读确认，前端注释不是后端实现证明。

匿名页 `FacilityReportView/submit` 共用 report API，但要求 facilityId/ts/sign 三者齐全，只提交上报并显示返回，不执行台账弹窗那套补启动；不能混写两条链路。描述非空且不超过1000字；错误码映射包括过期码、设施不存在、照片错误等，码的长期含义待目标契约确认。

## 定位表

| 功能 | 实现路径及符号 | 服务/状态 | 验证入口 |
| --- | --- | --- | --- |
| 台账分页与统计 | `EngineeringFacilityLedger/loadPage/loadContext`、`useFillPage` | getFacilityPage/Statistics/Types、page/applied筛选 | `scripts/facility-category.test.mjs`、`facility-detail-dialog.test.mjs` |
| 设施地图/总览 | `EngineeringFacilitiesOverview/Dashboard`、`FacilityLedgerMap` | geojson、region statistics、facility-navigation | `scripts/facility-ledger-map-link.test.mjs`、`facility-map-services.test.mjs` |
| 编辑/详情 | `FacilityEditDialog`、`FacilityDetailDialog` | facility API的add/update/delete、geometryJson/geometryType | `scripts/facility-detail-dialog.test.mjs`；历史导入测试引用了当前不存在的组件，见已知问题 |
| 签名二维码与导航码 | `FacilityQrcodeDialog`、`NavigationQrDialog` | getFacilityQrcode/getContentQrcode，PNG Blob | 上报和导航码用途不同；配置源见开发指南 |
| 上报/照片 | `FacilityReportDialog/FacilityReportView/FacilityReportPhotos` | report、report image/view、taskId | `scripts/facility-report-workflow.test.mjs`、`facility-report-upload.test.mjs` |
| 工作台 | `farmland-facilities/FarmlandFacilitiesWorkspace.vue/use-facility-context.ts` | GovernanceTaskDetail.facility/reportImages、Workflow | `npm run test:facility-workbench` |

设施任务详情可在任务授权范围内返回设施摘要，不要求办理人另有台账权限。位置优先任务几何，可回退真实设施几何；不能用演示坐标，工作台统一工具球。照片 POST Blob、PNG错误JSON、Object URL清理是关联检查点。

依赖地图服务、任务、流程、身份与公共上传/照片组件。修改设施状态/任务关联时同时核对台账、地图、扫码页、任务详情和工作台。历史接口缺口和状态问题保留 [facility-workbench-api-gaps.md](../../docs/facility-workbench-api-gaps.md)、[状态专项](../../docs/facility-bizstatus-not-persisted-issue.md)，不能据旧报告断言当前仍复现或已修复。

设施导入未在当前台账/地图入口及facility API中发现可核实的调用链。`scripts/facility-import-request.test.mjs` 仍引用已不存在的 src/components/FacilityImportDialog.vue（失效引用，故不建立源码链接）；本次未执行该历史测试，也不将其描述为当前可用验证或已实现导入能力。
