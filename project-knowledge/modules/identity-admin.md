# 身份、部门与后台管理

## 作用与入口

服务登录用户、系统管理员和当前部门管理员；这些角色由源码判断确认，实际岗位职责待业务确认。入口为 `/login` 和 `/account-management/:section`。输入账号密码/注册资料、部门选择或管理表单，输出后端会话、当前部门菜单和管理资源列表。路由与各 section 的限制见 [导航](../routes-and-navigation.md)。

## 核心链路：真实登录后进入部门

`src/views/LoginView.vue/submitReal` → `src/api/auth.ts/loginWithPassword` → `getLoginPublicKey` → `utils/authCrypto.ts/encryptLoginPassword` → POST `/v1/user/login` → `stores/user.ts/setRealSession` → `getCurrentUser/getMyDepartments` 补全身份 → `resolveLoginDepartment` 校验上次部门/默认部门 → `switchDepartment` POST换签 → `setDepartmentSession` → `ensureMenuPermissions` → `router.replace(redirect或firstAccessiblePath)`。

个人信息或所属部门补充查询失败时可沿用登录响应；没有可用部门或换签失败则整个登录失败并 `logout(false)`。ADMIN 可通过部门目录选允许范围，但仍由换签接口校验。密码/账号/公钥实际值均不属于知识库内容。

`OrganizationSwitcher.vue` 调用同一身份服务；不能只改 organizationId 假装完成后端部门切换。`user/hasPermission` 通过菜单 code/name 的别名匹配；部门管理员不会自动获得所有菜单。权限接口失败置空并暴露 `permissionsError`，不要填演示权限绕过。

## 后台与共享资源

`AccountManagementView.vue/allowedSections` 与 router 均按身份控制入口。个人信息/密码、用户、部门在页面处理；场景、权限、元数据、地图服务、日志交由各自管理组件。`AdminResourceManagementPanel.vue` 共用任务/图斑/监管范围管理 API，资源种类动态拼路径；删除、恢复与彻底清理不能互相替代。任务“变更状态”当前按钮禁用，不能因 `forceAdminTaskStatus` 请求函数存在就说 UI 可用。

| 功能 | 入口与关键实现 | 接口/状态 | 关联与验证 |
| --- | --- | --- | --- |
| 登录、注册 | `LoginView/submitReal`、`auth/registerUser` | `LoginResult/CurrentUser`、user store | `npm run test:registration`；真实账号登录/部门失败分支需环境 |
| 菜单权限 | `user/ensureMenuPermissions/hasPermission`、`access-control.ts` | `getUserDepartmentPermissions`、menuPermissions | 检查守卫与主/子菜单；可用 workflow-access 相关测试 |
| 部门身份 | `OrganizationSwitcher`、`department-preference.ts` | `switchDepartment`、activeDeptId | 部门偏好测试；换签后旧请求不可污染新部门 |
| 用户/部门维护 | `AccountManagementView`、`user-role.ts` | `account-management.ts` | `scripts/admin-user-contract.test.mjs`、`test:admin-delete-dialogs` |
| 资源回收站 | `AdminResourceManagementPanel`、`admin-resources/endpoint` | kind/deletedFilter、部门/场景筛选 | `scripts/admin-resources.test.mjs`；不能用真实删除验证文档 |

修改范围：同时核对 auth API、user store、route guard、PrimaryHeader、后台 section、OrganizationSwitcher、依赖当前部门的页面 watch。相关模型/缓存集中在 [数据状态](../data-and-state.md)。现网认证与后端授权未在本次运行核实。
