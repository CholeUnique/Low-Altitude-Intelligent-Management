# 源码请求点索引

由 [refresh-index.mjs](scripts/refresh-index.mjs) 从当前工作区生成；手工解读在 [接口总览](api-catalog.md) 和模块文档。

范围：扫描 src 下 TS/Vue 顶层函数与函数变量中的 apiClient、spatialPost、fetch 请求点（含嵌套回调），覆盖 API 目录和可识别的外部媒体/GIS请求；顶层非函数初始化或其他别名客户端可能遗漏。business-statistics 的 read 包装单列。函数签名保留前端类型，不构成后端 schema。GET第二参数是Axios配置，POST第二/第三参数分别是请求体/配置，fetch第二参数为RequestInit；表中保留原表达式以供核查。动态变量、返回转换、Mock 条件和 catch 仍需核对源码。未展示无直接传输请求的聚合函数及全部跨层调用；地址中的模板表达式不是实际 URL。默认 apiClient 地址前缀为 /api；fetch 和外部 URL 不适用该前缀。HTTP 错误默认透传，全局业务/401 处理见接口总览；此表不能证明每个页面异常分支已审计。

## account-management

源码：[src/api/account-management.ts](../src/api/account-management.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `updateMyInfo` | `POST` `/v1/user/info/update` | `input: UpdateMyInfoInput` | `input` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `changeMyPassword` | `POST` `/v1/user/password` | `input: { deptId?: string; oldPassword: string; newPassword: string }` | `input` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `getUserPage` | `POST` `/v1/user/page` | `query: UserPageQuery` | `withoutEmptyFilter(query as Record<string, unknown>)` | `UserPage` | [src/components/PermissionManagementPanel.vue](../src/components/PermissionManagementPanel.vue)<br>[src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue)<br>[src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `getDeptUserPage` | `POST` `/v1/user/dept/page` | `query: { deptId: string; pageNum?: number; pageSize?: number; keyword?: string; includeChild?: boolean }` | `{ ...query, pageSize: Math.min(query.pageSize &#124;&#124; 100, 100) }` | `{ records: UserOption[]; total: number; pageNum?: number; pageSize?: number }` | [src/api/grid-dispatch-users.ts](../src/api/grid-dispatch-users.ts)<br>[src/api/non-grain-assignment.ts](../src/api/non-grain-assignment.ts)<br>[src/views/TaskListsView.vue](../src/views/TaskListsView.vue) |
| `getUserDetail` | `POST` `/v1/user/detail` | `id: string, deptId?: string` | `{ id, deptId }` | `CurrentUser` | [src/components/PermissionManagementPanel.vue](../src/components/PermissionManagementPanel.vue)<br>[src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `addUser` | `POST` `/v1/user/add` | `input: UserCreateInput` | `input` | `CurrentUser` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `updateUser` | `POST` `/v1/user/update` | `input: UserUpdateInput` | `input` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `setUserDepartmentAdmin` | `POST` `/v1/user/dept-admin/set` | `input: { deptId: string; userId: string; flag: 0 &#124; 1 }` | `input` | `CurrentUser` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `updateUserStatus` | `POST` `/v1/user/status` | `id: string, status: number, deptId?: string` | `{ id, status, deptId }` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `resetUserPassword` | `POST` `/v1/user/password/reset` | `id: string, newPassword: string, deptId?: string` | `{ id, newPassword, deptId }` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `deleteUser` | `POST` `/v1/user/delete` | `id: string, deptId?: string` | `{ id, deptId }` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `getDepartmentList` | `POST` `/v1/dept/list` | `query: DepartmentQuery = {}` | `withoutEmptyFilter(query as Record<string, unknown>)` | `DepartmentInfo[]` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue)<br>[src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue)<br>[src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue)<br>[src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue)<br>[src/views/TaskListsView.vue](../src/views/TaskListsView.vue) |
| `getDepartmentDetail` | `POST` `/v1/dept/detail` | `id: string, deptId?: string` | `{ id, deptId }` | `DepartmentInfo` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `addDepartment` | `POST` `/v1/dept/add` | `input: DepartmentInput` | `input` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `updateDepartment` | `POST` `/v1/dept/update` | `input: DepartmentUpdateInput` | `input` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `updateDepartmentStatus` | `POST` `/v1/dept/status` | `id: string, status: number, deptId?: string` | `{ id, status, deptId }` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |
| `deleteDepartment` | `POST` `/v1/dept/delete` | `id: string, deptId?: string` | `{ id, deptId }` | `void` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue) |

## admin-resources

源码：[src/api/admin-resources.ts](../src/api/admin-resources.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `adminResourcePage` | `POST` `scopeEndpoint + '/page'` | `kind: AdminResourceKind, input: { deptId: string; pageNum: number; pageSize: number; keyword?: string; sceneCode?: string; taskStatus?: number; handleStatus?: number; deletedFilter?: number }` | `{ deptId, pageNum, pageSize, keyword, deletedFilter: deletedFilter ?? 0, topicCode: FORESTRY_TOPIC, objectType: 'SCOPE', }` | `{ records: ScopeResource[]; total: number }` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `adminResourcePage` | `POST` `&#96;${endpoint(kind)}/page&#96;` | `kind: AdminResourceKind, input: { deptId: string; pageNum: number; pageSize: number; keyword?: string; sceneCode?: string; taskStatus?: number; handleStatus?: number; deletedFilter?: number }` | `input` | `AdminResourcePage` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `adminResourceDetail` | `POST` `scopeEndpoint + '/detail'` | `kind: AdminResourceKind, id: string, deptId: string` | `{ id, deptId }` | `ScopeResource` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `adminResourceDetail` | `POST` `&#96;${endpoint(kind)}/detail&#96;` | `kind: AdminResourceKind, id: string, deptId: string` | `{ id, deptId }` | `AdminResource &#124; { task: AdminResource }` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `deleteAdminResource` | `POST` `&#96;${endpoint(kind)}/delete&#96;` | `kind: AdminResourceKind, id: string, deptId: string` | `{ id, deptId }` | `未显式声明，见响应转换` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue)<br>[src/views/TaskListsView.vue](../src/views/TaskListsView.vue)<br>[src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `batchDeleteAdminResources` | `POST` `scopeEndpoint + '/delete'` | `kind: AdminResourceKind, ids: Array<string &#124; number>, deptId: string` | `{ ids }` | `未显式声明，见响应转换` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `batchDeleteAdminResources` | `POST` `&#96;${endpoint(kind)}/batch-delete&#96;` | `kind: AdminResourceKind, ids: Array<string &#124; number>, deptId: string` | `{ deptId, ids }` | `未显式声明，见响应转换` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `purgeAdminResource` | `POST` `&#96;${endpoint(kind)}/purge&#96;` | `kind: AdminResourceKind, id: string, deptId: string` | `{ id, deptId }` | `未显式声明，见响应转换` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `updateAdminAbnormal` | `POST` `/v1/biz/abnormal/admin/update` | `input: { id: string &#124; number; deptId: string; title: string; description: string }` | `input` | `AdminResource` | [src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `batchPurgeAdminResources` | `POST` `&#96;${endpoint(kind)}/batch-purge&#96;` | `kind: AdminResourceKind, ids: Array<string &#124; number>, deptId: string` | `{ deptId, ids }` | `number` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `restoreAdminResource` | `POST` `&#96;${endpoint(kind)}/restore&#96;` | `kind: AdminResourceKind, id: string, deptId: string` | `{ id, deptId }` | `未显式声明，见响应转换` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `restoreAdminResource` | `POST` `scopeEndpoint + '/restore'` | `kind: AdminResourceKind, id: string, deptId: string` | `{ id, deptId }` | `未显式声明，见响应转换` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |
| `forceAdminTaskStatus` | `POST` `/v1/biz/task/admin/force-status` | `taskId: string, deptId: string, targetStatus: number, reason: string` | `{ taskId, deptId, targetStatus, reason }` | `未显式声明，见响应转换` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue) |

## auth

源码：[src/api/auth.ts](../src/api/auth.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `registerUser` | `POST` `/v1/user/register` | `input: { username: string password: string confirmPassword: string realName?: string phone?: string deptIdList: Array<{ deptId: string; deptRole?: string }> defaultDeptId: string }` | `input` | `CurrentUser` | [src/views/LoginView.vue](../src/views/LoginView.vue) |
| `getLoginPublicKey` | `POST` `/v1/user/login/public-key` | `无` | `{}` | `LoginPublicKey` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `loginWithPassword` | `POST` `/v1/user/login` | `username: string, password: string, deptId?: string` | `{ username, password: encryptedPassword, keyId: key.keyId, loginType: 'PASSWORD', deptId, }` | `LoginResult` | [src/views/LoginView.vue](../src/views/LoginView.vue) |
| `getCurrentUser` | `POST` `/v1/user/info` | `无` | `{}` | `CurrentUser` | [src/views/AccountManagementView.vue](../src/views/AccountManagementView.vue)<br>[src/views/LoginView.vue](../src/views/LoginView.vue) |
| `logoutFromServer` | `POST` `/v1/user/logout` | `无` | `{}` | `未显式声明，见响应转换` | [src/components/UserAccountMenu.vue](../src/components/UserAccountMenu.vue) |
| `getMyDepartments` | `POST` `/v1/user/dept/list` | `无` | `{}` | `UserDepartment[]` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue)<br>[src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue)<br>[src/components/OrganizationSwitcher.vue](../src/components/OrganizationSwitcher.vue)<br>[src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/LoginView.vue](../src/views/LoginView.vue)<br>[src/workspace-components/request-ticket/RequestTicketPanel.vue](../src/workspace-components/request-ticket/RequestTicketPanel.vue) |
| `getDepartmentOptions` | `POST` `/v1/dept/options` | `无` | `{}` | `RawDepartmentOption[]` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue)<br>[src/components/OrganizationSwitcher.vue](../src/components/OrganizationSwitcher.vue)<br>[src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/LoginView.vue](../src/views/LoginView.vue)<br>[src/workspace-components/request-ticket/RequestTicketPanel.vue](../src/workspace-components/request-ticket/RequestTicketPanel.vue)<br>[src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue) |
| `switchDepartment` | `POST` `/v1/user/dept/switch` | `targetDeptId?: string` | `{ targetDeptId, }` | `Omit<LoginResult, 'userInfo'>` | [src/components/OrganizationSwitcher.vue](../src/components/OrganizationSwitcher.vue)<br>[src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/LoginView.vue](../src/views/LoginView.vue) |

## business-statistics

源码：[src/api/business-statistics.ts](../src/api/business-statistics.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getCustomDepartmentStatistics` | `POST` `/v1/biz/statistics/custom-stat` | `deptId?: string` | `deptId ? { deptId } : {}` | `unknown` | [src/components/TopicStatisticsSummary.vue](../src/components/TopicStatisticsSummary.vue) |
| `getBusinessDashboardStatisticsResults` | `POST` `path` | `query: BusinessStatisticsQuery = {}` | `body` | `T` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue) |
| `getBusinessDashboardStatisticsResults` | `POST` `/v1/biz/statistics/overview` | `query: BusinessStatisticsQuery = {}` | `query` | `BusinessOverview` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue) |
| `getBusinessDashboardStatisticsResults` | `POST` `/v1/biz/statistics/scene-stat` | `query: BusinessStatisticsQuery = {}` | `query` | `BusinessSceneStat[]` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue) |
| `getBusinessDashboardStatisticsResults` | `POST` `/v1/biz/statistics/task-summary` | `query: BusinessStatisticsQuery = {}` | `query` | `BusinessTaskSummary` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue) |
| `getBusinessDashboardStatisticsResults` | `POST` `/v1/biz/statistics/abnormal-summary` | `query: BusinessStatisticsQuery = {}` | `query` | `BusinessAbnormalSummary` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue) |
| `getBusinessDashboardStatisticsResults` | `POST` `/v1/biz/statistics/trend` | `query: BusinessStatisticsQuery = {}` | `{ ...query, days: query.days ?? 7 }` | `BusinessTrend` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue) |
| `getBusinessAbnormalSummary` | `POST` `/v1/biz/statistics/abnormal-summary` | `query: BusinessStatisticsQuery` | `query` | `BusinessAbnormalSummary` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getBusinessDashboardStatistics` | `POST` `/v1/biz/statistics/overview` | `query: BusinessStatisticsQuery = {}` | `query` | `BusinessOverview` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getBusinessDashboardStatistics` | `POST` `/v1/biz/statistics/scene-stat` | `query: BusinessStatisticsQuery = {}` | `query` | `BusinessSceneStat[]` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getBusinessDashboardStatistics` | `POST` `/v1/biz/statistics/task-summary` | `query: BusinessStatisticsQuery = {}` | `query` | `BusinessTaskSummary` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getBusinessDashboardStatistics` | `POST` `/v1/biz/statistics/trend` | `query: BusinessStatisticsQuery = {}` | `trendQuery` | `BusinessTrend` | 未发现直接命名导入；需检查别名、封装与运行分支 |

## collection-media

源码：[src/api/collection-media.ts](../src/api/collection-media.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getMediaClusters` | `POST` `/v1/uav/media/map/clusters` | `query: MediaFilter & MediaViewport, signal: AbortSignal` | `query`<br>选项 `{ signal, timeout: 30000 }` | `ClusterResult` | [src/views/DataResultsView.vue](../src/views/DataResultsView.vue) |
| `readPage`（内部） | `POST` `/v1/uav/media/page` | `query: MediaPageQuery, signal: AbortSignal` | `query`<br>选项 `{ signal }` | `RawPage` | 内部函数；在同文件追踪上层导出 |

## facility

源码：[src/api/facility.ts](../src/api/facility.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getFacilityPage` | `POST` `/v1/biz/facility/page` | `query: FacilityQuery` | `query` | `FacilityPage` | [src/views/EngineeringFacilitiesDashboard.vue](../src/views/EngineeringFacilitiesDashboard.vue)<br>[src/views/EngineeringFacilitiesOverview.vue](../src/views/EngineeringFacilitiesOverview.vue)<br>[src/views/EngineeringFacilityLedger.vue](../src/views/EngineeringFacilityLedger.vue) |
| `getFacilityDetail` | `POST` `/v1/biz/facility/detail` | `deptId: string, id: string &#124; number` | `{ deptId, id }` | `FacilityRecord` | [src/components/FacilityDetailDialog.vue](../src/components/FacilityDetailDialog.vue)<br>[src/views/EngineeringFacilitiesOverview.vue](../src/views/EngineeringFacilitiesOverview.vue) |
| `getFacilityStatistics` | `POST` `/v1/biz/facility/statistics/overall` | `deptId: string` | `{ deptId }` | `FacilityStatistics` | [src/components/DashboardTopicOverview.vue](../src/components/DashboardTopicOverview.vue)<br>[src/views/EngineeringFacilitiesDashboard.vue](../src/views/EngineeringFacilitiesDashboard.vue)<br>[src/views/EngineeringFacilityLedger.vue](../src/views/EngineeringFacilityLedger.vue) |
| `getFacilityRegionStatistics` | `POST` `/v1/biz/facility/statistics/by-region` | `deptId: string` | `{ deptId }` | `FacilityRegionStat[]` | [src/views/EngineeringFacilitiesDashboard.vue](../src/views/EngineeringFacilitiesDashboard.vue) |
| `getFacilityTypes` | `POST` `/v1/biz/facility/type/options` | `无` | `{}` | `FacilityOption[]` | [src/views/EngineeringFacilityLedger.vue](../src/views/EngineeringFacilityLedger.vue) |
| `addFacility` | `POST` `/v1/biz/facility/add` | `input: FacilityFormInput` | `input` | `FacilityRecord` | [src/components/FacilityEditDialog.vue](../src/components/FacilityEditDialog.vue) |
| `updateFacility` | `POST` `/v1/biz/facility/update` | `input: FacilityFormInput & { id: string &#124; number }` | `input` | `void` | [src/components/FacilityEditDialog.vue](../src/components/FacilityEditDialog.vue) |
| `deleteFacility` | `POST` `/v1/biz/facility/delete` | `deptId: string, id: string &#124; number` | `{ deptId, id }` | `void` | [src/views/EngineeringFacilityLedger.vue](../src/views/EngineeringFacilityLedger.vue) |
| `reportFacilityIssue` | `POST` `/v1/biz/facility/report` | `input: FacilityReportInput` | `form` | `FacilityReportResult` | [src/components/FacilityReportDialog.vue](../src/components/FacilityReportDialog.vue)<br>[src/views/FacilityReportView.vue](../src/views/FacilityReportView.vue) |
| `getFacilityReportImage` | `POST` `/v1/biz/facility/report/image/view` | `imageId: string &#124; number, deptId?: string` | `{ imageId, ...(deptId ? { deptId } : {}) }`<br>选项 `{ responseType: 'blob' }` | `Blob` | [src/components/FacilityReportImageGallery.vue](../src/components/FacilityReportImageGallery.vue) |
| `getFacilityQrcode` | `POST` `/v1/biz/facility/qrcode` | `query: FacilityQrcodeQuery` | `{ url: resolveFacilityReportUrl(), size: 360, ...query }`<br>选项 `{ responseType: 'blob' }` | `Blob` | [src/components/FacilityQrcodeDialog.vue](../src/components/FacilityQrcodeDialog.vue) |
| `getContentQrcode` | `POST` `/v1/biz/facility/qrcode/content` | `input: ContentQrcodeInput` | `{ size: 300, ...input }`<br>选项 `{ responseType: 'blob' }` | `Blob` | [src/workspace-components/spot-identification/NavigationQrDialog.vue](../src/workspace-components/spot-identification/NavigationQrDialog.vue) |
| `getFacilityGeoJson` | `POST` `/v1/biz/facility/geojson` | `query: { deptId: string; minLng?: number; minLat?: number; maxLng?: number; maxLat?: number; bizStatus?: string }` | `query` | `GeoJSON.FeatureCollection` | [src/components/FacilityLedgerMap.vue](../src/components/FacilityLedgerMap.vue)<br>[src/views/EngineeringFacilitiesOverview.vue](../src/views/EngineeringFacilitiesOverview.vue) |

## flight-review

源码：[src/api/flight-review.ts](../src/api/flight-review.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `generateFlightReviewSrt` | `POST` `/v1/uav/media/srt/generate` | `mediaId: string, deptId?: string` | `{ mediaId, deptId }` | `boolean` | [src/components/collection/CollectionVideoProjection.vue](../src/components/collection/CollectionVideoProjection.vue)<br>[src/workspace-components/spot-identification/SrtInfoDialog.vue](../src/workspace-components/spot-identification/SrtInfoDialog.vue)<br>[src/workspace-components/spot-identification/VideoTelemetryOverlay.vue](../src/workspace-components/spot-identification/VideoTelemetryOverlay.vue) |
| `getFlightPlanDevices` | `POST` `/v1/uav/flight-plan/devices` | `planIds: string[], deptId?: string` | `{ planIds: planIds.slice(i, i + 200), deptId }` | `RawRecord[]` | [src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getFlightReviewResultPage` | `POST` `/v1/uav/flight-plan/result/page` | `query: FlightReviewResultQuery` | `query` | `RawPage` | [src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getFlightReviewPlans` | `POST` `/v1/uav/flight-plan/page` | `deptId: string &#124; undefined, pageNum: number` | `{ deptId, pageNum, pageSize: 200 }` | `RawPage` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `recalculateFlightPlanRegion` | `POST` `/v1/uav/flight-plan/region/recalculate` | `id: string, deptId?: string` | `{ id, deptId }` | `string &#124; null` | [src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getRegionBoundaryStatus` | `POST` `/v1/uav/region-boundary/status` | `无` | `{}` | `Record<string, unknown>` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getFlightReviewPlanRegion` | `POST` `/v1/uav/flight-plan/detail` | `id: string, deptId?: string` | `{ id, deptId }` | `RawRecord` | [src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getFlightReviewTasks` | `POST` `/v1/uav/flight-task/page` | `deptId: string &#124; undefined, pageNum: number` | `{ deptId, pageNum, pageSize: 200 }` | `RawPage` | [src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getFlightReviewPlanMedia` | `POST` `/v1/uav/flight-task/media/page` | `query: { planId: string deptId?: string mediaType: 'PHOTO' &#124; 'VIDEO' pageNum: number pageSize: number }, signal: AbortSignal` | `query`<br>选项 `{ signal }` | `RawPage` | [src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getFlightReviewPlanMediaTotal` | `POST` `/v1/uav/flight-task/media/page` | `planId: string, deptId?: string` | `{ planId, pageNum: 1, pageSize: 1, deptId }` | `RawPage` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getFlightReviewMediaFile` | `GET` `flightReviewFileApiPath(localFileUrl)` | `localFileUrl: string, signal?: AbortSignal` | `{ responseType: 'blob', timeout: 60_000, signal, }` | `Blob` | [src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getFlightReviewVideoSrtFile` | `GET` `&#96;/v1/uav/media/srt/${encodeURIComponent(mediaId)}&#96;` | `mediaId: string, signal?: AbortSignal` | `{ responseType: 'blob', timeout: 20_000, signal, }` | `Blob` | [src/components/collection/CollectionVideoProjection.vue](../src/components/collection/CollectionVideoProjection.vue)<br>[src/workspace-components/spot-identification/SrtInfoDialog.vue](../src/workspace-components/spot-identification/SrtInfoDialog.vue)<br>[src/workspace-components/spot-identification/VideoTelemetryOverlay.vue](../src/workspace-components/spot-identification/VideoTelemetryOverlay.vue) |
| `getFlightReviewSrtFile` | `FETCH（选项见源码）` `url.href` | `media: FlightReviewMedia, signal?: AbortSignal` | `{ signal, credentials: 'omit', referrerPolicy: 'no-referrer' }` | `Promise<Blob>` | [src/workspace-components/spot-identification/VideoTelemetryOverlay.vue](../src/workspace-components/spot-identification/VideoTelemetryOverlay.vue) |

## forestry-scopes

源码：[src/api/forestry-scopes.ts](../src/api/forestry-scopes.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getForestryScope` | `POST` `/v1/biz/topic/object/detail` | `deptId:string, id:string` | `{deptId,id}` | `ForestryScope` | [src/views/ForestryScopeView.vue](../src/views/ForestryScopeView.vue) |
| `readCatalog`（内部） | `POST` `/v1/biz/topic/object/page` | `deptId: string, publish: (rows: ForestryScope[]) => void` | `{ deptId, topicCode: FORESTRY_TOPIC, objectType: 'SCOPE', pageNum, pageSize: 200, }` | `ScopePage` | 内部函数；在同文件追踪上层导出 |
| `readSnapshot`（内部） | `POST` `/v1/biz/topic/object/geojson` | `load: ScopeLoad, previous?: ScopeSnapshot` | `{ deptId: load.deptId, topicCode: FORESTRY_TOPIC, objectType: 'SCOPE', simplify: true, ...(knownVersion == null ? {} : { knownVersion: String(knownVersion) }), }` | `string &#124; (GeoMeta & { meta?: GeoMeta })` | 内部函数；在同文件追踪上层导出 |
| `drawForestryScope` | `POST` `/v1/biz/topic/object/draw` | `deptId: string, name: string, geometry: LandGeometry, remark: string` | `{ deptId, topicCode: FORESTRY_TOPIC, objectType: 'SCOPE', name: name.trim(), geometryGeojson: JSON.stringify(geometry), remark: remark.trim() &#124;&#124; undefined, }` | `ForestryScope` | [src/views/ForestryScopeView.vue](../src/views/ForestryScopeView.vue) |
| `deleteForestryScope` | `POST` `/v1/biz/topic/object/delete` | `deptId:string, id:string` | `{ids:[id]}` | `未显式声明，见响应转换` | [src/views/ForestryScopeView.vue](../src/views/ForestryScopeView.vue) |

## geocoding

源码：[src/api/geocoding.ts](../src/api/geocoding.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getTiandituAddress` | `FETCH（选项见源码）` `url.href` | `token: string, longitude: number, latitude: number, signal?: AbortSignal` | `{ signal: controller.signal, credentials: 'omit' }` | `Promise<string>` | [src/api/playback-address.ts](../src/api/playback-address.ts)<br>[src/composables/useSpotAddress.ts](../src/composables/useSpotAddress.ts)<br>[src/workspace-components/spot-identification/PhotoLocationOverlay.vue](../src/workspace-components/spot-identification/PhotoLocationOverlay.vue)<br>[src/workspace-components/spot-identification/VideoTelemetryOverlay.vue](../src/workspace-components/spot-identification/VideoTelemetryOverlay.vue) |

## governance-result

源码：[src/api/governance-result.ts](../src/api/governance-result.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getGovernanceResultPage` | `POST` `/v1/biz/result/page` | `query: GovernanceResultPageQuery` | `query` | `{ records?: BizResultDto[] total?: number &#124; string pageNum?: number pageSize?: number }` | [src/workspace-components/shared/use-backend-task.ts](../src/workspace-components/shared/use-backend-task.ts) |
| `getGovernanceResultDetail` | `POST` `/v1/biz/result/detail` | `resultId: string` | `{ id: resultId }` | `BizResultDto` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getTaskEvidenceImages` | `POST` `/v1/biz/result/image/list` | `bizTaskId: string, deptId?: string` | `{ bizTaskId, deptId, onlyWithLocation: false, }` | `BizImageDto[]` | [src/components/task-center/TaskLinkedMedia.vue](../src/components/task-center/TaskLinkedMedia.vue)<br>[src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue](../src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue)<br>[src/workspace-components/shared/use-backend-task.ts](../src/workspace-components/shared/use-backend-task.ts) |

## governance-task

源码：[src/api/governance-task.ts](../src/api/governance-task.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getGovernanceTaskPage` | `POST` `/v1/biz/task/page` | `query: GovernanceTaskPageQuery` | `request` | `{ records?: BizTaskDto[]; total?: number &#124; string; pageNum?: number; pageSize?: number }` | [src/api/my-workflow-tasks.ts](../src/api/my-workflow-tasks.ts)<br>[src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/RecognitionCenterView.vue](../src/views/RecognitionCenterView.vue)<br>[src/views/SceneTaskMapView.vue](../src/views/SceneTaskMapView.vue)<br>[src/views/TaskListsView.vue](../src/views/TaskListsView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue)<br>[src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue) |
| `getMyTodoTaskPage` | `POST` `/v1/biz/task/my-todo/page` | `query: { pageNum: number; pageSize: number; deptId?: string; taskStatus?: 0 &#124; 1 &#124; 2 }` | `query` | `{ records?: BizTaskDto[]; total?: number &#124; string; pageNum?: number; pageSize?: number }` | [src/api/my-workflow-tasks.ts](../src/api/my-workflow-tasks.ts) |
| `getGovernanceTaskOperateLogs` | `POST` `/v1/biz/task/operate-log` | `id: string, deptId?: string` | `{ id, deptId }` | `Array<Record<string, unknown>>` | [src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue)<br>[src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue](../src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue)<br>[src/workspace-components/land-supervision/LandSupervisionWorkspace.vue](../src/workspace-components/land-supervision/LandSupervisionWorkspace.vue)<br>[src/workspace-components/shared/use-backend-task.ts](../src/workspace-components/shared/use-backend-task.ts) |
| `createGovernanceTask` | `POST` `/v1/biz/task/create` | `input: GovernanceTaskCreateInput` | `input` | `BizTaskDto` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue) |
| `createTasksFromAbnormals` | `POST` `/v1/biz/task/abnormal/create` | `input: AbnormalTaskCreateInput` | `input` | `BizTaskDto[]` | [src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `upsertGovernanceTaskGeometry` | `POST` `/v1/biz/task/geometry/upsert` | `input: GovernanceTaskGeometryUpsertInput` | `input` | `Promise<void>` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue) |
| `bindGovernanceTaskMedia` | `POST` `/v1/biz/task/media/bind` | `input: GovernanceTaskMediaBindInput` | `input` | `Promise<void>` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue) |
| `unbindGovernanceTaskMedia` | `POST` `/v1/biz/task/media/unbind` | `input: GovernanceTaskMediaBindInput` | `input` | `Promise<void>` | [src/components/task-center/TaskLinkedMedia.vue](../src/components/task-center/TaskLinkedMedia.vue) |
| `setGovernanceTaskMediaCover` | `POST` `/v1/biz/task/media/set-cover` | `input: { deptId?: string bizTaskId: string mediaId: string }` | `input` | `Promise<void>` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue) |
| `updateGovernanceTask` | `POST` `/v1/biz/task/update` | `input: GovernanceTaskUpdateInput` | `input` | `Promise<void>` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue)<br>[src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `executeGovernanceTask` | `POST` `/v1/biz/task/execute` | `id: string, remark?: string, deptId?: string` | `{ id, deptId, remark: remark &#124;&#124; undefined }` | `Promise<void>` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `cancelGovernanceTask` | `POST` `/v1/biz/task/cancel` | `id: string, deptId?: string` | `{ id, deptId }` | `Promise<void>` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `deleteGovernanceTask` | `POST` `/v1/biz/task/delete` | `id: string, deptId?: string` | `{ id, deptId }` | `Promise<void>` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `finishGovernanceTask` | `POST` `/v1/biz/task/finish` | `id: string, deptId?: string` | `{ id, deptId }` | `Promise<void>` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getGovernanceTaskDetail` | `POST` `/v1/biz/task/detail` | `taskId: string` | `{ id: taskId }` | `BizTaskDetailDto` | [src/api/my-workflow-tasks.ts](../src/api/my-workflow-tasks.ts)<br>[src/composables/useTaskWorkbenchAccess.ts](../src/composables/useTaskWorkbenchAccess.ts)<br>[src/views/PatrolRoutePlanView.vue](../src/views/PatrolRoutePlanView.vue)<br>[src/views/SceneTaskMapView.vue](../src/views/SceneTaskMapView.vue)<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue)<br>[src/views/TaskListsView.vue](../src/views/TaskListsView.vue)<br>[src/views/WorkspaceView.vue](../src/views/WorkspaceView.vue)<br>[src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue](../src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue)<br>[src/workspace-components/shared/WorkspaceToolBall.vue](../src/workspace-components/shared/WorkspaceToolBall.vue)<br>[src/workspace-components/shared/use-backend-task.ts](../src/workspace-components/shared/use-backend-task.ts) |
| `getGovernanceTaskGeometry` | `POST` `/v1/biz/task/geometry/geojson` | `taskId: string, resultId?: string, includeAbnormalPoints = true, deptId?: string` | `{ bizTaskId: taskId, deptId, resultId, includeAbnormalPoints, }` | `unknown` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue)<br>[src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/SceneTaskMapView.vue](../src/views/SceneTaskMapView.vue)<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue)<br>[src/views/TaskListsView.vue](../src/views/TaskListsView.vue)<br>[src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue](../src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue)<br>[src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue)<br>[src/workspace-components/shared/WorkspaceToolBall.vue](../src/workspace-components/shared/WorkspaceToolBall.vue)<br>[src/workspace-components/shared/use-backend-task.ts](../src/workspace-components/shared/use-backend-task.ts) |
| `getTaskAbnormalPage` | `POST` `/v1/biz/task/abnormal/page` | `query: TaskAbnormalPageQuery` | `query` | `{ records?: BizAbnormalDto[] total?: number &#124; string pageNum?: number pageSize?: number }` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue)<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue)<br>[src/workspace-components/shared/use-backend-task.ts](../src/workspace-components/shared/use-backend-task.ts)<br>[src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |

## imagery

源码：[src/api/imagery.ts](../src/api/imagery.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `post`（内部） | `POST` `'/v1/imagery/'+path` | `path:string, body:object, signal?:AbortSignal, timeout=30000` | `body`<br>选项 `{signal,timeout}` | `T` | 内部函数；在同文件追踪上层导出 |

## land-recognition

源码：[src/api/land-recognition.ts](../src/api/land-recognition.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getLandRecognitionDetail` | `POST` `&#96;/v1/biz/topic/object/detail&#96;` | `query:{deptId?:string;id:string}` | `query` | `TopicObject` | [src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue) |
| `getLandRecognitionPage` | `POST` `&#96;/v1/biz/topic/object/page&#96;` | `query:{ deptId?:string;sceneCode:LandSceneCode;keyword?:string;pageNum:number;pageSize:number;allForStatus?:boolean }` | `{ deptId:query.deptId,topicCode:query.sceneCode,objectType:query.sceneCode==='ILLEGAL_LAND_EARLY_WARN'?'SUSPECT':'CONFIRMED', keyword:query.keyword,pageNum,pageSize, }` | `{records:TopicObject[];total:number}` | [src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue) |
| `saveLandRecognition` | `POST` `&#96;/v1/biz/topic/object/draw&#96;` | `input:RecognitionSpotAddInput & {abnormalTypeName?:string;regionIds?:string[];beforeImageId?:string;afterImageId?:string}` | `{deptId:input.deptId,topicCode:input.sceneCode, objectType:input.sceneCode==='ILLEGAL_LAND_EARLY_WARN'?'SUSPECT':'CONFIRMED',name:input.title,geometryGeojson:input.geometryGeojson, remark:JSON.stringify({landRecognition:{description:input.description,abnormalType:input.abnormalType,abnormalTypeName:input.abnormalTypeName,foundTime:input.foundTime,mapServiceIds:input.mapServiceIds,regionIds:input.regionIds,beforeImageId:input.beforeImageId,afterImageId:input.afterImageId}}), }` | `TopicObject` | [src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue) |
| `reviewLandRecognition` | `POST` `&#96;/v1/biz/topic/object/audit&#96;` | `deptId:string, scene:LandSceneCode, id:string` | `{deptId,id,pass:true,opinion:'人工判读通过，提交场景负责人后续核查。以工作台现场核查及负责人确认结论为准。'}` | `未显式声明，见响应转换` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `updateLandRecognition` | `POST` `&#96;/v1/biz/topic/object/update&#96;` | `input:RecognitionSpotAddInput & {id:string;version:number;rawRemark?:string;abnormalTypeName?:string;regionIds?:string[];beforeImageId?:string;afterImageId?:string}` | `{deptId:input.deptId,id:input.id,topicCode:input.sceneCode,name:input.title,geometryGeojson:input.geometryGeojson,remark:JSON.stringify(remark),version:input.version}` | `TopicObject` | [src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue) |
| `updateLandRecognitionInfo` | `POST` `&#96;/v1/biz/topic/object/update&#96;` | `input:{deptId?:string;id:string;sceneCode:LandSceneCode;version:number;rawRemark?:string;geometryGeojson:string;title:string;description:string}` | `{deptId:input.deptId,id:input.id,topicCode:input.sceneCode,name:input.title,geometryGeojson:input.geometryGeojson,remark:JSON.stringify(remark),version:input.version}` | `TopicObject` | [src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue) |
| `deleteUploadedLandObject` | `POST` `/v1/biz/topic/object/delete` | `deptId:string, scene:LandSceneCode, id:string` | `{ids:[id]}` | `未显式声明，见响应转换` | [src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue) |
| `listTaskLinks`（内部） | `POST` `/v1/biz/topic/task/page` | `deptId:string, scene:LandSceneCode` | `{deptId,sceneCode:scene,pageNum,pageSize:200}` | `{records:TaskLink[];total:number}` | 内部函数；在同文件追踪上层导出 |

## land-shp-upload

源码：[src/api/land-shp-upload.ts](../src/api/land-shp-upload.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `readDatasetImages` | `POST` `/v1/biz/upload/page` | `deptId:string, scene:LandShpSceneCode, id:string` | `{ deptId,shareScope:'TOPIC',topicCode:scene,pageNum,pageSize:200, }` | `{records:LandUploadDataset[];total:number}` | [src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue) |
| `uploadLandShp` | `POST` `/v1/biz/upload/shp/upload` | `deptId:string, scene:LandShpSceneCode, files:File[], datasetName:string, images?:DatasetImages` | `form`<br>选项 `{timeout:120000}` | `LandUploadDataset` | [src/components/land-supervision/LandShpUploadDialog.vue](../src/components/land-supervision/LandShpUploadDialog.vue) |
| `importLandDataset` | `POST` `/v1/biz/topic/object/page` | `deptId:string, scene:LandShpSceneCode, datasetId:string, nameField?:string, purpose?:'SCOPE', images?:DatasetImages` | `{deptId,topicCode:scene,pageNum,pageSize:200}` | `{records:Array<{sourceDatasetId?:string}>;total:number}` | [src/components/land-supervision/LandShpUploadDialog.vue](../src/components/land-supervision/LandShpUploadDialog.vue) |
| `importLandDataset` | `POST` `/v1/biz/topic/object/import-from-dataset` | `deptId:string, scene:LandShpSceneCode, datasetId:string, nameField?:string, purpose?:'SCOPE', images?:DatasetImages` | `{deptId,datasetId,topicCode:scene,objectType:landObjectType(scene,purpose),nameField:nameField&#124;&#124;undefined, ...(images && purpose!=='SCOPE' ? {beforeImageId:images.beforeImageId,afterImageId:images.afterImageId} : {})}`<br>选项 `{timeout:120000}` | `number` | [src/components/land-supervision/LandShpUploadDialog.vue](../src/components/land-supervision/LandShpUploadDialog.vue) |
| `savedLandDatasets` | `POST` `/v1/biz/upload/page` | `deptId:string, scene:LandShpSceneCode` | `{deptId,shareScope:'TOPIC',topicCode:scene,pageNum:1,pageSize:200}` | `{records:LandUploadDataset[];total:number}` | [src/components/land-supervision/LandShpUploadDialog.vue](../src/components/land-supervision/LandShpUploadDialog.vue) |
| `savedLandDatasets` | `POST` `/v1/biz/topic/object/page` | `deptId:string, scene:LandShpSceneCode` | `{deptId,topicCode:scene,pageNum:1,pageSize:200}` | `{records:Array<{sourceDatasetId?:string}>}` | [src/components/land-supervision/LandShpUploadDialog.vue](../src/components/land-supervision/LandShpUploadDialog.vue) |
| `deleteLandDataset` | `POST` `/v1/biz/upload/delete` | `datasetId:string` | `{ids:[datasetId]}` | `未显式声明，见响应转换` | [src/components/land-supervision/LandShpUploadDialog.vue](../src/components/land-supervision/LandShpUploadDialog.vue) |
| `verifyLandDatasetPlacement` | `POST` `/v1/biz/topic/object/page` | `deptId:string, scene:LandShpSceneCode, datasetId:string, featureCount:number, expected?:ReturnType<typeof geometryLocation>, purpose?:'SCOPE'` | `{deptId,topicCode:scene,objectType:landObjectType(scene,purpose),pageNum,pageSize:200}` | `{records:Array<{id:string;sourceDatasetId?:string;lng?:number;lat?:number}>;total:number}` | [src/components/land-supervision/LandShpUploadDialog.vue](../src/components/land-supervision/LandShpUploadDialog.vue) |
| `verifyLandDatasetPlacement` | `POST` `/v1/biz/topic/object/detail` | `deptId:string, scene:LandShpSceneCode, datasetId:string, featureCount:number, expected?:ReturnType<typeof geometryLocation>, purpose?:'SCOPE'` | `{deptId,id:records[0]!.id}` | `{geometryJson?:string}` | [src/components/land-supervision/LandShpUploadDialog.vue](../src/components/land-supervision/LandShpUploadDialog.vue) |

## land-supervision

源码：[src/api/land-supervision.ts](../src/api/land-supervision.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `listLandObjects` | `POST` `&#96;/v1/biz/topic/object/geojson&#96;` | `deptId: string, sceneCode: LandSceneCode` | `{ deptId, topicCode: sceneCode }` | `Promise<LandTopicObject[]>` | `src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）` |
| `drawLandObject` | `POST` `&#96;/v1/biz/topic/object/draw&#96;` | `deptId: string, sceneCode: LandSceneCode, name: string, geometry: LandTaskCreate['geometry'], remark?: string` | `{ deptId, topicCode: sceneCode, objectType: sceneCode === 'ILLEGAL_LAND_EARLY_WARN' ? 'SUSPECT' : 'CONFIRMED', name, geometryGeojson: JSON.stringify(geometry), remark }` | `未显式声明，见响应转换` | `src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）` |
| `auditLandObject` | `POST` `&#96;/v1/biz/topic/object/audit&#96;` | `deptId: string, id: string, pass: boolean, opinion?: string` | `{ deptId, id, pass, opinion }` | `未显式声明，见响应转换` | `src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）` |
| `taskGeometry`（内部） | `POST` `/v1/biz/task/geometry/geojson` | `deptId: string, taskId: string` | `{ deptId, bizTaskId: taskId, includeAbnormalPoints: false }` | `未显式声明，见响应转换` | 内部函数；在同文件追踪上层导出 |
| `listAllLandTaskRanges` | `POST` `&#96;/v1/biz/topic/task/page&#96;` | `deptId:string, sceneCode:LandSceneCode` | `{deptId,sceneCode,pageNum,pageSize:100}` | `{records:LandTaskDto[];total:number}` | `src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）`<br>[src/views/LandSupervisionTopicView.vue](../src/views/LandSupervisionTopicView.vue) |
| `listLandTasks` | `POST` `&#96;/v1/biz/topic/task/page&#96;` | `query: { deptId: string; sceneCode: LandSceneCode; regionIds: string[]; keyword: string; stage?: string; pageNum: number; pageSize: number }` | `{ deptId, sceneCode, keyword:keyword &#124;&#124; undefined, taskStatus:query.stage ? Number(query.stage) : undefined, pageNum, pageSize }` | `{records:LandTaskDto[];total:number;pageNum:number;pageSize:number}` | `src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）` |
| `listLandTasks` | `POST` `/v1/biz/statistics/scene-stat` | `query: { deptId: string; sceneCode: LandSceneCode; regionIds: string[]; keyword: string; stage?: string; pageNum: number; pageSize: number }` | `{ deptId, sceneCode }` | `Array<LandTopicStatisticsDto & {taskCount?:number;taskStatusCounts?:Array<{status:number;count:number}>}>` | `src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）` |
| `getLandTask` | `POST` `/v1/biz/task/detail` | `deptId: string, taskId: string, userId?: string` | `{deptId,id:taskId}` | `{task:LandTaskDto}` | [src/api/land-recognition.ts](../src/api/land-recognition.ts)<br>`src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）`<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue) |
| `getLandTask` | `POST` `/v1/biz/task/detail` | `deptId: string, taskId: string, userId?: string` | `{deptId,id:task.sourceTaskId}` | `{task:LandTaskDto}` | [src/api/land-recognition.ts](../src/api/land-recognition.ts)<br>`src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）`<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue) |
| `getLandTask` | `POST` `&#96;/v1/biz/topic/object/detail&#96;` | `deptId: string, taskId: string, userId?: string` | `{deptId,id:String(sourceId)}` | `SourceObject` | [src/api/land-recognition.ts](../src/api/land-recognition.ts)<br>`src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）`<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue) |
| `getLandTask` | `POST` `&#96;/v1/biz/topic/object/detail&#96;` | `deptId: string, taskId: string, userId?: string` | `{deptId,id:String(originId)}` | `SourceObject` | [src/api/land-recognition.ts](../src/api/land-recognition.ts)<br>`src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）`<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue) |
| `createLandTask` | `POST` `/v1/biz/task/create` | `deptId: string, input: LandTaskCreate, existingTaskId?:string` | `{deptId,sceneCode:input.sceneCode,name:input.name,description:input.description,priority:input.priority,refType:'NONE',executeMode:'MANUAL',mapServiceIds:[...new Set([input.beforeImageId,input.afterImageId].filter(Boolean))]}` | `LandTaskDto` | [src/api/land-recognition.ts](../src/api/land-recognition.ts)<br>`src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）` |
| `createLandTask` | `POST` `/v1/biz/task/geometry/upsert` | `deptId: string, input: LandTaskCreate, existingTaskId?:string` | `{deptId,bizTaskId:current.id,coordinateSystem:'EPSG:4326',geometryType:'POLYGON',rangeName:input.name,geometry:{type:'FeatureCollection',features:[{type:'Feature',geometry:input.geometry,properties:{landSupervision:{sourceObjectId:input.sourceObjectId,regionIds:input.regionIds,beforeImageId:input.beforeImageId,afterImageId:input.afterImageId,resultTypeCode:input.resultTypeCode}}}]}}` | `Promise<LandTask>` | [src/api/land-recognition.ts](../src/api/land-recognition.ts)<br>`src/stores/land-supervision.ts（命名空间引用，未证明此符号被调用）` |

## map-service

源码：[src/api/map-service.ts](../src/api/map-service.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getMapServiceRegionTree` | `POST` `/v1/map/service/region/tree` | `query: { deptId?: string &#124; number; dataType?: string; status?: 0 &#124; 1 } = {}` | `query` | `MapServiceRegionGroup[]` | [src/components/DashboardMap.vue](../src/components/DashboardMap.vue) |
| `getMapServiceTypeOptions` | `POST` `/v1/map/service/type/options` | `无` | `{}` | `MapServiceTypeOptions` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue)<br>[src/components/imagery/ImageryEditor.vue](../src/components/imagery/ImageryEditor.vue) |
| `listMapServices` | `POST` `/v1/map/service/list` | `query: MapServiceListQuery = {}` | `query` | `MapServiceItem[]` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue) |
| `getMapServiceDetail` | `POST` `/v1/map/service/detail` | `id: string &#124; number` | `{ id }` | `MapServiceItem` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue) |
| `addMapService` | `POST` `/v1/map/service/add` | `input: MapServiceCreateInput` | `input` | `MapServiceItem` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue) |
| `updateMapService` | `POST` `/v1/map/service/update` | `input: MapServiceUpdateInput` | `input` | `未显式声明，见响应转换` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue) |
| `deleteMapService` | `POST` `/v1/map/service/delete` | `id: string &#124; number` | `{ id }` | `未显式声明，见响应转换` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue) |
| `updateMapServiceStatus` | `POST` `/v1/map/service/status` | `id: string &#124; number, status: 0 &#124; 1` | `{ id, status }` | `未显式声明，见响应转换` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue) |
| `updateMapServiceMasterStatus` | `POST` `/v1/map/service/master/status` | `id: string &#124; number, status: 0 &#124; 1` | `{ id, status }` | `未显式声明，见响应转换` | [src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue) |
| `listEnabledMapServices` | `POST` `/v1/map/service/list` | `deptId?: string &#124; number, topicCode?: string` | `{ deptId, status: 1 }` | `MapServiceItem[]` | [src/api/playback-address.ts](../src/api/playback-address.ts)<br>[src/components/DashboardMap.vue](../src/components/DashboardMap.vue)<br>[src/components/collection/CollectionBasemapControl.vue](../src/components/collection/CollectionBasemapControl.vue)<br>[src/utils/default-farmland-comparison.ts](../src/utils/default-farmland-comparison.ts)<br>[src/utils/map-township-labels.ts](../src/utils/map-township-labels.ts)<br>[src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue)<br>[src/views/LandSupervisionTopicView.vue](../src/views/LandSupervisionTopicView.vue)<br>[src/views/SceneTaskMapView.vue](../src/views/SceneTaskMapView.vue)<br>[src/workspace-components/land-supervision/LandSupervisionWorkspace.vue](../src/workspace-components/land-supervision/LandSupervisionWorkspace.vue)<br>[src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue) |

## metadata

源码：[src/api/metadata.ts](../src/api/metadata.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getMetadataTypes` | `POST` `/v1/metadata/type/list` | `query: { keyword?: string; status?: number &#124; '' } = {}` | `withoutEmpty(query)` | `MetadataType[]` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `getMetadataTypeDetail` | `POST` `/v1/metadata/type/detail` | `id: string` | `{ id }` | `MetadataType` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `addMetadataType` | `POST` `/v1/metadata/type/add` | `input: MetadataTypeInput` | `input` | `MetadataType` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `updateMetadataType` | `POST` `/v1/metadata/type/update` | `input: Partial<MetadataTypeInput> & { id: string }` | `input` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `updateMetadataTypeStatus` | `POST` `/v1/metadata/type/status` | `id: string, status: number` | `{ id, status }` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `deleteMetadataType` | `POST` `/v1/metadata/type/delete` | `id: string` | `{ id }` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `getMetadataItems` | `POST` `/v1/metadata/item/list` | `query: { typeCode: string; parentId?: string; keyword?: string; status?: number &#124; '' }` | `withoutEmpty(query)` | `MetadataItem[]` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `getMetadataTree` | `POST` `/v1/metadata/tree` | `typeCode: string, onlyEnable = false` | `{ typeCode, onlyEnable }` | `MetadataTreeNode[]` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `getMetadataOptions` | `POST` `/v1/metadata/options` | `typeCode: string` | `{ typeCode, onlyEnable: true }` | `MetadataOption[]` | [src/components/FacilityEditDialog.vue](../src/components/FacilityEditDialog.vue)<br>[src/components/MapServiceManagementPanel.vue](../src/components/MapServiceManagementPanel.vue)<br>[src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue)<br>[src/utils/map-service-periods.ts](../src/utils/map-service-periods.ts)<br>[src/workspace-components/non-grain/NonGrainArchivePanel.vue](../src/workspace-components/non-grain/NonGrainArchivePanel.vue)<br>[src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue](../src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue)<br>[src/workspace-components/non-grain/NonGrainInspectionPanel.vue](../src/workspace-components/non-grain/NonGrainInspectionPanel.vue)<br>[src/workspace-components/non-grain/NonGrainRectificationPanel.vue](../src/workspace-components/non-grain/NonGrainRectificationPanel.vue)<br>[src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getMetadataItemDetail` | `POST` `/v1/metadata/item/detail` | `id: string` | `{ id }` | `MetadataItem` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `addMetadataItem` | `POST` `/v1/metadata/item/add` | `input: MetadataItemInput` | `input` | `MetadataItem` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `updateMetadataItem` | `POST` `/v1/metadata/item/update` | `input: Pick<MetadataItemInput, 'code' &#124; 'name' &#124; 'sort' &#124; 'remark'> & { id: string }` | `input` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `updateMetadataItemStatus` | `POST` `/v1/metadata/item/status` | `id: string, status: number` | `{ id, status }` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `deleteMetadataItem` | `POST` `/v1/metadata/item/delete` | `id: string` | `{ id }` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `getSceneAbnormalTypes` | `POST` `/v1/metadata/abnormal-type/list` | `sceneCode: string` | `{ sceneCode }` | `SceneAbnormalTypeMeta` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `addSceneAbnormalType` | `POST` `/v1/metadata/abnormal-type/item/add` | `input: SceneAbnormalTypeInput` | `input` | `{ code: string; name: string }` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `updateSceneAbnormalType` | `POST` `/v1/metadata/abnormal-type/item/update` | `input: Pick<MetadataItemInput, 'name' &#124; 'sort' &#124; 'remark'> & { id: string }` | `input` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `updateSceneAbnormalTypeStatus` | `POST` `/v1/metadata/abnormal-type/item/status` | `id: string, status: number` | `{ id, status }` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |
| `deleteSceneAbnormalType` | `POST` `/v1/metadata/abnormal-type/item/delete` | `id: string` | `{ id }` | `void` | [src/components/MetadataManagementPanel.vue](../src/components/MetadataManagementPanel.vue) |

## monitor

源码：[src/api/monitor.ts](../src/api/monitor.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `monitorDetail` | `POST` `&#96;/v1/biz/monitor/task/detail/${encodeURIComponent(id)}&#96;` | `id: string` | `无` | `MonitorTask` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue)<br>[src/views/SceneTaskMapView.vue](../src/views/SceneTaskMapView.vue)<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue)<br>[src/views/TaskListsView.vue](../src/views/TaskListsView.vue)<br>[src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `monitorRange` | `POST` `/v1/biz/topic/object/detail` | `id: string &#124; number, deptId: string &#124; undefined, sceneCode: MonitorSceneCode` | `{ id, deptId }` | `{ id: string &#124; number; topicCode: string; objectType: string; geometryJson?: string; area?: number; name?: string }` | [src/views/SceneTaskMapView.vue](../src/views/SceneTaskMapView.vue)<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue)<br>[src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue) |
| `updateMonitorNodes` | `POST` `/v1/biz/monitor/task/update-nodes` | `taskId: string, nodes: Array<{ id?: string &#124; number; name: string; nodeTime: string }>` | `{ taskId, nodes }` | `未显式声明，见响应转换` | [src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue) |
| `setMonitorStatus` | `POST` `/v1/biz/monitor/task/status` | `id: string, action: 'PAUSE' &#124; 'RESUME'` | `{ ids: [id], action }` | `未显式声明，见响应转换` | [src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue) |
| `fetchMonitor` | `POST` `&#96;/v1/biz/monitor/task/${encodeURIComponent(id)}/fetch&#96;` | `id: string` | `无` | `未显式声明，见响应转换` | [src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue) |
| `deleteMonitor` | `POST` `/v1/biz/monitor/task/delete` | `id: string` | `{ ids: [id] }` | `未显式声明，见响应转换` | [src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue](../src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue) |
| `monitorPage` | `POST` `/v1/biz/monitor/task/page` | `pageNum: number, deptId?: string, sceneCode: MonitorSceneCode = 'LAND_RECLAMATION_SUPERVISE', pageSize = 20` | `{ pageNum, pageSize, deptId, sceneCode }` | `{ records: MonitorTask[]; total: number }` | [src/views/SceneTaskMapView.vue](../src/views/SceneTaskMapView.vue) |
| `monitorCreate` | `POST` `/v1/biz/monitor/task/create` | `input: { deptId?: string; sceneCode: MonitorSceneCode; name: string; topicObjectId: string &#124; number; nodes: Array<{ name: string; nodeTime: string }> }` | `input` | `未显式声明，见响应转换` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `monitorRanges` | `POST` `/v1/biz/topic/object/page` | `pageNum: number, deptId: string &#124; undefined, sceneCode: MonitorSceneCode` | `{ pageNum, pageSize: 200, deptId, topicCode: sceneCode, objectType: 'PLOT' }` | `{ records: Array<{ id: string &#124; number; name: string; objectNo?: string }>; total: number }` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `saveMonitorRange` | `POST` `/v1/biz/topic/object/draw` | `name: string, geometryGeojson: string, deptId: string &#124; undefined, sceneCode: MonitorSceneCode` | `{ name, geometryGeojson, deptId, topicCode: sceneCode, objectType: 'PLOT' }` | `{ id: string &#124; number }` | 未发现直接命名导入；需检查别名、封装与运行分支 |

## non-grain-assignment

源码：[src/api/non-grain-assignment.ts](../src/api/non-grain-assignment.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `assignNonGrainReview` | `POST` `/v1/workflow/start` | `bizTaskId: string, deptId: string, assigneeId: string` | `{ bizTaskId, deptId, assigneeId }` | `未显式声明，见响应转换` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue)<br>[src/utils/start-created-spot-task.ts](../src/utils/start-created-spot-task.ts) |
| `assignNonGrainReview` | `POST` `/v1/workflow/reassign` | `bizTaskId: string, deptId: string, assigneeId: string` | `{ nodeInstId: flow.currentNode.id, targetUserId: assigneeId }` | `未显式声明，见响应转换` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue)<br>[src/utils/start-created-spot-task.ts](../src/utils/start-created-spot-task.ts) |

## operation-log

源码：[src/api/operation-log.ts](../src/api/operation-log.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getOperationLogs` | `POST` `/v1/oper-log/page` | `query: OperationLogQuery` | `query` | `{ records: OperationLog[]; total: number }` | [src/components/OperationLogPanel.vue](../src/components/OperationLogPanel.vue) |

## patrol

源码：[src/api/patrol.ts](../src/api/patrol.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getUavComponentUrl` | `POST` `/v1/uav/component/url` | `type: UavOpenComponentType, target: UavComponentTarget = {}` | `request` | `unknown` | [src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue](../src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue)<br>[src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue](../src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue) |
| `getUavProjectOptions` | `POST` `/v1/uav/project/options` | `无` | `{}` | `Promise<PatrolProjectOption[]>` | [src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue](../src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue) |
| `getRoutes` | `POST` `/v1/uav/wayline/page` | `params: PageQuery = {}` | `params` | `未显式声明，见响应转换` | [src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue](../src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue)<br>[src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue](../src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue) |
| `getUavDeviceOptions` | `POST` `/v1/uav/device/page` | `无` | `{ pageNum: 1, pageSize: 200, }` | `{ records?: Array<Record<string, unknown>> }` | [src/workspace-components/fleet-overview/FleetOverviewPanel.vue](../src/workspace-components/fleet-overview/FleetOverviewPanel.vue)<br>[src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue](../src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue) |
| `getUavDeviceFlightStatistics` | `POST` `/v1/uav/device/statistics` | `sn: string` | `{ sn }` | `Array<Record<string, unknown>> &#124; null` | [src/workspace-components/fleet-overview/FleetOverviewPanel.vue](../src/workspace-components/fleet-overview/FleetOverviewPanel.vue) |
| `getUavDroneSummary` | `POST` `/v1/uav/device/drone-summary` | `sn: string` | `{ sn }` | `Array<Record<string, unknown>> &#124; null` | [src/workspace-components/fleet-overview/FleetOverviewPanel.vue](../src/workspace-components/fleet-overview/FleetOverviewPanel.vue) |
| `getUavDeviceState` | `POST` `/v1/uav/device/state` | `sn: string` | `{ sn }` | `Record<string, unknown> &#124; null` | [src/workspace-components/fleet-overview/FleetOverviewPanel.vue](../src/workspace-components/fleet-overview/FleetOverviewPanel.vue) |
| `getUavDeviceAlarms` | `POST` `/v1/uav/device/hms/page` | `sn: string` | `{ sn, pageNum: 1, pageSize: 200, }` | `{ records?: Array<Record<string, unknown>>; total?: number &#124; string }` | [src/workspace-components/fleet-overview/FleetOverviewPanel.vue](../src/workspace-components/fleet-overview/FleetOverviewPanel.vue) |
| `getUavFlightSummary` | `POST` `/v1/uav/statistics/flight-summary` | `无` | `{}` | `Record<string, unknown> &#124; null` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/workspace-components/fleet-overview/FleetOverviewPanel.vue](../src/workspace-components/fleet-overview/FleetOverviewPanel.vue) |
| `getUavMediaSummary` | `POST` `/v1/uav/statistics/media-summary` | `deptId?: string, filter?: Omit<MediaFilter, 'deptId'> & OptionalBounds, signal?: AbortSignal` | `{ ...filter, deptId }`<br>选项 `{ signal }` | `Record<string, unknown> &#124; null` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/views/DataResultsView.vue](../src/views/DataResultsView.vue)<br>[src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `getUavDeviceSummary` | `POST` `/v1/uav/statistics/device-summary` | `无` | `{}` | `Record<string, unknown> &#124; null` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/workspace-components/fleet-overview/FleetOverviewPanel.vue](../src/workspace-components/fleet-overview/FleetOverviewPanel.vue) |
| `getRouteDetail` | `POST` `/v1/uav/wayline/detail` | `id: string` | `{ id }` | `未显式声明，见响应转换` | [src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue](../src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue) |
| `getFlightPlans` | `POST` `/v1/uav/flight-plan/page` | `params: PageQuery = {}` | `params` | `未显式声明，见响应转换` | [src/workspace-components/flight-plan/FlightPlanCalendarPanel.vue](../src/workspace-components/flight-plan/FlightPlanCalendarPanel.vue)<br>[src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue](../src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue) |
| `getFlightPlanDetail` | `POST` `/v1/uav/flight-plan/detail` | `id: string` | `{ id }` | `未显式声明，见响应转换` | [src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue](../src/workspace-components/route-flight-plan/RouteFlightPlanPanel.vue) |
| `getProgressingFlight` | `POST` `/v1/uav/flight-task/progressing` | `无` | `{}` | `未显式声明，见响应转换` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getFlightTaskPage` | `POST` `/v1/uav/flight-task/page` | `params: PageQuery = {}` | `params` | `未显式声明，见响应转换` | [src/workspace-components/flight-plan/FlightPlanCalendarPanel.vue](../src/workspace-components/flight-plan/FlightPlanCalendarPanel.vue) |
| `getFlightTaskDetail` | `POST` `/v1/uav/flight-task/detail` | `id: string` | `{ id }` | `未显式声明，见响应转换` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getFlightTaskTrace` | `POST` `/v1/uav/flight-task/trace` | `flightTaskId: string` | `{ id: flightTaskId }` | `未显式声明，见响应转换` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getFlightTaskMedia` | `POST` `/v1/uav/flight-task/media/page` | `params: PageQuery, signal?: AbortSignal` | `params`<br>选项 `{ signal }` | `未显式声明，见响应转换` | [src/components/NewTaskDialog.vue](../src/components/NewTaskDialog.vue) |
| `getLiveStreams` | `POST` `/v1/uav/device/page` | `onReady?: (stream: LiveStream) => void` | `{ pageNum: 1, pageSize: 200, }` | `{ records?: Array<Record<string, unknown>> }` | [src/views/DashboardView.vue](../src/views/DashboardView.vue)<br>[src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue](../src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue) |
| `getLiveShareCode` | `POST` `/v1/uav/live/share-code` | `sn: string` | `{ sn }` | `未显式声明，见响应转换` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getStatisticsOverview` | `POST` `/v1/uav/statistics/overview` | `无` | `{}` | `未显式声明，见响应转换` | 未发现直接命名导入；需检查别名、封装与运行分支 |

## permission-management

源码：[src/api/permission-management.ts](../src/api/permission-management.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getPermissionMenuTree` | `POST` `/v1/perm/menu/list` | `无` | `无` | `PermissionMenuNode[]` | [src/components/PermissionManagementPanel.vue](../src/components/PermissionManagementPanel.vue) |
| `getUserDepartmentPermissions` | `POST` `/v1/perm/user/perm/list` | `userId?: string, deptId?: string` | `{ ...(userId ? { userId } : {}), ...(deptId ? { deptId } : {}), }` | `UserDepartmentPermission[]` | [src/components/PermissionManagementPanel.vue](../src/components/PermissionManagementPanel.vue)<br>[src/stores/user.ts](../src/stores/user.ts) |
| `saveUserDepartmentPermissions` | `POST` `/v1/perm/user/perm/save` | `input: UserPermissionMutation` | `input` | `void` | [src/components/PermissionManagementPanel.vue](../src/components/PermissionManagementPanel.vue) |
| `grantUserDepartmentPermissions` | `POST` `/v1/perm/user/perm/grant` | `input: UserPermissionMutation` | `input` | `void` | [src/components/PermissionManagementPanel.vue](../src/components/PermissionManagementPanel.vue) |
| `revokeUserDepartmentPermissions` | `POST` `/v1/perm/user/perm/revoke` | `input: UserPermissionMutation` | `input` | `void` | [src/components/PermissionManagementPanel.vue](../src/components/PermissionManagementPanel.vue) |

## recognition-spot

源码：[src/api/recognition-spot.ts](../src/api/recognition-spot.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `createReclamationSpot` | `POST` `/v1/biz/recognition/spot/reclamation/create` | `input: ReclamationSpotCreateInput` | `input` | `{ spotId?: string &#124; number; spotNo?: string; taskId?: string &#124; number }` | [src/workspace-components/spot-identification/ManualSpotCreatePanel.vue](../src/workspace-components/spot-identification/ManualSpotCreatePanel.vue) |
| `createMonitorForSpot` | `POST` `/v1/biz/recognition/spot/reclamation/monitor/create` | `deptId: string, abnormalId: string, nodes: ReclamationSpotCreateInput['nodes'], sceneCode: MonitorSceneCode` | `{ deptId, abnormalId, sceneCode, nodes, idempotencyKey: (sceneCode === 'LAND_SUPPLY_POST_SUPERVISE' ? 'supply-monitor-' : 'reclamation-monitor-') + abnormalId }` | `{ spotId?: string &#124; number; taskId?: string &#124; number }` | [src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `updateRecognitionSpotGeometry` | `POST` `/v1/biz/task/geometry/abnormal-update` | `input: { deptId?: string; abnormalId: string; geometry: GeoJSON.Polygon &#124; GeoJSON.MultiPolygon }` | `{ ...input, coordinateSystem: 'EPSG:4326' }` | `{ geojson: string; area?: number; abnormal?: { id: string &#124; number; lng?: number; lat?: number; area?: number; handleStatus?: number; updateTime?: string }; skippedTerminalTaskIds?: Array<string &#124; number> }` | [src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `getRecognitionSpotTypes` | `POST` `/v1/biz/recognition/spot/type/list` | `sceneCode: string` | `{ sceneCode }` | `RecognitionAbnormalTypeOption[]` | [src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue)<br>[src/workspace-components/spot-identification/ManualSpotCreatePanel.vue](../src/workspace-components/spot-identification/ManualSpotCreatePanel.vue)<br>[src/workspace-components/spot-identification/SpotUploadDialog.vue](../src/workspace-components/spot-identification/SpotUploadDialog.vue) |
| `addRecognitionSpot` | `POST` `/v1/biz/recognition/spot/add` | `input: RecognitionSpotAddInput` | `input` | `RecognitionSpotCreateResult` | [src/workspace-components/spot-identification/ManualSpotCreatePanel.vue](../src/workspace-components/spot-identification/ManualSpotCreatePanel.vue) |
| `previewRecognitionSpotUpload` | `POST` `/v1/biz/recognition/spot/upload/preview` | `input: RecognitionSpotUploadPreviewInput` | `form` | `RecognitionSpotUploadPreviewResult` | [src/workspace-components/spot-identification/SpotUploadDialog.vue](../src/workspace-components/spot-identification/SpotUploadDialog.vue) |
| `confirmRecognitionSpotUpload` | `POST` `/v1/biz/recognition/spot/upload/confirm` | `input: RecognitionSpotUploadConfirmInput` | `input` | `RecognitionSpotCreateResult` | [src/workspace-components/spot-identification/SpotUploadDialog.vue](../src/workspace-components/spot-identification/SpotUploadDialog.vue) |
| `getRecognitionSpotPage` | `POST` `/v1/biz/recognition/spot/page` | `query: RecognitionSpotPageQuery` | `query` | `RecognitionSpotPageDto` | [src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `getRecognitionSpotDetail` | `POST` `/v1/biz/recognition/spot/detail` | `query: RecognitionSpotDetailQuery` | `query` | `RecognitionSpotDto` | [src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `reviewRecognitionSpots` | `POST` `/v1/biz/recognition/spot/review` | `input: RecognitionSpotBatchInput` | `input` | `RecognitionSpotBatchResult` | [src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `ignoreRecognitionSpots` | `POST` `/v1/biz/recognition/spot/ignore` | `input: RecognitionSpotBatchInput` | `input` | `RecognitionSpotBatchResult` | [src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue) |
| `revokeRecognitionSpots` | `POST` `/v1/biz/recognition/spot/revoke` | `input: RecognitionSpotBatchInput` | `input` | `RecognitionSpotBatchResult` | 未发现直接命名导入；需检查别名、封装与运行分支 |

## region-clip

源码：[src/api/region-clip.ts](../src/api/region-clip.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `startRegionClip` | `POST` `/v1/spatial/region-clip` | `request:RegionClipRequest, signal?:AbortSignal` | `request`<br>选项 `{signal}` | `RegionClipAccepted` | [src/utils/region-clip.ts](../src/utils/region-clip.ts) |
| `getRegionClipStatus` | `POST` `&#96;/v1/spatial/region-clip/status&#96;` | `resultId:string, deptId:string, signal?:AbortSignal, cancel=false` | `{resultId,deptId,...(cancel?{cancel:true}:{})}`<br>选项 `{signal,timeout:30_000}` | `RegionClipStatus` | [src/utils/region-clip.ts](../src/utils/region-clip.ts) |
| `getRegionClipPage` | `POST` `&#96;/v1/spatial/region-clip/geojson&#96;` | `resultId:string, target:RegionClipTarget, deptId:string, pageNum:number, signal?:AbortSignal` | `{resultId,serviceId:target.serviceId,layerId:target.layerId,deptId,pageNum,pageSize:1000}`<br>选项 `{signal,timeout:60_000}` | `RegionClipCollection` | [src/utils/region-clip.ts](../src/utils/region-clip.ts) |

## request-ticket

源码：[src/api/request-ticket.ts](../src/api/request-ticket.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getRequestTicketTypes` | `POST` `/v1/uav/request-ticket/type/options` | `无` | `{}` | `Array<Record<string, unknown>>` | [src/workspace-components/request-ticket/RequestTicketPanel.vue](../src/workspace-components/request-ticket/RequestTicketPanel.vue) |
| `getRequestTicketPage` | `POST` `/v1/uav/request-ticket/page` | `query: RequestTicketPageQuery` | `query` | `{ records?: Array<Record<string, unknown>>; total?: number; pageNum?: number; pageSize?: number }` | [src/workspace-components/request-ticket/RequestTicketPanel.vue](../src/workspace-components/request-ticket/RequestTicketPanel.vue) |
| `getRequestTicketDetail` | `POST` `/v1/uav/request-ticket/detail` | `id: string` | `{ id }` | `Record<string, unknown>` | [src/workspace-components/request-ticket/RequestTicketPanel.vue](../src/workspace-components/request-ticket/RequestTicketPanel.vue) |
| `addRequestTicket` | `POST` `/v1/uav/request-ticket/add` | `payload: AddRequestTicketPayload` | `payload` | `string &#124; number` | [src/workspace-components/request-ticket/RequestTicketPanel.vue](../src/workspace-components/request-ticket/RequestTicketPanel.vue) |
| `deleteRequestTicket` | `POST` `/v1/uav/request-ticket/delete` | `id: string` | `{ id }` | `Promise<void>` | [src/workspace-components/request-ticket/RequestTicketPanel.vue](../src/workspace-components/request-ticket/RequestTicketPanel.vue) |

## scene

源码：[src/api/scene.ts](../src/api/scene.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getSceneDictionary` | `POST` `/v1/biz/scene/list` | `mockScenes: Scene[], deptId?: string` | `{ status: 1, deptId: deptId &#124;&#124; undefined, }` | `BizSceneDto[]` | [src/views/TaskListsView.vue](../src/views/TaskListsView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue)<br>[src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue](../src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue)<br>[src/workspace-components/spot-identification/SpotIdentificationPanel.vue](../src/workspace-components/spot-identification/SpotIdentificationPanel.vue)<br>[src/workspace-components/spot-identification/SpotUploadDialog.vue](../src/workspace-components/spot-identification/SpotUploadDialog.vue) |
| `getBizSceneList` | `POST` `/v1/biz/scene/list` | `query: BizSceneListQuery = {}` | `withoutEmptyFilter(query as Record<string, unknown>)` | `BizSceneDto[]` | [src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue)<br>[src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue)<br>[src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue)<br>[src/views/RecognitionCenterView.vue](../src/views/RecognitionCenterView.vue) |
| `getBizSceneDetail` | `POST` `/v1/biz/scene/detail` | `id: string, deptId?: string` | `{ id, deptId }` | `BizSceneDto` | [src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue) |
| `addBizScene` | `POST` `/v1/biz/scene/add` | `input: BizSceneInput` | `input` | `void` | [src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue) |
| `updateBizScene` | `POST` `/v1/biz/scene/update` | `input: BizSceneUpdateInput` | `input` | `void` | [src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue) |
| `updateBizSceneStatus` | `POST` `/v1/biz/scene/status` | `id: string, status: number, deptId?: string` | `{ id, status, deptId }` | `void` | [src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue) |
| `deleteBizScene` | `POST` `/v1/biz/scene/delete` | `id: string, deptId?: string` | `{ id, deptId }` | `void` | [src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue) |
| `getBizSceneAssignees` | `POST` `/v1/biz/scene/assignee/query` | `deptId?: string, sceneCode?: string` | `{ deptId, sceneCode }` | `BizSceneAssignee[]` | [src/api/my-workflow-tasks.ts](../src/api/my-workflow-tasks.ts)<br>[src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue)<br>[src/composables/useTaskWorkbenchAccess.ts](../src/composables/useTaskWorkbenchAccess.ts)<br>[src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue)<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue)<br>[src/workspace-components/land-supervision/LandWorkflowNodePanel.vue](../src/workspace-components/land-supervision/LandWorkflowNodePanel.vue) |
| `addBizSceneAssignee` | `POST` `/v1/biz/scene/assignee/add` | `sceneCode: string, assigneeId: string, deptId?: string` | `{ deptId, sceneCode, assigneeId }` | `void` | [src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue) |
| `updateBizSceneAssignee` | `POST` `/v1/biz/scene/assignee/update` | `sceneCode: string, assigneeId: string, deptId?: string` | `{ deptId, sceneCode, assigneeId }` | `void` | [src/components/SceneManagementPanel.vue](../src/components/SceneManagementPanel.vue) |

## spatial-analysis

源码：[src/api/spatial-analysis.ts](../src/api/spatial-analysis.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `spatialPost` | `POST` `endpoint` | `endpoint:string, body:object, options:RequestOptions&{timeout?:number}={}` | `body`<br>选项 `options` | `Promise<T>` | [src/api/region-clip.ts](../src/api/region-clip.ts) |
| `getSpatialLayers` | `POST` `/v1/spatial/layer/list` | `serviceId:string, deptId?:string, options:RequestOptions={}` | `{serviceId,deptId}`<br>选项 `options` | `SpatialLayer[]` | [src/components/TopicOverlayAnalysis.vue](../src/components/TopicOverlayAnalysis.vue)<br>[src/utils/default-farmland-comparison.ts](../src/utils/default-farmland-comparison.ts) |
| `analyzeSpatialOverlay` | `POST` `/v1/spatial/overlay` | `input:SpatialOverlayRequest, options:SpatialTaskOptions={}` | `input`<br>选项 `{signal:options.signal,timeout:180_000}` | `unknown` | [src/components/TopicOverlayAnalysis.vue](../src/components/TopicOverlayAnalysis.vue)<br>[src/utils/default-farmland-comparison.ts](../src/utils/default-farmland-comparison.ts) |
| `analyzeSpatialOverlay` | `POST` `/v1/spatial/overlay/status` | `input:SpatialOverlayRequest, options:SpatialTaskOptions={}` | `{resultId,deptId:input.deptId}`<br>选项 `{signal,timeout:30_000}` | `未显式声明，见响应转换` | [src/components/TopicOverlayAnalysis.vue](../src/components/TopicOverlayAnalysis.vue)<br>[src/utils/default-farmland-comparison.ts](../src/utils/default-farmland-comparison.ts) |
| `getSpatialOverlayDetail` | `POST` `/v1/spatial/overlay/detail` | `resultId:string, deptId?:string, options:RequestOptions={}` | `{resultId,deptId}`<br>选项 `options` | `SpatialOverlaySummary` | [src/components/TopicOverlayAnalysis.vue](../src/components/TopicOverlayAnalysis.vue) |
| `getSpatialOverlayGeoJson` | `POST` `/v1/spatial/overlay/geojson` | `resultId:string, deptId?:string, options:RequestOptions={}` | `{resultId,deptId,merge:false}`<br>选项 `options` | `SpatialCollection` | [src/utils/spatial-overlay-result.ts](../src/utils/spatial-overlay-result.ts) |
| `getSpatialOverlaySpots` | `POST` `/v1/spatial/overlay/spot/page` | `resultId:string, pageNum:number, deptId?:string, options:RequestOptions={}` | `{resultId,deptId,pageNum,pageSize:200}`<br>选项 `options` | `SpatialSpotPage` | [src/utils/spatial-overlay-result.ts](../src/utils/spatial-overlay-result.ts) |
| `compareSpatialGeometries` | `POST` `/v1/spatial/spot/compare` | `input:{geometryA:SpatialCollection;geometryB:SpatialCollection;minAreaSqm:number}, options:RequestOptions&{deptId?:string;progress?:(percent:number)=>void;pollMs?:number;timeoutMs?:number}={}` | `{...input,deptId:options.deptId}`<br>选项 `{signal:options.signal,timeout:180_000}` | `unknown` | [src/components/TopicOverlayAnalysis.vue](../src/components/TopicOverlayAnalysis.vue)<br>[src/utils/farmland-region-comparison.ts](../src/utils/farmland-region-comparison.ts)<br>[src/utils/region-statistics.ts](../src/utils/region-statistics.ts) |
| `compareSpatialGeometries` | `POST` `/v1/spatial/spot/compare/status` | `input:{geometryA:SpatialCollection;geometryB:SpatialCollection;minAreaSqm:number}, options:RequestOptions&{deptId?:string;progress?:(percent:number)=>void;pollMs?:number;timeoutMs?:number}={}` | `{resultId,deptId:options.deptId}`<br>选项 `{signal,timeout:30_000}` | `未显式声明，见响应转换` | [src/components/TopicOverlayAnalysis.vue](../src/components/TopicOverlayAnalysis.vue)<br>[src/utils/farmland-region-comparison.ts](../src/utils/farmland-region-comparison.ts)<br>[src/utils/region-statistics.ts](../src/utils/region-statistics.ts) |

## task-workflow

源码：[src/api/task-workflow.ts](../src/api/task-workflow.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `submitWorkflowNode` | `POST` `/v1/workflow/submit` | `input: WorkflowSubmitInput` | `input` | `void` | [src/api/land-supervision.ts](../src/api/land-supervision.ts)<br>[src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue](../src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue)<br>[src/workspace-components/forestry/ForestryWorkflowPanel.vue](../src/workspace-components/forestry/ForestryWorkflowPanel.vue)<br>[src/workspace-components/land-supervision/LandWorkflowNodePanel.vue](../src/workspace-components/land-supervision/LandWorkflowNodePanel.vue)<br>[src/workspace-components/non-grain/NonGrainArchivePanel.vue](../src/workspace-components/non-grain/NonGrainArchivePanel.vue)<br>[src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue](../src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue)<br>[src/workspace-components/non-grain/NonGrainInspectionPanel.vue](../src/workspace-components/non-grain/NonGrainInspectionPanel.vue)<br>[src/workspace-components/non-grain/NonGrainPreliminaryReviewPanel.vue](../src/workspace-components/non-grain/NonGrainPreliminaryReviewPanel.vue)<br>[src/workspace-components/non-grain/NonGrainRectificationPanel.vue](../src/workspace-components/non-grain/NonGrainRectificationPanel.vue)<br>[src/workspace-components/shared/DefaultWorkflowPanel.vue](../src/workspace-components/shared/DefaultWorkflowPanel.vue) |
| `uploadWorkflowFiles` | `POST` `/v1/workflow/file/upload` | `nodeInstId: string, files: File[]` | `form`<br>选项 `{ params: { nodeInstId } }` | `void` | [src/api/land-supervision.ts](../src/api/land-supervision.ts)<br>[src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue](../src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue)<br>[src/workspace-components/forestry/ForestryWorkflowPanel.vue](../src/workspace-components/forestry/ForestryWorkflowPanel.vue)<br>[src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue](../src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue)<br>[src/workspace-components/non-grain/NonGrainInspectionPanel.vue](../src/workspace-components/non-grain/NonGrainInspectionPanel.vue)<br>[src/workspace-components/non-grain/NonGrainRectificationPanel.vue](../src/workspace-components/non-grain/NonGrainRectificationPanel.vue)<br>[src/workspace-components/shared/DefaultWorkflowPanel.vue](../src/workspace-components/shared/DefaultWorkflowPanel.vue) |
| `deleteWorkflowFile` | `POST` `/v1/workflow/file/delete` | `fileId: string` | `undefined`<br>选项 `{ params: { fileId } }` | `void` | [src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue](../src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue)<br>[src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue](../src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue)<br>[src/workspace-components/non-grain/NonGrainInspectionPanel.vue](../src/workspace-components/non-grain/NonGrainInspectionPanel.vue)<br>[src/workspace-components/non-grain/NonGrainRectificationPanel.vue](../src/workspace-components/non-grain/NonGrainRectificationPanel.vue) |
| `viewWorkflowFile` | `POST` `/v1/workflow/file/view` | `fileId: string, deptId?: string` | `{ fileId, ...(deptId ? { deptId } : {}) }`<br>选项 `{ responseType: 'blob', timeout: 60000 }` | `Blob` | [src/workspace-components/forestry/ForestryFieldMaterials.vue](../src/workspace-components/forestry/ForestryFieldMaterials.vue) |
| `getTaskWorkflow` | `POST` `/v1/workflow/flow/detail` | `bizTaskId: string` | `{ bizTaskId }` | `TaskWorkflow` | [src/api/land-supervision.ts](../src/api/land-supervision.ts)<br>[src/api/my-workflow-tasks.ts](../src/api/my-workflow-tasks.ts)<br>[src/api/non-grain-assignment.ts](../src/api/non-grain-assignment.ts)<br>[src/components/AdminResourceManagementPanel.vue](../src/components/AdminResourceManagementPanel.vue)<br>[src/composables/useTaskWorkbenchAccess.ts](../src/composables/useTaskWorkbenchAccess.ts)<br>[src/utils/start-created-spot-task.ts](../src/utils/start-created-spot-task.ts)<br>[src/views/LandRecognitionView.vue](../src/views/LandRecognitionView.vue)<br>[src/views/TaskDetailView.vue](../src/views/TaskDetailView.vue)<br>[src/views/TaskListsView.vue](../src/views/TaskListsView.vue)<br>[src/views/TaskOverviewView.vue](../src/views/TaskOverviewView.vue)<br>[src/views/WorkspaceView.vue](../src/views/WorkspaceView.vue)<br>[src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue](../src/workspace-components/farmland-facilities/FarmlandFacilitiesWorkspace.vue)<br>[src/workspace-components/forestry/ForestryWorkflowPanel.vue](../src/workspace-components/forestry/ForestryWorkflowPanel.vue)<br>[src/workspace-components/land-supervision/LandWorkflowNodePanel.vue](../src/workspace-components/land-supervision/LandWorkflowNodePanel.vue)<br>[src/workspace-components/non-grain/NonGrainArchivePanel.vue](../src/workspace-components/non-grain/NonGrainArchivePanel.vue)<br>[src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue](../src/workspace-components/non-grain/NonGrainDroneReviewPanel.vue)<br>[src/workspace-components/non-grain/NonGrainInspectionPanel.vue](../src/workspace-components/non-grain/NonGrainInspectionPanel.vue)<br>[src/workspace-components/non-grain/NonGrainPreliminaryReviewPanel.vue](../src/workspace-components/non-grain/NonGrainPreliminaryReviewPanel.vue)<br>[src/workspace-components/non-grain/NonGrainRectificationPanel.vue](../src/workspace-components/non-grain/NonGrainRectificationPanel.vue)<br>[src/workspace-components/non-grain/NonGrainWorkspace.vue](../src/workspace-components/non-grain/NonGrainWorkspace.vue)<br>[src/workspace-components/shared/DefaultWorkflowPanel.vue](../src/workspace-components/shared/DefaultWorkflowPanel.vue)<br>[src/workspace-components/shared/use-backend-task.ts](../src/workspace-components/shared/use-backend-task.ts) |
| `ensureFacilityWorkflowStarted` | `POST` `/v1/workflow/start` | `bizTaskId: string` | `{ bizTaskId }` | `Promise<TaskWorkflow>` | [src/components/FacilityReportDialog.vue](../src/components/FacilityReportDialog.vue) |
| `startTaskWorkflow` | `POST` `/v1/workflow/start` | `bizTaskId: string, deptId?: string` | `{ bizTaskId, deptId }` | `Promise<void>` | [src/utils/start-created-spot-task.ts](../src/utils/start-created-spot-task.ts)<br>[src/views/WorkspaceView.vue](../src/views/WorkspaceView.vue) |
| `getWorkflowTodos` | `POST` `/v1/workflow/todo/page` | `deptId?: string` | `{ pageNum, pageSize: 200, deptId }` | `{ records?: WorkflowNode[]; total: number &#124; string }` | [src/api/my-workflow-tasks.ts](../src/api/my-workflow-tasks.ts)<br>[src/components/PrimaryHeader.vue](../src/components/PrimaryHeader.vue) |

## uav-media-match

源码：[src/api/uav-media-match.ts](../src/api/uav-media-match.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `matchUavMedia` | `POST` `/v1/uav/media/match` | `input:UavMediaMatchRequest, signal?:AbortSignal` | `input`<br>选项 `{signal,timeout:60_000}` | `UavMediaMatch` | [src/workspace-components/non-grain/UavReviewPhotoPicker.vue](../src/workspace-components/non-grain/UavReviewPhotoPicker.vue) |
| `matchUavMediaRaw` | `POST` `/v1/uav/media/match/raw` | `input:UavMediaMatchRequest, signal?:AbortSignal` | `input`<br>选项 `{signal,responseType:'blob',timeout:60_000}` | `Blob` | 未发现直接命名导入；需检查别名、封装与运行分支 |
| `getMatchedUavMediaImage` | `GET` `&#96;/v1/uav/media/file/${mediaId}&#96;` | `mediaId:string&#124;number, signal?:AbortSignal` | `{signal,responseType:'blob',timeout:60_000}` | `Blob` | [src/workspace-components/land-supply/MonitorPhotos.vue](../src/workspace-components/land-supply/MonitorPhotos.vue)<br>[src/workspace-components/non-grain/UavReviewPhotoPicker.vue](../src/workspace-components/non-grain/UavReviewPhotoPicker.vue) |

## workbench-users

源码：[src/api/workbench-users.ts](../src/api/workbench-users.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `getWorkbenchUsers` | `POST` `/v1/workflow/assignee/options` | `taskDeptId?: string, self?: CurrentUser &#124; null, activeDeptId?: string` | `{ deptId: scope, pageNum, pageSize }` | `{ records: RawOption[]; total: number }` | [src/workspace-components/forestry/ForestryWorkflowPanel.vue](../src/workspace-components/forestry/ForestryWorkflowPanel.vue)<br>[src/workspace-components/land-supervision/LandWorkflowNodePanel.vue](../src/workspace-components/land-supervision/LandWorkflowNodePanel.vue)<br>[src/workspace-components/non-grain/NonGrainPreliminaryReviewPanel.vue](../src/workspace-components/non-grain/NonGrainPreliminaryReviewPanel.vue)<br>[src/workspace-components/shared/WorkflowAssigneePicker.vue](../src/workspace-components/shared/WorkflowAssigneePicker.vue) |

## FacilityNearbyPhoto.vue

源码：[src/components/FacilityNearbyPhoto.vue](../src/components/FacilityNearbyPhoto.vue)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `readImage`（内部） | `GET` `safePath(url, kind)` | `url: string, kind: 'thumb' &#124; 'file', signal: AbortSignal` | `{ responseType: 'blob', signal, timeout: 60000 }` | `Blob` | 内部函数；在同文件追踪上层导出 |
| `search`（内部） | `POST` `/v1/uav/media/match` | `无` | `payload`<br>选项 `{ signal: controller.signal }` | `PhotoMatch` | 内部函数；在同文件追踪上层导出 |

## LandPointCloudView.vue

源码：[src/components/land-supervision/LandPointCloudView.vue](../src/components/land-supervision/LandPointCloudView.vue)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `readChunk`（内部） | `FETCH（选项见源码）` `new URL(chunk.url,new URL(props.manifestUrl,location.href))` | `chunk:CloudChunk` | `{signal:controller.signal}` | `未显式声明，见响应转换` | 内部函数；在同文件追踪上层导出 |

## collection-thumbnails

源码：[src/utils/collection-thumbnails.ts](../src/utils/collection-thumbnails.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `createPinQueue` | `FETCH（选项见源码）` `pin.url` | `无` | `{ signal, priority: 'low', referrerPolicy: 'no-referrer' }` | `未显式声明，见响应转换` | [src/components/collection/CollectionPhotoMap.vue](../src/components/collection/CollectionPhotoMap.vue) |

## drone-model-marker

源码：[src/utils/drone-model-marker.ts](../src/utils/drone-model-marker.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `readModel`（内部） | `FETCH（选项见源码）` `droneModelUrl` | `无` | `无` | `未显式声明，见响应转换` | 内部函数；在同文件追踪上层导出 |

## evolution-tile

源码：[src/utils/evolution-tile.ts](../src/utils/evolution-tile.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `sampleTile`（内部） | `FETCH（选项见源码）` `url` | `url:string, x:number, y:number, signal:AbortSignal, allowDirect:boolean` | `{signal}` | `未显式声明，见响应转换` | 内部函数；在同文件追踪上层导出 |

## map-service-layer

源码：[src/utils/map-service-layer.ts](../src/utils/map-service-layer.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `loadArcGisJson`（内部） | `FETCH（选项见源码）` `serviceParameters(url, new URLSearchParams({ f: 'json' }), ['callback'])` | `url: string` | `{ signal: controller.signal }` | `Promise<T>` | 内部函数；在同文件追踪上层导出 |
| `loadTileMapMetadata`（内部） | `FETCH（选项见源码）` `metadataUrl` | `template: string` | `{ signal: controller.signal }` | `Promise<ServiceRemarkConfig>` | 内部函数；在同文件追踪上层导出 |
| `drainRenderQueue`（内部） | `FETCH（选项见源码）` `job.url` | `无` | `{method:'POST',body:job.parameters,signal:job.controller.signal}` | `未显式声明，见响应转换` | 内部函数；在同文件追踪上层导出 |
| `fetchLocalTile`（内部） | `FETCH（选项见源码）` `url` | `url: string, signal: AbortSignal` | `{ signal, redirect: 'error', mode: 'same-origin', headers: token ? { Authorization: 'Bearer ' + token } : {} }` | `未显式声明，见响应转换` | 内部函数；在同文件追踪上层导出 |
| `loadOgcCapabilities`（内部） | `FETCH（选项见源码）` `address` | `url: string, protocol: 'WMS' &#124; 'WMTS'` | `{ signal: controller.signal }` | `未显式声明，见响应转换` | 内部函数；在同文件追踪上层导出 |
| `probeMapService` | `FETCH（选项见源码）` `sample` | `service: MapServiceItem` | `{ signal: controller.signal }` | `Promise<void>` | [src/components/DashboardMap.vue](../src/components/DashboardMap.vue) |
| `queryArcGis`（内部） | `FETCH（选项见源码）` `url` | `url: string, parameters: URLSearchParams, signal?:AbortSignal` | `{ method: 'POST', body: parameters,signal }` | `Promise<ArcGisQueryResponse>` | 内部函数；在同文件追踪上层导出 |

## video-transcode

源码：[src/utils/video-transcode.ts](../src/utils/video-transcode.ts)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `prepareTranscodedVideo` | `POST` `/v1/uav/media/transcode` | `media: { id: string; localFileUrl?: string; sourceCodec?: string; transcodeStatus?: string &#124; number; transcodeFileUrl?: string }, signal: AbortSignal, onProgress: (progress: number) => void, force = false, options: VideoPreparationOptions = {}` | `request`<br>选项 `{ signal }` | `TranscodeStatus` | [src/components/collection/CollectionVideoProjection.vue](../src/components/collection/CollectionVideoProjection.vue)<br>[src/views/DataResultsView.vue](../src/views/DataResultsView.vue)<br>[src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |
| `prepareTranscodedVideo` | `POST` `/v1/uav/media/transcode/status` | `media: { id: string; localFileUrl?: string; sourceCodec?: string; transcodeStatus?: string &#124; number; transcodeFileUrl?: string }, signal: AbortSignal, onProgress: (progress: number) => void, force = false, options: VideoPreparationOptions = {}` | `request`<br>选项 `{ signal }` | `TranscodeStatus` | [src/components/collection/CollectionVideoProjection.vue](../src/components/collection/CollectionVideoProjection.vue)<br>[src/views/DataResultsView.vue](../src/views/DataResultsView.vue)<br>[src/workspace-components/spot-identification/FlightTaskReviewPanel.vue](../src/workspace-components/spot-identification/FlightTaskReviewPanel.vue) |

## MonitorPhotos.vue

源码：[src/workspace-components/land-supply/MonitorPhotos.vue](../src/workspace-components/land-supply/MonitorPhotos.vue)。仅为静态请求点；导入证据不是调用成功证据。

| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |
| --- | --- | --- | --- | --- | --- |
| `loadThumbnails`（内部） | `FETCH（选项见源码）` `thumbUrl(id)` | `无` | `{ signal: abort.signal }` | `未显式声明，见响应转换` | 内部函数；在同文件追踪上层导出 |

