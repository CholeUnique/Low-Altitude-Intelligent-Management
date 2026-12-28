import { createRouter, createWebHistory, type RouteLocationNormalized } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { isAgricultureTopicDepartment, isNaturalResourcesTopicDepartment, isNaturalResourcesTopic, resolveLandSceneCode } from '@/utils/topic-access'
import { resolveWorkspaceSceneId } from '@/workspace/config/registry'
import { isMonitorScene } from '@/utils/monitor-scene'
import { workspaceEntryOrigin } from '@/utils/workspace-navigation'
import {
  recognitionPermissionOrder,
  recognitionTabPermission,
  taskPermissionOrder,
  taskRoutePermission,
  uavPermissionOrder,
  uavTabPermission,
  firstAccessiblePath,
  type AppPermissionKey,
} from '@/utils/access-control'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/login' },
    { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
    /** 移动端扫码上报页：匿名访问，凭 URL 中的 facilityId/ts/sign 签名校验。 */
    { path: '/facility-report', name: 'facility-report', component: () => import('@/views/FacilityReportView.vue'), meta: { public: true, title: '设施问题上报' } },
    { path: '/forbidden', name: 'forbidden', component: () => import('@/views/ForbiddenView.vue'), meta: { title: '无权限访问' } },
    { path: '/dashboard', name: 'dashboard', component: () => import('@/views/DashboardView.vue'), meta: { title: '总览首页' } },
    { path: '/dashboard/:sceneId', name: 'dashboard-scene', component: () => import('@/views/DashboardView.vue'), meta: { title: '场景总览' } },
    { path: '/uav-tasks', redirect: '/uav-tasks/fleet' },
    { path: '/uav-tasks/:tab(fleet|live|ticket|route|plan|schedule)', name: 'uav-tasks', component: () => import('@/views/UavTasksView.vue'), meta: { title: '飞行作业' } },
    { path: '/recognition', redirect: '/recognition/spots' },
    { path: '/recognition/:tab(algorithms|spots|data|topics)', name: 'recognition', component: () => import('@/views/RecognitionCenterView.vue'), meta: { title: '智能研判' } },
    { path: '/data-results', name: 'data-results', component: () => import('@/views/DataResultsView.vue'), meta: { title: '数据管理' } },
    { path: '/tasks', name: 'tasks', redirect: '/tasks/overview' },
    { path: '/tasks/overview', name: 'task-overview', component: () => import('@/views/TaskOverviewView.vue'), meta: { title: '任务总览' } },
    { path: '/tasks/list', name: 'task-list', component: () => import('@/views/TaskListsView.vue'), meta: { title: '任务列表' } },
    { path: '/tasks/todo', name: 'task-todo', component: () => import('@/views/TaskTodoView.vue'), meta: { title: '我的任务' } },
    { path: '/taskLists', redirect: '/tasks/list' },
    { path: '/tasks/:taskId', name: 'task-detail', component: () => import('@/views/TaskDetailView.vue'), meta: { title: '任务详情页' } },
    { path: '/patrol/route-plan', name: 'patrol-route-plan', component: () => import('@/views/PatrolRoutePlanView.vue'), meta: { title: '低空巡查发现模块 · 航线规划' } },
    { path: '/patrol/live', name: 'patrol-live', component: () => import('@/views/PatrolLiveView.vue'), meta: { title: '低空巡查发现模块 · 实时巡航' } },
    { path: '/workspace/:sceneId/:taskId?', name: 'workspace', component: () => import('@/views/WorkspaceView.vue'), meta: { title: '场景作业工作台', hidePrimaryHeader: true } },
    { path: '/algorithms', name: 'algorithms', component: () => import('@/views/AlgorithmRepositoryView.vue'), meta: { title: '算法能力仓库' } },
    { path: '/account-management', redirect: (to) => ({ name: 'account-management', params: { section: 'profile' }, query: to.query }) },
    { path: '/account-management/scenes/:sceneId/abnormal-types', name: 'account-scene-abnormal-types', component: () => import('@/views/AccountManagementView.vue'), meta: { title: '场景异常类型', hidePrimaryHeader: true } },
    { path: '/account-management/:section(profile|users|departments|scenes|permissions|tasks|spots|metadata|map-services|imagery|logs)', name: 'account-management', component: () => import('@/views/AccountManagementView.vue'), meta: { title: '后台管理', hidePrimaryHeader: true } },
    { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
  ],
})

function requiredPermission(to: RouteLocationNormalized): AppPermissionKey | undefined {
  // 已能查看专题任务的登录用户可进入详情；数据访问仍由后端按部门校验。
  if (to.name === 'task-detail') return undefined
  if (to.name === 'dashboard' || to.name === 'dashboard-scene') return 'unit-overview'
  if (to.name === 'uav-tasks') return uavTabPermission[String(to.params.tab || '')]
  if (to.name === 'recognition') return recognitionTabPermission[String(to.params.tab || '')]
  if (to.name === 'algorithms') return 'algorithm-analysis'
  if (to.name === 'data-results') return 'data-management'
  if (to.name === 'patrol-route-plan') return 'route-planning'
  if (to.name === 'patrol-live') return 'live-monitoring'
  return taskRoutePermission[String(to.name || '')]
}

function firstAllowedPath(items: Array<{ key: AppPermissionKey; path: string }>, hasPermission: (key: AppPermissionKey) => boolean) {
  return items.find((item) => hasPermission(item.key))?.path
}

router.beforeEach(async (to, from) => {
  // 旧版本可通过 Mock 身份进入。升级后禁止继续复用此类本地 token。
  if (localStorage.getItem('auth_mode') === 'mock') {
    ;['access_token', 'current_user', 'active_dept_id', 'token_expires_at'].forEach((key) => localStorage.removeItem(key))
    localStorage.setItem('auth_mode', 'real')
  }
  const loggedIn = Boolean(localStorage.getItem('access_token'))
  if (!to.meta.public && !loggedIn) return { name: 'login', query: { redirect: to.fullPath } }
  if (!loggedIn || to.name === 'forbidden') return

  const user = useUserStore()
  await user.ensureMenuPermissions()
  if(to.name==='recognition'){
    const topicRequest=to.params.tab==='topics'||(to.params.tab==='data'&&(to.query.dataTab==='topics'||to.query.analysis==='topics'))
    if(topicRequest){
      const natural=isNaturalResourcesTopicDepartment(user), agriculture=isAgricultureTopicDepartment(user)
      if(!natural&&!agriculture)return {name:'forbidden',query:{from:to.fullPath,reason:'topic-department'}}
      if(to.query.topic&&(isNaturalResourcesTopic(to.query.topic)?!natural:!agriculture))return {name:'forbidden',query:{from:to.fullPath,reason:'topic-department'}}
      const canonical=resolveLandSceneCode(to.query.topic)
      if(canonical&&canonical!==to.query.topic)return {name:'recognition',params:{tab:'topics'},query:{...to.query,topic:canonical}}
    }
    if(topicRequest&&to.params.tab==='data')return {name:'recognition',params:{tab:'topics'},query:{topic:to.query.topic}}
  }
  if(to.name==='workspace'&&['new-illegal-land-warning','existing-illegal-land-rectification'].includes(resolveWorkspaceSceneId(String(to.params.sceneId||'')))&&!isNaturalResourcesTopicDepartment(user))return {name:'forbidden',query:{from:to.fullPath}}
  if (to.name === 'workspace' && user.currentUser?.role === 'ADMIN') {
    const code = String(to.params.sceneId || '')
    // 供后监测与普通供后巡查共用工作台配置，按原始场景码区分，任务归属由工作台核验。
    const restricted = ['new-illegal-land-warning', 'existing-illegal-land-rectification', 'forestry-enforcement', 'land-supply-inspection']
    if (isMonitorScene(code) ? !to.params.taskId : restricted.includes(resolveWorkspaceSceneId(code))) {
      return { name: 'forbidden', query: { from: to.fullPath } }
    }
  }
  if (to.name === 'login') return firstAccessiblePath(user.hasPermission)
  const redirectedSection = to.redirectedFrom?.path
  if (redirectedSection === '/uav-tasks') {
    const path = firstAllowedPath(uavPermissionOrder, user.hasPermission)
    if (path && path !== to.path) return path
  }
  if (redirectedSection === '/recognition') {
    const path = firstAllowedPath(recognitionPermissionOrder, user.hasPermission)
    if (path && path !== to.path) return path
  }
  if (redirectedSection === '/tasks') {
    const path = firstAllowedPath(taskPermissionOrder, user.hasPermission)
    if (path && path !== to.path) return path
  }
  if (to.name === 'account-management' || to.name === 'account-scene-abnormal-types') {
    const section = to.name === 'account-scene-abnormal-types' ? 'scenes' : String(to.params.section || 'profile')
    const role = user.currentUser?.role
    if (section !== 'profile' && role !== 'ADMIN'
      && !(user.isActiveDepartmentAdmin && ['users', 'departments', 'scenes', 'permissions', 'tasks', 'spots'].includes(section))) {
      return { name: 'forbidden', query: { from: to.fullPath } }
    }
  }
  const permission = requiredPermission(to)
  if (permission && !user.hasPermission(permission)) {
    // 无任务列表权限时，仅核验当前部门管理员访问具体监测任务的例外。
    let allowed = false
    if (to.name === 'workspace' && user.isActiveDepartmentAdmin && user.currentUser?.id
      && to.params.taskId && isMonitorScene(String(to.params.sceneId))) {
      const dept = user.activeDeptId
      const account = user.currentUser.id
      try {
        const { canManageMonitorTask } = await import('@/composables/useTaskWorkbenchAccess')
        allowed = await canManageMonitorTask(String(to.params.taskId), String(account), user.currentUser?.role, dept, String(to.params.sceneId), true)
          && dept === user.activeDeptId && account === user.currentUser?.id && user.isActiveDepartmentAdmin
      } catch { /* 无法确认任务归属时拒绝进入 */ }
    }
    if (!allowed) return { name: 'forbidden', query: { from: to.fullPath } }
  }
  if (to.name === 'workspace') {
    const origin = workspaceEntryOrigin(from)
    if (origin && to.query.returnTo !== origin) return { name: 'workspace', params: to.params, query: { ...to.query, returnTo: origin }, hash: to.hash }
  }
  if(to.name==='task-detail'&&!to.query.returnTo){
    const origin=workspaceEntryOrigin(from)
    if(origin&&origin!==to.fullPath)return {name:'task-detail',params:to.params,query:{...to.query,returnTo:origin},hash:to.hash}
  }
})

export default router
