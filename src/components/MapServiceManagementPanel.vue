<script setup lang="ts">
import BoundaryBackfillDialog from './imagery/BoundaryBackfillDialog.vue'
import { boundaryChange, matchesBoundary, readServiceBoundary, verifyServiceBoundary } from '@/utils/service-boundary'
import { defineAsyncComponent, computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { getMyDepartments, type DepartmentOption } from '@/api/auth'
import { getDepartmentList } from '@/api/account-management'
import { useUserStore } from '@/stores/user'
import { formatBeijingDateTime } from '@/utils/date-time'
import { getMetadataOptions, type MetadataOption } from '@/api/metadata'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import {
  addMapService,
  deleteMapService,
  getMapServiceDetail,
  getMapServiceTypeOptions,
  listMapServices,
  listMapServicesForDepartments,
  updateMapService,
  updateMapServiceMasterStatus,
  updateMapServiceStatus,
  type MapServiceCreateInput,
  type MapServiceItem,
} from '@/api/map-service'

type EditorMode = 'add' | 'edit' | 'view'
type DepartmentScope = 'all' | 'selected'
const serviceTypeOptions = ref<{ value: string; label: string }[]>([])
const dataTypeOptions = ref<{ value: string; label: string }[]>([])
const topicOptions = ref<{ value: string; label: string }[]>([])
const topicError = ref('')
const metadataError = ref('')
type RegionOption = { value: string; label: string; children?: RegionOption[] }
const regionOptions = ref<RegionOption[]>([])
const regionError = ref('')
const originalRegionCode = ref('')
async function loadRegions() {
  try {
    const roots = await getMetadataOptions('ADMIN_REGION')
    const visit = (items: MetadataOption[]): RegionOption[] => items.map(item => ({
      value: item.code,
      label: item.name,
      ...(item.children?.length ? { children: visit(item.children) } : {}),
    }))
    const options = visit(roots)
    regionOptions.value = options
    regionError.value = options.length ? '' : '行政区划暂无可用选项，请在元数据管理中配置 ADMIN_REGION。'
  } catch {
    regionError.value = '行政区划加载失败，请重试。'
  }
}
async function loadMapEnums() {
  try {
    const result = await getMapServiceTypeOptions()
    serviceTypeOptions.value = (result.serviceTypes || []).map((item) => ({ value: item.code, label: item.name }))
    dataTypeOptions.value = (result.dataTypes || []).map((item) => ({ value: item.code, label: item.name }))
    metadataError.value = serviceTypeOptions.value.length && dataTypeOptions.value.length ? '' : '服务类型或数据类型暂无可用选项，请联系管理员配置。'
  } catch (error) {
    metadataError.value = error instanceof Error ? error.message : '地图服务类型读取失败，请重试。'
  }
}

const periodOptions = ref<MetadataOption[]>([])
const periodError = ref('')
const periodLoading = ref(false)
async function loadPeriods() {
  if (periodLoading.value) return
  periodLoading.value = true
  try {
    const flatten = (items: MetadataOption[]): MetadataOption[] =>
      items.flatMap(item => [item, ...flatten(item.children || [])])
    periodOptions.value = flatten(await getMetadataOptions('MAP_SERVICE_PERIOD'))
    periodError.value = periodOptions.value.length ? '' : '请在元数据管理中添加并启用 MAP_SERVICE_PERIOD 条目。'
  } catch {
    periodOptions.value = []
    periodError.value = '所属期读取失败，请检查 MAP_SERVICE_PERIOD 配置。'
  } finally {
    periodLoading.value = false
  }
}
function periodLabel(code: string) {
  return periodOptions.value.find(item => item.code === code)?.name || code
}

async function loadTopics() {
  try {
    const roots = await getMetadataOptions('MAP_TOPIC')
    const flatten = (items: MetadataOption[]): { value: string; label: string }[] => items.flatMap(item => [{ value: item.code, label: item.name }, ...flatten(item.children || [])])
    topicOptions.value = flatten(roots)
    topicError.value = topicOptions.value.length ? '' : '地图专题暂无启用条目，请在元数据管理中配置 MAP_TOPIC。'
  } catch {
    topicOptions.value = []
    topicError.value = '地图专题字典读取失败，请检查 MAP_TOPIC 配置后重试。'
  }
}
function topicLabel(code?: string | null) {
  return code ? topicOptions.value.find(item => item.value === code)?.label || `${code}（未在启用字典中）` : '部门通用'
}

function serviceTypeLabel(type: string) {
  return serviceTypeOptions.value.find((option) => option.value === type)?.label || type || '未配置'
}

const user = useUserStore()
const services = ref<MapServiceItem[]>([])
const loading = ref(false)
const busy = ref(false)
const departments = ref<DepartmentOption[]>([])
const adminDepartmentIds = ref<string[]>([])
const departmentsLoading = ref(false)
const departmentsError = ref('')
const notice = ref('')
const errorMessage = ref('')
const filters = reactive<{ keyword: string; status: '' | 0 | 1; masterStatus: '' | 0 | 1; topicCode: string; dataType: string; cityCode: string; districtCode: string }>({ keyword: '', status: '', masterStatus: '', topicCode: '', dataType: '', cityCode: '', districtCode: '' })
const ImageryPreview = defineAsyncComponent(() => import('./imagery/ImageryPreview.vue'))
const backfillOpen = ref(false)
const boundaryLabels = computed(() => new Map(services.value.map(s => [s.id, readServiceBoundary(s.boundaryGeojson).label])))
const editorOpen = ref(false)
const editorMode = ref<EditorMode>('add')
const originalTopicCode = ref('')
const statusConfirm = ref<{ service: MapServiceItem; nextStatus: 0 | 1; kind: 'home' | 'master' }>()
const deleteTarget = ref<MapServiceItem>()
const deleteBusy = ref(false)
const editorTitle = computed(() => ({ add: '新增地图服务', edit: '编辑地图服务', view: '地图服务详情' })[editorMode.value])
const form = reactive({ id: '' as string | number, name: '', serviceUrl: '', type: '', dataType: '', topicCode: '', regionCode: '', mapPeriod: '', originalPeriod: '', sort: 0, serviceTime: '', dateOnly: true, status: 1, masterStatus: 1, preset: 0, remark: '', originalBoundary: '', boundaryText: '', clearBoundary: false, createTime: '', updateTime: '', departmentScope: 'all' as DepartmentScope, deptIds: [] as string[], deptNames: [] as string[] })
const draft = computed(() => readServiceBoundary(form.clearBoundary ? '' : form.boundaryText))
const listMismatch = ref(false)
function findRegionPath(options: RegionOption[], code: string): RegionOption[] | undefined {
  for (const option of options) {
    if (option.value === code) return [option]
    const child = option.children && findRegionPath(option.children, code)
    if (child) return [option, ...child]
  }
}
const regionPath = computed(() => findRegionPath(regionOptions.value, form.regionCode) || [])
/** 业务口径：地图服务的所属行政区划固定为江苏省，省一级只作为不可修改的前提条件展示。 */
const provinceScopedRegionOptions = computed(() => {
  const roots = regionOptions.value
  if (!roots.length) return roots
  const jiangsu = roots.filter(option => option.label.replace(/\s/g, '').includes('江苏省') || option.value.startsWith('32'))
  return jiangsu.length ? jiangsu : roots
})
const jiangsuProvince = computed(() => provinceScopedRegionOptions.value[0])
/** 以江苏省为根：省一级不再参与选择，市/区县在其下联动。 */
const selectedRegionPath = computed(() => {
  const anchor = jiangsuProvince.value
  if (!anchor) return regionPath.value
  return regionPath.value[0]?.value === anchor.value ? regionPath.value : [anchor]
})
/** 当前编码是否真的落在可选区划里（非江苏省的历史数据会解析不到）。 */
const regionResolved = computed(() => Boolean(regionPath.value.length))
/** 列表筛选用的市级 / 区县级选项（只在江苏省内）。 */
const cityOptions = computed(() => jiangsuProvince.value?.children || [])
const districtOptions = computed(() => cityOptions.value.find(option => option.value === filters.cityCode)?.children || [])
function changeCityFilter() {
  filters.districtCode = ''
  void loadServices()
}
/** 市级按 adcode 前 4 位包含下属区县，区县按编码精确匹配。 */
function filterByRegion<T extends { regionCode?: string | null }>(list: T[]) {
  if (filters.districtCode) return list.filter(item => (item.regionCode || '') === filters.districtCode)
  if (filters.cityCode) {
    const prefix = filters.cityCode.slice(0, 4)
    return list.filter(item => (item.regionCode || '').startsWith(prefix))
  }
  return list
}
const regionLevels = computed(() => {
  const path = selectedRegionPath.value
  const levels: Array<{ options: RegionOption[]; value: string; parent: string }> = []
  let options = provinceScopedRegionOptions.value
  let index = 0
  while (options.length) {
    const selected = path[index]
    levels.push({ options, value: selected?.value || '', parent: path[index - 1]?.value || '' })
    if (!selected?.children?.length) break
    options = selected.children
    index++
  }
  return levels
})
function selectRegionLevel(value: string, parent: string) {
  form.regionCode = value || parent
}
const serviceUrlWarnings = computed(() => {
  const warnings = getServiceUrlWarnings(form.serviceUrl)
  if (form.type === 'XYZ_TILE' && /\/dom-tms\//i.test(form.serviceUrl))
    warnings.push('此地址含 dom-tms 路径。前端检测到有效 TMS 元数据后会自动转换行号，建议核实并将服务类型配置为 TMS。')
  return warnings
})

function getServiceUrlWarnings(address: string): string[] {
  const warnings: string[] = []
  try {
    const url = new URL(address.trim())
    const protocol = [...url.searchParams.entries()].find(([key]) => key.toUpperCase() === 'SERVICE')?.[1].toUpperCase()
    if (protocol === 'WFS' || /\/wfs\/?$/i.test(url.pathname)) {
      warnings.push('当前地址是 WFS 要素查询服务，首页暂不支持直接加载。请向服务方获取同图层的 WMS / WMTS 地址，并同步修改服务类型；只改类型不能转换协议。')
    }
    if (/^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i.test(url.hostname) || url.hostname.toLowerCase().endsWith('.localhost')) {
      warnings.push('localhost / 回环地址指向访问者自己的电脑。供其他电脑访问时，请改用所有访问者均可连通的服务器 IP 或域名，并确认跨域配置。')
    }
  } catch { /* 输入过程中不打断编辑，地址可用性由实际加载结果确认。 */ }
  return warnings
}
const selectableDepartments = computed(() => {
  const options = new Map(departments.value.map((department) => [department.deptId, department]))
  form.deptIds.forEach((id, index) => {
    if (!options.has(id)) options.set(id, { deptId: id, deptName: form.deptNames[index] || `部门 ${id}` })
  })
  return [...options.values()]
})
let serviceRequestVersion = 0

// “首页展示”与“总状态”是两个独立维度：前者只影响首页列表，后者控制所有业务下拉是否可见。
const enabledCount = computed(() => services.value.filter((item) => Number(item.status) === 1).length)
const disabledCount = computed(() => services.value.length - enabledCount.value)
const masterDisabledCount = computed(() => services.value.filter((item) => Number(item.masterStatus) === 0).length)
const presetCount = computed(() => services.value.filter((item) => Number(item.preset) === 1).length)

function showSuccess(message: string) {
  notice.value = message
  errorMessage.value = ''
}

function showError(error: unknown) {
  errorMessage.value = error instanceof Error ? error.message : '操作失败，请稍后重试'
  notice.value = ''
}

function resetForm() {
  originalTopicCode.value = ''
  originalRegionCode.value = ''
  Object.assign(form, { id: '', name: '', serviceUrl: '', type: '', dataType: '', topicCode: '', regionCode: jiangsuProvince.value?.value || '', mapPeriod: '', originalPeriod: '', sort: 0, serviceTime: '', dateOnly: true, status: 1, preset: 0, remark: '', originalBoundary: '', boundaryText: '', clearBoundary: false, createTime: '', updateTime: '', departmentScope: 'all', deptIds: [], deptNames: [] })
}
/** 区划字典异步加载完成时，给新建表单补上默认的江苏省。 */
watch(jiangsuProvince, (province) => {
  if (province && !form.id && !form.regionCode) form.regionCode = province.value
})

function toDateTimeLocal(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function toServiceTime(value: string) {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

function fillForm(service: MapServiceItem) {
  originalTopicCode.value = service.topicCode || ''
  originalRegionCode.value = service.regionCode || ''
  const deptIds = (service.deptIds || []).map(String)
  Object.assign(form, {
    id: service.id,
    name: service.name || '',
    serviceUrl: service.serviceUrl || '',
    type: service.type || '',
    dataType: service.dataType || '',
    topicCode: service.topicCode || '',
    regionCode: service.regionCode || '',
    mapPeriod: service.mapPeriod || '',
    originalPeriod: service.mapPeriod || '',
    sort: Number(service.sort) || 0,
    dateOnly: !service.serviceTime || service.serviceTime.length === 10,
    serviceTime: service.serviceTime?.length === 10 ? service.serviceTime : toDateTimeLocal(service.serviceTime),
    status: Number(service.status) === 0 ? 0 : 1,
    masterStatus: Number(service.masterStatus) === 0 ? 0 : 1,
    preset: Number(service.preset) || 0,
    remark: service.remark || '',
    originalBoundary: service.boundaryGeojson || '',
    boundaryText: service.boundaryGeojson || '',
    clearBoundary: false,
    createTime: service.createTime || '',
    updateTime: service.updateTime || '',
    departmentScope: deptIds.length ? 'selected' : 'all',
    deptIds,
    deptNames: deptIds.map((id, index) => service.deptNames?.[index] || departments.value.find((item) => item.deptId === id)?.deptName || `部门 ${id}`),
  })
}

async function loadDepartments() {
  departmentsLoading.value = true
  departmentsError.value = ''
  try {
    if (user.currentUser?.role === 'ADMIN') {
      const allDepartments = await getDepartmentList()
      adminDepartmentIds.value = allDepartments.map((item) => String(item.id))
      departments.value = allDepartments
        .filter((item) => Number(item.status) === 1)
        .map((item) => ({ deptId: String(item.id), deptName: item.name, deptCode: item.code }))
    } else {
      departments.value = await getMyDepartments()
    }
  } catch (error) {
    departments.value = []
    adminDepartmentIds.value = []
    departmentsError.value = error instanceof Error ? error.message : '部门列表加载失败'
  } finally {
    departmentsLoading.value = false
  }
}

function toggleDepartment(deptId: string, selected: boolean) {
  if (selected) {
    if (form.deptIds.includes(deptId)) return
    form.deptIds = [...form.deptIds, deptId]
    form.deptNames = [...form.deptNames, departments.value.find((item) => item.deptId === deptId)?.deptName || `部门 ${deptId}`]
    return
  }
  const index = form.deptIds.indexOf(deptId)
  if (index < 0) return
  form.deptIds = form.deptIds.filter((id) => id !== deptId)
  form.deptNames = form.deptNames.filter((_, nameIndex) => nameIndex !== index)
}

function departmentSummary(service: MapServiceItem) {
  if (!service.deptIds?.length) return '全部部门'
  return service.deptIds.map((id, index) => service.deptNames?.[index] || departments.value.find((item) => item.deptId === String(id))?.deptName || `部门 ${id}`).join('、')
}

const tableWrap = ref<HTMLDivElement>()
const pageIndex = ref(0)
const pageStarts = ref([0])
const firstRow = computed(() => pageStarts.value[pageIndex.value] ?? 0)
const endRow = computed(() => pageStarts.value[pageIndex.value + 1] ?? services.value.length)

function servicePageStarts(heights: number[], available: number) {
  const starts = [0]
  let used = 0
  heights.forEach((height, index) => {
    // 只要还有空余高度就纳入下一条，末行可在本页滚动看完。
    if (index > 0 && used >= available) {
      starts.push(index)
      used = 0
    }
    used += height
  })
  return starts
}

function measureServicePages() {
  const wrap = tableWrap.value
  const table = wrap?.querySelector('table')
  const body = table?.tBodies[0]
  if (!wrap || !table?.tHead || !body || loading.value || !wrap.clientHeight) return
  // 只在测量时参与全部行的布局，固定列宽保证翻页后换行位置不变。
  wrap.classList.add('is-measuring')
  try {
    const available = body.clientHeight
    const heights = Array.from(body.rows, row => row.getBoundingClientRect().height)
    const starts = servicePageStarts(heights, available)
    const anchor = Math.min(firstRow.value, services.value.length - 1)
    pageIndex.value = Math.max(0, starts.filter(start => start <= anchor).length - 1)
    pageStarts.value = starts
  } finally {
    wrap.classList.remove('is-measuring')
  }
}

function changeServicePage(index: number) {
  pageIndex.value = Math.max(0, Math.min(index, pageStarts.value.length - 1))
  const body = tableWrap.value?.querySelector('tbody')
  if (body) body.scrollTop = 0
}

let tableObserver: ResizeObserver | undefined
onMounted(() => {
  tableObserver = new ResizeObserver(measureServicePages)
  if (tableWrap.value) tableObserver.observe(tableWrap.value)
  void document.fonts.ready.then(measureServicePages)
})
onBeforeUnmount(() => tableObserver?.disconnect())
watch([services, loading, periodOptions, topicOptions, dataTypeOptions, departments], measureServicePages, { flush: 'post' })

async function loadServices(keepPage = false) {
  if (!keepPage) changeServicePage(0)
  const requestVersion = ++serviceRequestVersion
  loading.value = true
  errorMessage.value = ''
  services.value = []
  try {
    const query = {
      keyword: filters.keyword.trim() || undefined,
      status: filters.status === '' ? undefined : filters.status,
      masterStatus: filters.masterStatus === '' ? undefined : filters.masterStatus,
      topicCode: filters.topicCode.trim() || undefined,
      dataType: filters.dataType || undefined,
    }
    const isAdmin = user.currentUser?.role === 'ADMIN'
    if (isAdmin && !adminDepartmentIds.value.length) throw new Error('无法读取全部部门，暂不能展示完整的地图服务列表')
    const result = isAdmin
      ? await listMapServicesForDepartments(adminDepartmentIds.value, query)
      : await listMapServices({ ...query, deptId: user.activeDeptId })
    if (requestVersion === serviceRequestVersion) services.value = filterByRegion(result)
  } catch (error) {
    if (requestVersion === serviceRequestVersion) showError(error)
  } finally {
    if (requestVersion === serviceRequestVersion) loading.value = false
  }
}

async function resetFilters() {
  Object.assign(filters, { keyword: '', status: '', masterStatus: '', topicCode: '', dataType: '', cityCode: '', districtCode: '' })
  await loadServices()
}

async function openEditor(mode: EditorMode, row?: MapServiceItem) {
  if (busy.value) return
  listMismatch.value = false
  editorMode.value = mode
  resetForm()
  if (row) {
    busy.value = true
    try {
      const detail = await getMapServiceDetail(row.id)
      if (String(detail.id) !== String(row.id)) throw new Error('服务详情与选择的服务不一致，请刷新列表')
      if (row.boundaryGeojson !== detail.boundaryGeojson) {
        const fromList = readServiceBoundary(row.boundaryGeojson)
        listMismatch.value = Boolean(fromList.error) || !matchesBoundary(fromList.geometry ?? '', detail)
      }
      fillForm(detail)
    } catch (error) {
      showError(error)
      return
    } finally {
      busy.value = false
    }
  }
  editorOpen.value = true
}

async function submitService() {
  if (editorMode.value === 'view' || busy.value) return
  if (!form.name.trim()) return showError(new Error('请输入服务名称'))
  if (!form.serviceUrl.trim()) return showError(new Error('请输入服务地址'))
  if (!form.type) return showError(new Error('请选择服务类型'))
  if (!form.dataType) return showError(new Error('请选择数据类型'))
  if (editorMode.value === 'edit' && originalRegionCode.value && !form.regionCode) return showError(new Error('后端更新接口仅处理非空字段，暂不支持清空行政区划，请选择其他区划。'))
  if (metadataError.value || !serviceTypeOptions.value.length || !dataTypeOptions.value.length) return showError(new Error('地图服务枚举尚未加载，请重试'))
  if (form.departmentScope === 'selected' && !form.deptIds.length) return showError(new Error('请至少选择一个适用部门，或改选全部部门适用'))
  busy.value = true
  try {
    // 新接口按日保存，旧部署返回的时间戳仍沿用原格式。
    const serviceTime = form.dateOnly ? form.serviceTime : toServiceTime(form.serviceTime)
    const boundary = boundaryChange(form.originalBoundary, form.boundaryText, form.clearBoundary)
    const payload: MapServiceCreateInput = {
      ...(boundary ? { boundary } : {}),
      name: form.name.trim(),
      serviceUrl: form.serviceUrl.trim(),
      ...(form.type ? { type: form.type } : {}),
      dataType: form.dataType,
      topicCode: editorMode.value === 'edit' ? form.topicCode.trim() : form.topicCode.trim() || undefined,
      regionCode: form.regionCode || undefined,
      ...(form.mapPeriod !== form.originalPeriod ? { mapPeriod: form.mapPeriod } : {}),
      sort: Number(form.sort) || 0,
      ...(serviceTime ? { serviceTime } : {}),
      remark: form.remark.trim() || undefined,
      deptIds: form.departmentScope === 'all' ? [] : [...form.deptIds],
    }
    let savedId = form.id
    let verifiedDetail: MapServiceItem | undefined
    if (editorMode.value === 'add') savedId = (await addMapService(payload))?.id
    else {
      await updateMapService({ id: form.id, ...payload, ...(boundary === '' ? { boundary } : {}) })
      if (form.mapPeriod !== form.originalPeriod || (originalTopicCode.value && !form.topicCode.trim())) {
        const saved = await getMapServiceDetail(form.id)
        verifiedDetail = saved
        if (form.mapPeriod !== form.originalPeriod && !('mapPeriod' in saved)) {
          throw new Error('更新已提交，但详情未返回 mapPeriod，无法确认所属期，请核对当前服务版本。')
        }
        if (form.mapPeriod !== form.originalPeriod && (saved.mapPeriod || '') !== form.mapPeriod) {
          throw new Error('更新已提交，但所属期与保存结果不一致，请检查后端版本和元数据配置。')
        }
        if (originalTopicCode.value && !form.topicCode.trim() && saved.topicCode?.trim()) throw new Error('更新已提交，但适用专题未清空，请联系后端检查 topicCode 空字符串更新支持。')
      }
    }
    editorOpen.value = false
    const message = editorMode.value === 'add' ? '地图服务已新增' : '地图服务已更新'
    const [issue] = await Promise.all([
      boundary === undefined ? '' : verifiedDetail
        ? matchesBoundary(boundary, verifiedDetail) ? '' : '服务详情中的覆盖边界与提交内容不一致'
        : verifyServiceBoundary(savedId, boundary),
      loadServices(true),
    ])
    if (errorMessage.value) return
    const row = boundary === undefined ? undefined : services.value.find(s => String(s.id) === String(savedId))
    if (issue) showError(new Error(message + '，' + issue))
    else if (row && boundary !== undefined && !matchesBoundary(boundary, row))
      showError(new Error(message + '，列表与详情的覆盖边界不一致，请刷新核对'))
    else showSuccess(message + (boundary === undefined ? '' : '，覆盖边界已核对'))
  } catch (error) {
    showError(error)
  } finally {
    busy.value = false
  }
}

function toggleService(row: MapServiceItem) {
  const nextStatus: 0 | 1 = Number(row.status) === 1 ? 0 : 1
  statusConfirm.value = { service: row, nextStatus, kind: 'home' }
}

/** 总状态启停：停用后该服务从所有业务下拉与业务接口消失，只在本页可见。 */
function toggleMasterStatus(row: MapServiceItem) {
  const nextStatus: 0 | 1 = Number(row.masterStatus) === 0 ? 1 : 0
  statusConfirm.value = { service: row, nextStatus, kind: 'master' }
}

async function confirmToggleService() {
  const pending = statusConfirm.value
  if (!pending) return
  busy.value = true
  try {
    if (pending.kind === 'master') {
      await updateMapServiceMasterStatus(pending.service.id, pending.nextStatus)
      showSuccess(`地图服务已${pending.nextStatus ? '启用' : '停用'}，停用后业务下拉不再显示`)
    } else {
      await updateMapServiceStatus(pending.service.id, pending.nextStatus)
      showSuccess(`地图服务已${pending.nextStatus ? '在首页展示' : '从首页隐藏'}`)
    }
    statusConfirm.value = undefined
    await loadServices(true)
  } catch (error) {
    showError(error)
  } finally {
    busy.value = false
  }
}

function removeService(row: MapServiceItem) {
  if (busy.value || deleteBusy.value) return
  errorMessage.value = ''
  notice.value = ''
  deleteTarget.value = row
}
async function confirmDeleteService() {
  const row = deleteTarget.value
  if (!row || deleteBusy.value || busy.value) return
  deleteBusy.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    await deleteMapService(row.id)
    deleteTarget.value = undefined
    showSuccess('地图服务已删除')
    await loadServices(true)
  } catch (error) {
    deleteTarget.value = undefined
    showError(error)
  } finally {
    deleteBusy.value = false
  }
}

onMounted(async () => { void loadPeriods(); await Promise.all([loadDepartments(), loadMapEnums(), loadRegions(), loadTopics()]); await loadServices() })
watch(() => user.activeDeptId, () => {
  services.value = []
  backfillOpen.value = false
  editorOpen.value = false
  deleteTarget.value = undefined
  void loadServices()
})
</script>

<template>
  <div class="map-service-panel">
    <OperationToast v-model="notice" type="success" />
    <OperationToast v-model="errorMessage" type="error" />
    <StatusConfirmDialog :open="!!deleteTarget" action="delete" subject="地图服务" :target="deleteTarget?.name || ''"
      description="删除后该地图服务将不再可用；若仍被业务关联，后端可能拒绝删除，请先解除关联。" :busy="deleteBusy"
      @cancel="deleteTarget = undefined" @confirm="confirmDeleteService" />
    <div v-if="metadataError" class="service-enum-warning" role="status">{{ metadataError }} <button type="button" @click="loadMapEnums">重试</button></div>
    <div v-if="topicError" class="service-enum-warning" role="status">{{ topicError }} <button type="button" @click="loadTopics">重试</button></div>

    <section class="service-overview">
      <article><span>服务总数</span><strong>{{ services.length }}</strong><small>当前查询结果</small></article>
      <article><span>首页展示</span><strong>{{ enabledCount }}</strong><small>进入首页图层列表</small></article>
      <article><span>首页隐藏</span><strong>{{ disabledCount }}</strong><small>仅从首页移除</small></article>
      <article><span>总停用</span><strong>{{ masterDisabledCount }}</strong><small>业务下拉不可见</small></article>
      <article><span>预置服务</span><strong>{{ presetCount }}</strong><small>系统内置地图资源</small></article>
    </section>

    <section class="service-card">
      <form class="service-filter" @submit.prevent="loadServices()">
        <input class="ui-filter-search" v-model.trim="filters.keyword" placeholder="搜索服务名称">
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="filters.topicCode" aria-label="筛选适用专题"><ElOption value="" label="全部专题" /><ElOption v-for="option in topicOptions" :key="option.value" :value="option.value" :label="option.label" /></ElSelect>
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="filters.dataType"><ElOption value="" label="全部数据类型" /><ElOption v-for="option in dataTypeOptions" :key="option.value" :value="option.value" :label="String(option.label)" /></ElSelect>
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="filters.status" aria-label="首页展示筛选"><ElOption value="" label="全部首页展示" /><ElOption :value="1" label="首页展示" /><ElOption :value="0" label="首页隐藏" /></ElSelect>
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="filters.masterStatus" aria-label="总状态筛选"><ElOption value="" label="全部总状态" /><ElOption :value="1" label="总启用" /><ElOption :value="0" label="总停用" /></ElSelect>
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="filters.cityCode" aria-label="市级行政区划" @change="changeCityFilter"><ElOption value="" label="全部市级" /><ElOption v-for="option in cityOptions" :key="option.value" :value="option.value" :label="String(option.label)" /></ElSelect>
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="filters.districtCode" aria-label="区县级行政区划" :disabled="!filters.cityCode" @change="loadServices()"><ElOption value="" label="全部区县" /><ElOption v-for="option in districtOptions" :key="option.value" :value="option.value" :label="String(option.label)" /></ElSelect>
        <button class="service-button service-button--primary" type="submit">查询</button>
        <button class="service-button" type="button" @click="resetFilters">重置</button>
        <div class="service-actions">
          <button v-if="user.currentUser?.role === 'ADMIN'" class="service-button" type="button" :disabled="busy || loading" @click="backfillOpen = true">补齐边界</button>
          <button class="service-button service-button--primary" type="button" :disabled="busy" @click="openEditor('add')">＋ 新增地图服务</button>
        </div>
      </form>
      <div ref="tableWrap" class="service-table-wrap">
        <table data-record-table="services">
          <thead><tr><th>服务名称</th><th>服务类型</th><th>数据类型</th><th>适用专题</th><th>服务地址</th><th>适用部门</th><th>服务时间</th><th>排序</th><th>总状态</th><th>首页展示</th><th>更新时间</th><th class="actions-column">操作</th></tr></thead>
          <tbody>
            <tr v-if="loading"><td colspan="12" class="empty-cell">正在加载地图服务…</td></tr>
            <tr v-else-if="!services.length"><td colspan="12" class="empty-cell">暂无符合条件的地图服务</td></tr>
            <tr v-for="(row, index) in services" v-else :key="row.id" :class="{ 'off-page': index < firstRow || index >= endRow }">
              <td><strong>{{ row.name }}</strong><small v-if="row.mapPeriod">所属期：{{ periodLabel(row.mapPeriod) }}</small><small>ID：{{ row.id }}</small></td>
              <td><span class="type-tag">{{ row.type || '未配置' }}</span></td>
              <td>{{ dataTypeOptions.find((option) => option.value === row.dataType)?.label || row.dataType || '-' }}
                <small v-if="row.dataType !== 'VECTOR' || row.boundaryGeojson" class="boundary-label" :data-state="boundaryLabels.get(row.id)">边界{{ boundaryLabels.get(row.id) }}</small>
              </td>
              <td>{{ topicLabel(row.topicCode) }}</td>
              <td><a :href="row.serviceUrl" target="_blank" rel="noopener noreferrer" :title="row.serviceUrl">{{ row.serviceUrl }}</a></td>
              <td><span class="department-summary" :title="departmentSummary(row)">{{ departmentSummary(row) }}</span></td>
              <td>{{ formatBeijingDateTime(row.serviceTime) }}</td>
              <td>{{ row.sort ?? 0 }}</td>
              <td><span class="service-status" :class="Number(row.masterStatus) === 0 ? 'off' : 'on'">{{ Number(row.masterStatus) === 0 ? '总停用' : '启用' }}</span></td>
              <td><span class="service-status" :class="Number(row.status) === 1 ? 'on' : 'off'">{{ Number(row.status) === 1 ? '展示' : '隐藏' }}</span></td>
              <td>{{ formatBeijingDateTime(row.updateTime || row.createTime) }}</td>
              <td class="row-actions"><button @click="openEditor('view', row)">详情</button><button @click="openEditor('edit', row)">编辑</button><button @click="toggleMasterStatus(row)">{{ Number(row.masterStatus) === 0 ? '总启用' : '总停用' }}</button><button @click="toggleService(row)">{{ Number(row.status) === 1 ? '首页隐藏' : '首页展示' }}</button><button class="danger" @click="removeService(row)">删除</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <footer class="service-pagination" aria-label="地图服务分页">
        <span class="page-record-count">共 <b>{{ services.length }}</b> 条记录　每页显示 <b>{{ endRow - firstRow }}</b> 条</span>
        <button type="button" :disabled="loading || !pageIndex" @click="changeServicePage(pageIndex - 1)">上一页</button>
        <b>{{ pageIndex + 1 }} / {{ pageStarts.length }}</b>
        <button type="button" :disabled="loading || pageIndex + 1 >= pageStarts.length" @click="changeServicePage(pageIndex + 1)">下一页</button>
      </footer>
    </section>

    <BoundaryBackfillDialog v-if="backfillOpen && user.currentUser?.role === 'ADMIN'" :services="services"
      :reload="() => loadServices(true)" @close="backfillOpen = false" />
    <div v-if="editorOpen" class="service-modal-mask" @mousedown.self="!busy && (editorOpen = false)">
      <section class="service-modal" role="dialog" aria-modal="true">
        <header><div><h2>{{ editorTitle }}</h2><p>地图服务注册信息</p></div><button type="button" :disabled="busy" @click="editorOpen = false">×</button></header>
        <form id="map-service-editor-form" @submit.prevent="submitService">
          <label><span>服务名称 *</span><input v-model.trim="form.name" maxlength="100" :disabled="editorMode === 'view'" required></label>
          <label v-if="editorMode !== 'view'"><span>服务类型 *</span><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="form.type" required aria-label="服务类型"><ElOption value="" disabled label="请选择服务类型" /><ElOption v-if="form.type && !serviceTypeOptions.some(option => option.value === form.type)" :value="form.type" :label="String(form.type) + '（原配置）'" /><ElOption v-for="option in serviceTypeOptions" :key="option.value" :value="option.value" :label="String(option.label)" /></ElSelect></label>
          <label v-else><span>服务类型</span><input :value="serviceTypeLabel(form.type)" readonly aria-readonly="true"></label>
          <label v-if="editorMode !== 'view'"><span>数据类型 *</span><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="form.dataType" required aria-label="数据类型"><ElOption value="" disabled label="请选择数据类型" /><ElOption v-if="form.dataType && !dataTypeOptions.some(option => option.value === form.dataType)" :value="form.dataType" :label="String(form.dataType) + '（原配置）'" /><ElOption v-for="option in dataTypeOptions" :key="option.value" :value="option.value" :label="String(option.label)" /></ElSelect></label>
          <label v-else><span>数据类型</span><input :value="dataTypeOptions.find((option) => option.value === form.dataType)?.label || form.dataType || '-'" readonly aria-readonly="true"></label>
          <label class="wide"><span>适用专题</span><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="form.topicCode" :disabled="editorMode === 'view'" aria-label="适用专题"><ElOption value="" label="部门通用" /><ElOption v-if="form.topicCode && !topicOptions.some(option => option.value === form.topicCode)" :value="form.topicCode" :label="topicLabel(form.topicCode)" disabled /><ElOption v-for="option in topicOptions" :key="option.value" :value="option.value" :label="option.label" /></ElSelect></label>
          <div class="wide region-field"><span class="region-field__label">所属行政区划</span><div v-if="regionLevels.length" class="region-levels"><span class="region-province" title="按业务口径固定为江苏省，不可修改">江苏省</span><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-for="(level, index) in regionLevels.slice(1)" :key="index" :model-value="level.value" :disabled="editorMode === 'view'" :aria-label="['市级行政区划', '区县行政区划'][index] || '下级行政区划'" @change="selectRegionLevel(String($event), level.parent)"><ElOption value="" :label="String(['请选择市级', '请选择区县'][index] || '请选择下级')" /><ElOption v-for="option in level.options" :key="option.value" :value="option.value" :label="String(option.label)" /></ElSelect></div><p v-if="form.regionCode && !regionResolved" class="department-hint">当前编码：{{ form.regionCode }}（未在可用区划中找到）</p><small v-if="regionError" class="department-hint">{{ regionError }} <button type="button" @click="loadRegions">重试</button></small><small v-else-if="editorMode === 'edit' && originalRegionCode" class="department-hint">现有行政区划可修改；更新接口暂不支持清空。</small></div>
          <div class="wide region-field">
            <span class="region-field__label">所属期</span>
            <ElSelect v-model="form.mapPeriod" :empty-values="[null, undefined]" filterable
              class="system-select" popper-class="system-select-options" aria-label="所属期"
              :loading="periodLoading" :disabled="editorMode === 'view'">
              <ElOption value="" label="未分组" />
              <ElOption v-if="form.originalPeriod && !periodOptions.some(item => item.code === form.originalPeriod)"
                :value="form.originalPeriod" :label="form.originalPeriod + '（原配置）'" disabled />
              <ElOption v-for="item in periodOptions" :key="item.code" :value="item.code" :label="item.name" />
            </ElSelect>
            <small v-if="periodError" class="department-hint">{{ periodError }} <button type="button" @click="loadPeriods">重试</button></small>
          </div>
          <label class="wide"><span>服务地址 *</span><textarea v-model.trim="form.serviceUrl" maxlength="500" :disabled="editorMode === 'view'" required></textarea><small v-if="editorMode !== 'view'" class="department-hint">GeoServer 请按发布协议选择 WMS / WMTS，可填写服务入口或 GetCapabilities 地址；多个图层时指定 layers / LAYER，WMTS 可用 TILEMATRIXSET 指定矩阵集。ArcGIS 请填写 MapServer / ImageServer 服务根地址。</small></label>
          <div v-if="serviceUrlWarnings.length" class="wide service-config-warnings" role="status"><p v-for="warning in serviceUrlWarnings" :key="warning">{{ warning }}</p></div>
          <label><span>排序</span><input v-model.number="form.sort" type="number" :disabled="editorMode === 'view'"></label>
          <label><span>服务时间</span><input v-model="form.serviceTime" :type="form.dateOnly ? 'date' : 'datetime-local'" :disabled="editorMode === 'view'"></label>
          <label v-if="editorMode === 'view'"><span>总状态</span><input :value="Number(form.masterStatus) === 0 ? '总停用（业务下拉不可见）' : '启用'" disabled></label>
          <label v-if="editorMode === 'view'"><span>首页展示</span><input :value="form.status === 1 ? '展示' : '隐藏'" disabled></label>
          <fieldset class="department-selector wide">
            <legend>适用部门</legend>
            <div class="department-scope">
              <label><input v-model="form.departmentScope" type="radio" value="all" :disabled="editorMode === 'view'"><span>全部部门</span></label>
              <label><input v-model="form.departmentScope" type="radio" value="selected" :disabled="editorMode === 'view'"><span>指定部门</span></label>
            </div>
            <p v-if="form.departmentScope === 'all'" class="department-hint">所有部门登录后均可使用此服务。</p>
            <template v-else>
              <p v-if="departmentsLoading" class="department-hint">正在读取部门…</p>
              <p v-if="departmentsError" class="department-hint department-hint--error">部门列表读取失败：{{ departmentsError }} <button v-if="editorMode !== 'view'" type="button" @click="loadDepartments">重试</button></p>
              <div v-if="selectableDepartments.length" class="department-options">
                <label v-for="department in selectableDepartments" :key="department.deptId">
                  <input type="checkbox" :checked="form.deptIds.includes(department.deptId)" :disabled="editorMode === 'view'" @change="toggleDepartment(department.deptId, ($event.target as HTMLInputElement).checked)">
                  <span>{{ department.deptName }}</span>
                </label>
              </div>
              <p v-else-if="!departmentsLoading && !departmentsError" class="department-hint">暂无可选部门。</p>
              <p v-if="editorMode !== 'view'" class="department-hint">已选择 {{ form.deptIds.length }} 个部门；请至少选择一个。</p>
            </template>
          </fieldset>
          <div class="wide coverage-field">
            <div class="coverage-head">
              <strong>覆盖边界</strong>
              <small>{{ form.clearBoundary ? '保存后清空' : draft.geometry?.type || draft.label }}</small>
              <label v-if="editorMode === 'edit' && form.originalBoundary.trim()">
                <input v-model="form.clearBoundary" type="checkbox" :disabled="busy">清空覆盖边界
              </label>
            </div>
            <p v-if="listMismatch" class="boundary-error">列表和详情的边界不一致，下方显示详情，请核对后再修改。</p>
            <template v-if="editorMode !== 'view'">
              <p>粘贴 WGS84 经纬度 GeoJSON，支持 Polygon、MultiPolygon 或单个面要素。<br>已关联影像会同步更新边界，不能清空。</p>
              <textarea v-if="!form.clearBoundary" v-model="form.boundaryText" aria-label="覆盖边界 GeoJSON"
                spellcheck="false" :disabled="busy" placeholder="可选，坐标按经度、纬度排列，首尾点须重合" @input="errorMessage = ''"></textarea>
              <p v-else class="boundary-error">保存后该服务将退出区域演变，取消勾选可保留边界。</p>
            </template>
            <p v-if="draft.error" class="boundary-error" role="alert">{{ draft.error }}</p>
            <ImageryPreview v-if="draft.geometry" :boundary="draft.geometry" />
            <details v-if="editorMode === 'view' && form.originalBoundary">
              <summary>查看 GeoJSON</summary>
              <textarea readonly :value="form.originalBoundary" aria-label="覆盖边界 GeoJSON"></textarea>
            </details>
          </div>
          <label class="wide"><span>备注</span><textarea v-model.trim="form.remark" maxlength="255" :disabled="editorMode === 'view'"></textarea></label>
          <label v-if="editorMode === 'view'"><span>创建时间</span><input :value="formatBeijingDateTime(form.createTime)" disabled></label>
          <label v-if="editorMode === 'view'"><span>更新时间</span><input :value="formatBeijingDateTime(form.updateTime)" disabled></label>
        </form>
        <footer><button type="button" :disabled="busy" @click="editorOpen = false">{{ editorMode === 'view' ? '关闭' : '取消' }}</button><button v-if="editorMode !== 'view'" class="primary" type="submit" form="map-service-editor-form" :disabled="busy">{{ busy ? '保存中…' : '保存' }}</button></footer>
      </section>
    </div>

    <div v-if="statusConfirm" class="status-confirm-mask" @mousedown.self="!busy && (statusConfirm = undefined)">
      <section class="status-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="status-confirm-title">
        <div class="status-confirm-icon" :class="statusConfirm.nextStatus ? 'enable' : 'disable'">{{ statusConfirm.nextStatus ? '✓' : '!' }}</div>
        <div class="status-confirm-copy">
          <h3 id="status-confirm-title">{{ statusConfirm.kind === 'master' ? `确认${statusConfirm.nextStatus ? '总启用' : '总停用'}地图服务` : `确认${statusConfirm.nextStatus ? '在首页展示' : '从首页隐藏'}地图服务` }}</h3>
          <template v-if="statusConfirm.kind === 'master'">
            <p v-if="statusConfirm.nextStatus">总启用后，该服务会重新出现在区划树、空间分析、识别与参考影像等业务下拉中。</p>
            <p v-else>总停用后，该服务将从区划树、空间分析、识别与参考影像等<strong>所有业务下拉与业务接口</strong>中消失，仅在本管理页可见并可随时重新启用；已有业务数据和配置不会删除。</p>
          </template>
          <template v-else>
            <p v-if="statusConfirm.nextStatus">在首页展示后，该服务会出现在首页图层管理中。</p>
            <p v-else>从首页隐藏后，该服务不再出现在首页图层管理中；<strong>智能研判等业务下拉仍可查询使用</strong>，不会影响业务调用。</p>
          </template>
          <div class="status-confirm-service"><span>服务名称</span><strong>{{ statusConfirm.service.name }}</strong></div>
        </div>
        <footer><button type="button" :disabled="busy" @click="statusConfirm = undefined">取消</button><button type="button" class="confirm" :class="statusConfirm.nextStatus ? 'enable' : 'disable'" :disabled="busy" @click="confirmToggleService">{{ busy ? '处理中…' : `确认${statusConfirm.nextStatus ? '启用' : '停用'}` }}</button></footer>
      </section>
    </div>
  </div>
</template>

<style scoped>
.region-field__label { display: block; margin-bottom: 7px; color: #85aab8; font-size: 13px; }
.region-levels { display: flex; flex-wrap: wrap; gap: 10px; }
.region-levels .region-province { flex: 1 1 160px; min-width: 0; display: flex; align-items: center; min-height: 42px; padding: 0 11px; box-sizing: border-box; color: #9dc3d1; background: #102c3b; border: 1px solid #286078; border-radius: 3px; font-size: 14px; cursor: default; }
.service-modal .region-levels select { flex: 1 1 160px; min-width: 0; width: auto; cursor: pointer; }
.service-modal .region-levels select:focus-visible { outline: 2px solid #39c6e9; outline-offset: 1px; }
.region-field .department-hint { display: block; margin-top: 7px; }
.region-tree-panel { border-bottom: 1px solid #173e51; background: #0a2435; color: #c4dae3; }
.region-tree-panel summary { padding: 12px 14px; cursor: pointer; color: #d9f4fc; font-size: 14px; }
.region-tree-panel summary small { margin-left: 8px; color: #78a7b8; font-size: 12px; }
.region-tree-groups { display: flex; flex-wrap: wrap; gap: 12px; padding: 0 14px 14px; }
.region-tree-groups section { min-width: 220px; flex: 1; padding: 12px; border: 1px solid #20546a; border-radius: 4px; background: #071d2b; }
.region-tree-groups strong { display: block; margin-bottom: 8px; color: #e6f8fc; }
.region-tree-node { display: flex; justify-content: space-between; gap: 12px; padding-top: 5px; padding-bottom: 5px; font-size: 13px; }
.region-tree-groups small, .region-tree-empty { color: #80a8b8; }
.region-tree-empty { padding: 0 14px 14px; font-size: 13px; }
.region-tree-empty button { color: #69d6f1; border: 0; background: transparent; cursor: pointer; }
.map-service-panel{display:flex;flex-direction:column;height:100%;color:#dceef5}
.map-service-panel > :not(.service-card){flex:none}.service-modal h2,.service-modal p{margin:0}.service-button{min-height:40px;padding:0 17px;color:#a9d3e2;background:#0b2b3e;border:1px solid #28657d;border-radius:3px;font-size:14px;cursor:pointer}.service-button--primary{color:#fff;background:linear-gradient(135deg,#1488b5,#16a9c6);border-color:#42cbe9}/* 五项统计固定一行显示，高度压缩到 62px 以内，避免挤出第二行。 */
.service-overview{margin-bottom:18px;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}.service-overview article{min-width:0;min-height:62px;padding:9px 14px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-content:center;gap:2px 10px;background:linear-gradient(135deg,#0c2b3f,#092334);border:1px solid #1b526a;border-radius:5px}.service-overview span{min-width:0;overflow:hidden;color:#77a4b5;font-size:12px;text-overflow:ellipsis;white-space:nowrap}.service-overview strong{grid-row:1/3;grid-column:2;align-self:center;color:#61d8f3;font-size:24px;line-height:1}.service-overview small{margin-top:0;overflow:hidden;color:#5f8797;font-size:12px;text-overflow:ellipsis;white-space:nowrap}@media(max-width:1180px){.service-overview{grid-template-columns:repeat(3,minmax(0,1fr))}.service-overview article:last-child{grid-column:span 1}}.service-card{display:grid;grid-template-rows:auto minmax(160px,1fr) auto;grid-template-columns:minmax(0,1fr);flex:1;min-height:0;overflow:auto;background:#0b2638e8;border:1px solid #1b536b;border-radius:6px;box-shadow:0 12px 30px #00121d44}.service-filter{padding:13px;display:grid;grid-template-columns:repeat(7,minmax(0,1fr)) auto auto auto;gap:9px;background:#0a2435;border-bottom:1px solid #173e51}.service-actions{display:flex;gap:10px;white-space:nowrap}
.service-filter input,.service-filter select{width:100%;min-height:40px;padding:0 11px;box-sizing:border-box;color:#e9f8fc;background:#071d2b;border:1px solid #20546a;border-radius:3px;font-size:13px}.service-table-wrap{min-height:0;overflow:auto}.service-table-wrap table{width:100%;min-width:1180px;border-collapse:collapse;font-size:13px}.service-table-wrap th{height:44px;padding:0 12px;position:sticky;top:0;z-index:1;color:#78a7b8;background:#081f2e;text-align:left;font-weight:500}.service-table-wrap td{height:58px;max-width:300px;padding:8px 12px;color:#c4dae3;border-top:1px solid #153d50}.service-table-wrap tbody tr:hover{background:#0f3043}.service-table-wrap td strong,.service-table-wrap td small{display:block}.service-table-wrap td strong{color:#edfaff;font-weight:500}.service-table-wrap td small{margin-top:4px;color:#668d9d;font-size:12px}.service-table-wrap td a{display:block;overflow:hidden;color:#5fc9e7;text-overflow:ellipsis;white-space:nowrap}.type-tag{padding:4px 7px;color:#76d6ed;background:#123d51;border-radius:3px;font-size:12px}.service-status{padding:3px 8px;border-radius:3px;font-size:12px}.service-status.on{color:#79e5c4;background:#174a43}.service-status.off{color:#e9a4ad;background:#512b34}.row-actions{white-space:nowrap}.row-actions button{padding:3px 6px;color:#77d6f1;background:transparent;border:0;font-size:12px;cursor:pointer}.row-actions button.danger{color:#ef8794}.empty-cell{height:260px!important;color:#6f98a8!important;text-align:center!important}.service-message{position:fixed;top:82px;left:50%;z-index:120;max-width:560px;padding:11px 40px 11px 16px;transform:translateX(-50%);color:#fff;border-radius:4px;box-shadow:0 10px 30px #00131faa;font-size:13px}.service-message--success{background:#167b6a;border:1px solid #42c9a8}.service-message--error{background:#8e3544;border:1px solid #e26d7b}.service-message button{position:absolute;top:4px;right:7px;color:#fff;background:transparent;border:0;font-size:20px;cursor:pointer}.service-modal-mask{position:fixed;inset:0;z-index:110;padding:30px;display:grid;place-items:center;background:#00111ccc;backdrop-filter:blur(3px)}.service-modal{width:min(760px,95vw);max-height:92vh;overflow:auto;background:#0b2638;border:1px solid #2583a5;border-radius:7px;box-shadow:0 22px 70px #000b}.service-modal>header{padding:18px 22px;display:flex;justify-content:space-between;align-items:center;background:#0d3045;border-bottom:1px solid #205f78}.service-modal h2{color:#fff;font-size:22px}.service-modal header p{margin-top:4px;color:#6f9bab;font-size:13px}.service-modal header button{width:32px;height:32px;color:#9fc5d2;background:transparent;border:0;font-size:24px;cursor:pointer}.service-modal form{padding:22px;display:grid;grid-template-columns:1fr 1fr;gap:16px}.service-modal label span{display:block;margin-bottom:7px;color:#85aab8;font-size:13px}.service-modal input,.service-modal select,.service-modal textarea{width:100%;min-height:42px;padding:0 11px;box-sizing:border-box;color:#e9f8fc;background:#071d2b;border:1px solid #20546a;border-radius:3px;font-size:14px}.service-modal textarea{min-height:82px;padding-top:9px;resize:vertical}.service-modal input:disabled,.service-modal select:disabled,.service-modal textarea:disabled{color:#7894a0;background:#102530}.service-modal .wide{grid-column:1/-1}.service-modal form>footer{grid-column:1/-1;display:flex;justify-content:flex-end;gap:10px}.service-modal form>footer button{min-height:40px;padding:0 18px;color:#aedbea;background:#0a2738;border:1px solid #276781;border-radius:3px;cursor:pointer}.service-modal form>footer .primary{color:#fff;background:linear-gradient(135deg,#1488b5,#16a9c6);border-color:#42cbe9}.service-modal form>footer button:disabled{opacity:.5;cursor:wait}@media(max-width:1500px){.service-filter{grid-template-columns:repeat(5,minmax(0,1fr))}}
@media(max-width:1000px){.service-overview{grid-template-columns:repeat(2,1fr)}.service-filter{grid-template-columns:1fr 140px}}@media(max-width:620px){.service-filter{max-height:30dvh;overflow:auto}.service-overview,.service-filter,.service-modal form{grid-template-columns:1fr}.service-modal .wide,.service-modal form>footer{grid-column:auto}}
.service-table-wrap table{min-width:1620px;table-layout:fixed}
.service-table-wrap td{overflow-wrap:anywhere}
.service-table-wrap:not(.is-measuring) .off-page{display:none}
.service-table-wrap{scrollbar-gutter:stable}
@media(max-width:1180px){
  .map-service-panel .service-overview{grid-template-columns:repeat(5,minmax(100px,1fr));overflow-x:auto}
  .map-service-panel .service-filter{grid-template-columns:repeat(7,minmax(135px,1fr)) auto auto auto;overflow-x:auto;max-height:none}
  .service-filter button{white-space:nowrap}
}
.service-pagination{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;padding:10px 16px;border-top:1px solid var(--ui-divider);color:var(--ui-muted);font-size:12px}
.service-pagination b{color:var(--ui-text)}
.service-pagination button{padding:6px 12px;border:1px solid var(--ui-border);border-radius:4px;background:var(--ui-input);color:var(--ui-text);cursor:pointer}
.service-pagination button:disabled{opacity:.45;cursor:default}
.service-pagination button:enabled:hover{color:var(--ui-action);border-color:currentColor}.service-table-wrap th{white-space:nowrap}.service-table-wrap td:nth-child(7),.service-table-wrap td:nth-child(9),.service-table-wrap td:nth-child(10){white-space:nowrap}
.department-summary{display:block;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#99d8e8}.department-selector{min-width:0;margin:0;padding:13px 15px 14px;border:1px solid #20546a;border-radius:4px;background:#092334}.department-selector legend{padding:0 6px;color:#a6d3e1;font-size:13px;font-weight:700}.department-scope{display:flex;flex-wrap:wrap;gap:10px}.department-scope label,.department-options label{display:flex;align-items:center;gap:8px;cursor:pointer}.department-scope label{min-height:36px;padding:0 13px;color:#d9edf4;background:#0b2c40;border:1px solid #26617a;border-radius:4px}.service-modal .department-selector input[type=radio],.service-modal .department-selector input[type=checkbox]{width:16px;height:16px;min-height:0;flex:none;margin:0;padding:0;accent-color:#24b7d6}.service-modal .department-selector label span{display:inline;margin:0;color:inherit;font-size:13px}.department-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:10px;max-height:170px;overflow-y:auto}.department-options label{min-width:0;min-height:36px;padding:6px 9px;box-sizing:border-box;color:#c7e1e9;background:#0c2b3d;border:1px solid #1b4e64;border-radius:4px}.department-options label:hover{border-color:#40a9c4;background:#10374d}.department-options label span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.department-hint{margin:9px 0 0;color:#7ba4b5;font-size:12px;line-height:1.5}.department-hint--error{color:#ef9da9}.department-hint button{padding:0 4px;color:#65d4eb;background:transparent;border:0;cursor:pointer}@media(max-width:620px){.department-options{grid-template-columns:repeat(2,minmax(0,1fr))}}
.status-confirm-mask{position:fixed;inset:0;z-index:130;padding:24px;display:grid;place-items:center;background:#00111cc7;backdrop-filter:blur(4px)}.status-confirm-dialog{width:min(510px,calc(100vw - 40px));display:grid;grid-template-columns:58px minmax(0,1fr);gap:16px;padding:24px 24px 0;color:#c7e0e9;background:linear-gradient(145deg,#0d3045,#081f2f);border:1px solid #26718b;border-radius:8px;box-shadow:0 24px 70px #000c}.status-confirm-icon{width:54px;height:54px;display:grid;place-items:center;border-radius:50%;font-size:25px;font-weight:800}.status-confirm-icon.enable{color:#70ebc5;background:#123f3b;border:1px solid #2a9b7d;box-shadow:0 0 18px #2fd3a333}.status-confirm-icon.disable{color:#ffc07a;background:#48351f;border:1px solid #b97a34;box-shadow:0 0 18px #e6974033}.status-confirm-copy h3{margin:1px 0 8px;color:#f1fbff;font-size:22px}.status-confirm-copy>p{margin:0;color:#8fb2c0;font-size:13px;line-height:1.7}.status-confirm-service{margin-top:16px;padding:11px 13px;display:grid;grid-template-columns:78px minmax(0,1fr);align-items:center;gap:10px;background:#071c2a;border:1px solid #17475b;border-radius:4px}.status-confirm-service span{color:#668e9e;font-size:12px}.status-confirm-service strong{overflow:hidden;color:#dff7ff;font-size:13px;text-overflow:ellipsis;white-space:nowrap}.status-confirm-dialog>footer{grid-column:1/-1;margin:6px -24px 0;padding:14px 24px;display:flex;justify-content:flex-end;gap:10px;background:#071c2a;border-top:1px solid #17475b;border-radius:0 0 8px 8px}.status-confirm-dialog footer button{min-width:92px;height:38px;padding:0 17px;color:#a9d3e2;background:#0b2b3e;border:1px solid #28657d;border-radius:4px;font-size:14px;font-weight:700;cursor:pointer}.status-confirm-dialog footer button.confirm.enable{color:#fff;background:linear-gradient(135deg,#168e79,#20af91);border-color:#4bd0b3}.status-confirm-dialog footer button.confirm.disable{color:#fff;background:linear-gradient(135deg,#a96628,#d48235);border-color:#e9a258}.status-confirm-dialog footer button:disabled{opacity:.55;cursor:wait}
.service-modal{display:flex;flex-direction:column;overflow:hidden;max-height:calc(100vh - 48px)}
.service-modal>header,.service-modal>footer{flex:none}
.service-modal>form{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.service-modal>footer{display:flex;justify-content:flex-end;gap:10px;border-top:1px solid #285468}
.service-modal>footer button{min-height:40px;padding:0 18px;color:#aedbea;background:#0a2738;border:1px solid #276781;border-radius:3px;cursor:pointer}
.service-modal>footer .primary{color:#fff;background:linear-gradient(135deg,#1488b5,#16a9c6);border-color:#42cbe9}
.service-modal>footer button:disabled{opacity:.5;cursor:wait}
.service-modal input[readonly]{color:#d7ecf3;background:#102c3b;border-color:#286078;cursor:default}
.service-config-warnings{padding:10px 12px;color:#f2ce91;background:#47381d66;border:1px solid #8b713d;border-radius:4px;font-size:12px;line-height:1.7}.service-config-warnings p+p{margin-top:7px}
.service-enum-warning{margin-bottom:12px;padding:10px 13px;color:#f2ce91;background:#47381d66;border:1px solid #8b713d;border-radius:4px;font-size:13px}.service-enum-warning button{margin-left:8px;color:#eafaff;background:transparent;border:0;text-decoration:underline;cursor:pointer}
.service-table-wrap td .boundary-label {color:#eac082}
.service-table-wrap td .boundary-label[data-state="已配置"] {color:#55d7be}
.service-table-wrap td .boundary-label[data-state="格式异常"] {color:#ff98a1}
.coverage-field {display:grid;gap:10px;padding:14px;border:1px solid var(--ui-border);border-radius:10px;background:#09263766;color:var(--ui-muted);font-size:13px;line-height:1.6}
.coverage-head,.coverage-head label {display:flex;gap:8px;align-items:center}
.coverage-head strong {color:var(--ui-text)}
.coverage-head label {margin-left:auto;cursor:pointer}
.coverage-head label input {min-height:0;width:auto;accent-color:#1488b5}
.coverage-field summary {cursor:pointer}
.coverage-field .boundary-error {color:#ffc580}
.coverage-field textarea {font-family:monospace;overflow-wrap:anywhere}
.coverage-field textarea:focus {outline:2px solid #34c9df;outline-offset:1px}
</style>
