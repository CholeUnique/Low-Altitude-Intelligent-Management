import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(path, 'utf8').replace(/\r\n/g, '\n')

// 与任务列表共用同一个 StatusConfirmDialog 头部、图标、标题栏、目标名称框和按钮样式。
const taskList = read('src/views/TaskListsView.vue')
assert.match(taskList, /<StatusConfirmDialog :open="!!deleteTarget" action="delete" subject="任务"/, '任务列表是统一删除确认样式基准')

const taskReview = read('src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue')
assert.match(taskReview, /<StatusConfirmDialog :open="!!pendingSpotDeletion" action="delete" subject="图斑"[\s\S]*?@cancel="closeSpotDeletion" @confirm="confirmSpotDeletion" \/>/, '核查任务研判的图斑删除确认需使用统一组件')
assert.doesNotMatch(taskReview, /spot-action-dialog--delete|<div v-if="pendingSpotDeletion" class="dialog-mask"/, '核查任务研判不能再保留旧的自定义删除弹窗')

const scene = read('src/workspace-components/spot-identification/SpotIdentificationPanel.vue')
assert.match(scene, /<StatusConfirmDialog :open="!!pendingSpotDeletion" action="delete" subject="图斑"[\s\S]*?@cancel="closeSpotDeletion" @confirm="confirmSpotDeletion" \/>/, '场景异常识别的图斑删除确认需使用统一组件')
assert.doesNotMatch(scene, /spot-action-dialog--delete|<div v-if="pendingSpotDeletion" class="review-mask"/, '场景异常识别不能再保留旧的自定义删除弹窗')

const land = read('src/views/LandRecognitionView.vue')
assert.match(land, /<StatusConfirmDialog :open="deleteOpen && !!active" action="delete" subject="图斑"[\s\S]*?@cancel="deleteOpen=false" @confirm="deleteObject" \/>/, '删除上传图斑需使用统一确认组件')
assert.doesNotMatch(land, /aria-label="删除上传图斑"/, '上传图斑的旧 land-dialog 删除确认需移除')

const monitor = read('src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue')
assert.match(monitor, /<StatusConfirmDialog :open="deleteOpen" action="delete" subject="监测任务"[\s\S]*?@cancel="deleteOpen=false" @confirm="confirmRemove" \/>/, '删除监测任务需使用统一确认组件')
assert.ok(!monitor.includes('删除监测任务将移除节点及照片关联，确定删除吗？'), '监测任务删除不能再使用浏览器原生 confirm')

const admin = read('src/components/AdminResourceManagementPanel.vue')
assert.match(admin, /<StatusConfirmDialog :open="!!deleteTarget" action="delete"/, '后台资源管理的单条删除继续使用统一组件')
assert.match(admin, /<StatusConfirmDialog :open="batchDeleteOpen" action="delete"/, '后台资源管理的批量删除继续使用统一组件')

console.log('PASS: all task and spot delete confirmations reuse the unified StatusConfirmDialog style')
