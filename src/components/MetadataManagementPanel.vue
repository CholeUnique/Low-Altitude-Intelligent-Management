<script setup lang="ts">
import PanelListPager from '@/components/PanelListPager.vue'
import { usePanelList } from '@/composables/usePanelList'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import {
  addMetadataItem,
  addMetadataType,
  addSceneAbnormalType,
  deleteSceneAbnormalType,
  deleteMetadataItem,
  deleteMetadataType,
  getMetadataItemDetail,
  getMetadataItems,
  getMetadataOptions,
  getMetadataTree,
  getMetadataTypeDetail,
  getMetadataTypes,
  getSceneAbnormalTypes,
  updateMetadataItem,
  updateMetadataItemStatus,
  updateMetadataType,
  updateMetadataTypeStatus,
  updateSceneAbnormalType,
  updateSceneAbnormalTypeStatus,
  type MetadataItem,
  type MetadataOption,
  type MetadataTreeNode,
  type MetadataType,
} from '@/api/metadata'

type EditorMode = 'add' | 'edit' | 'view'

const props = defineProps<{ sceneCode?: string; sceneName?: string }>()
const scopedTypeCode = computed(() => props.sceneCode ? `ABNORMAL_TYPE_${props.sceneCode}` : '')
const isSceneScoped = computed(() => Boolean(scopedTypeCode.value))

const types = ref<MetadataType[]>([])
const listPanel = ref<HTMLElement>()
const { page: listPage, size: listSize, rows: listRows, reset: resetList } = usePanelList(listPanel, types, ':scope > article')
const items = ref<MetadataItem[]>([])
const treeNodes = ref<MetadataTreeNode[]>([])
const optionNodes = ref<MetadataOption[]>([])
const itemView = ref<'list' | 'tree' | 'options'>('list')
const selectedTypeId = ref('')
const typeLoading = ref(false)
const itemLoading = ref(false)
const busy = ref(false)
const notice = ref('')
const errorMessage = ref('')
const typeFilters = reactive<{ keyword: string; status: number | '' }>({ keyword: '', status: '' })
const itemFilters = reactive<{ keyword: string; status: number | ''; parentId: string }>({ keyword: '', status: '', parentId: '' })

const selectedType = computed(() => types.value.find((item) => String(item.id) === selectedTypeId.value))
const parentOptions = computed(() => items.value.filter((item) => item.level < (selectedType.value?.maxLevel || Number.MAX_SAFE_INTEGER)))

interface FlatNode {
  id: string
  code: string
  name: string
  depth: number
  status?: number
  childCount: number
}

function flattenNodes(nodes: Array<MetadataTreeNode | MetadataOption>, depth = 0): FlatNode[] {
  return nodes.flatMap((node) => [
    {
      id: String(node.id),
      code: node.code,
      name: node.name,
      depth,
      status: 'status' in node ? node.status : undefined,
      childCount: node.children?.length || 0,
    },
    ...flattenNodes(node.children || [], depth + 1),
  ])
}

const flatTreeNodes = computed(() => flattenNodes(treeNodes.value))
const flatOptionNodes = computed(() => flattenNodes(optionNodes.value))
const enabledItemCount = computed(() => items.value.filter((item) => item.status !== 0).length)

function normalizeType(value: MetadataType): MetadataType {
  return { ...value, id: String(value.id) }
}

function normalizeItem(value: MetadataItem): MetadataItem {
  return {
    ...value,
    id: String(value.id),
    typeId: String(value.typeId),
    parentId: value.parentId == null ? '' : String(value.parentId),
  }
}

function showSuccess(message: string) {
  notice.value = message
  errorMessage.value = ''
}

function showError(error: unknown) {
  errorMessage.value = error instanceof Error ? error.message : '操作失败，请稍后重试'
  notice.value = ''
}

async function loadTypes(keepSelection = true) {
  typeLoading.value = true
  try {
    if (isSceneScoped.value) {
      await loadSceneItems()
      return
    }
    const result = await getMetadataTypes(typeFilters)
    if (!keepSelection) resetList()
    types.value = (result || []).map(normalizeType)
    if (!keepSelection || !types.value.some((item) => String(item.id) === selectedTypeId.value)) {
      selectedTypeId.value = types.value[0] ? String(types.value[0].id) : ''
    }
    await loadItems()
  } catch (error) {
    showError(error)
  } finally {
    typeLoading.value = false
  }
}

async function loadSceneItems() {
  const sceneCode = props.sceneCode?.trim()
  if (!sceneCode) {
    types.value = []
    items.value = []
    treeNodes.value = []
    optionNodes.value = []
    return
  }
  itemLoading.value = true
  try {
    const result = await getSceneAbnormalTypes(sceneCode)
    const typeCode = result.typeCode || `ABNORMAL_TYPE_${sceneCode}`
    const allItems = (result.items || []).map(normalizeItem)
    types.value = [{
      id: typeCode,
      code: typeCode,
      name: `异常类型-${props.sceneName || sceneCode}`,
      description: result.typeExists ? '当前场景专属异常类型池' : '首次新增异常类型时由后端自动创建专属类型池',
      maxLevel: 1,
      sort: 0,
      status: 1,
    }]
    selectedTypeId.value = typeCode
    const keyword = itemFilters.keyword.trim().toLowerCase()
    items.value = allItems.filter((item) => (!keyword || `${item.name} ${item.code}`.toLowerCase().includes(keyword))
      && (itemFilters.status === '' || Number(item.status) === Number(itemFilters.status)))
    treeNodes.value = allItems.map((item) => ({ ...item, children: [] }))
    optionNodes.value = (result.effectiveOptions || []).map((item) => ({ id: item.code, code: item.code, name: item.name, children: [] }))
  } finally {
    itemLoading.value = false
  }
}

async function loadItems() {
  if (isSceneScoped.value) {
    try {
      await loadSceneItems()
    } catch (error) {
      showError(error)
    }
    return
  }
  if (!selectedType.value) {
    items.value = []
    treeNodes.value = []
    optionNodes.value = []
    return
  }
  itemLoading.value = true
  try {
    const typeCode = selectedType.value.code
    const [itemResult, treeResult, optionResult] = await Promise.all([
      getMetadataItems({
        typeCode,
        keyword: itemFilters.keyword,
        status: itemFilters.status,
        parentId: itemFilters.parentId,
      }),
      getMetadataTree(typeCode, false),
      getMetadataOptions(typeCode),
    ])
    items.value = (itemResult || []).map(normalizeItem).filter((item) => !isSceneScoped.value || item.typeId === String(selectedType.value?.id))
    treeNodes.value = treeResult || []
    optionNodes.value = optionResult || []
  } catch (error) {
    showError(error)
  } finally {
    itemLoading.value = false
  }
}

async function selectType(row: MetadataType) {
  selectedTypeId.value = String(row.id)
  Object.assign(itemFilters, { keyword: '', status: '', parentId: '' })
  await loadItems()
}

const typeEditorOpen = ref(false)
const typeEditorMode = ref<EditorMode>('add')
const typeForm = reactive({ id: '', code: '', name: '', description: '', maxLevel: 0, sort: 0, status: 1 })
const typeEditorTitle = computed(() => ({ add: '新增元数据类型', edit: '编辑元数据类型', view: '元数据类型详情' })[typeEditorMode.value])

async function openTypeEditor(mode: EditorMode, row?: MetadataType) {
  if (isSceneScoped.value && row && row.code !== scopedTypeCode.value) return showError(new Error('只能维护当前场景的异常类型'))
  typeEditorMode.value = mode
  const scopedName = props.sceneName || props.sceneCode || ''
  Object.assign(typeForm, { id: '', code: scopedTypeCode.value, name: isSceneScoped.value ? `异常类型-${scopedName}`.slice(0, 100) : '', description: isSceneScoped.value ? `场景「${scopedName}」专属异常类型（biz_scene.scene_code=${props.sceneCode}）`.slice(0, 255) : '', maxLevel: isSceneScoped.value ? 1 : 0, sort: 0, status: 1 })
  if (row) {
    busy.value = true
    try {
      const detail = normalizeType(await getMetadataTypeDetail(String(row.id)))
      if (isSceneScoped.value && detail.code !== scopedTypeCode.value) throw new Error('只能维护当前场景的异常类型')
      Object.assign(typeForm, detail)
    } catch (error) {
      showError(error)
      return
    } finally {
      busy.value = false
    }
  }
  typeEditorOpen.value = true
}

async function submitType() {
  if (isSceneScoped.value && (typeForm.code !== scopedTypeCode.value || (typeEditorMode.value === 'add' && types.value.length))) return showError(new Error('只能创建当前场景的异常类型'))
  if (!/^[a-zA-Z0-9_]{2,50}$/.test(typeForm.code)) return showError(new Error('类型编码需为 2–50 位字母、数字或下划线'))
  if (!typeForm.name.trim()) return showError(new Error('请输入类型名称'))
  busy.value = true
  try {
    if (isSceneScoped.value && typeEditorMode.value !== 'add') {
      const current = await getMetadataTypeDetail(typeForm.id)
      if (current.code !== scopedTypeCode.value) throw new Error('只能维护当前场景的异常类型')
    }
    const common = {
      code: typeForm.code.trim(), name: typeForm.name.trim(), description: typeForm.description,
      maxLevel: Number(typeForm.maxLevel || 0), sort: Number(typeForm.sort || 0), status: Number(typeForm.status),
    }
    if (typeEditorMode.value === 'add') await addMetadataType(common)
    else await updateMetadataType({ id: typeForm.id, ...common })
    typeEditorOpen.value = false
    showSuccess(typeEditorMode.value === 'add' ? '元数据类型已新增' : '元数据类型已更新')
    await loadTypes()
  } catch (error) {
    showError(error)
  } finally {
    busy.value = false
  }
}

type StatusTarget =
  | { kind: 'type'; row: MetadataType; nextStatus: 0 | 1 }
  | { kind: 'item'; row: MetadataItem; nextStatus: 0 | 1 }

const statusTarget = ref<StatusTarget | null>(null)
const statusBusy = ref(false)
const statusSubject = computed(() => statusTarget.value?.kind === 'type' ? '元数据类型' : isSceneScoped.value ? '异常类型' : '元数据条目')

function toggleType(row: MetadataType) {
  statusTarget.value = { kind: 'type', row, nextStatus: row.status === 0 ? 1 : 0 }
}

async function confirmStatusChange() {
  const target = statusTarget.value
  if (!target || statusBusy.value) return
  statusBusy.value = true
  try {
    if (target.kind === 'type') {
      if (isSceneScoped.value && (await getMetadataTypeDetail(String(target.row.id))).code !== scopedTypeCode.value) throw new Error('只能维护当前场景的异常类型')
      await updateMetadataTypeStatus(String(target.row.id), target.nextStatus)
      showSuccess(`元数据类型已${target.nextStatus ? '启用' : '停用'}`)
      await loadTypes()
    } else {
      if (isSceneScoped.value) await updateSceneAbnormalTypeStatus(String(target.row.id), target.nextStatus)
      else await updateMetadataItemStatus(String(target.row.id), target.nextStatus)
      showSuccess(`${isSceneScoped.value ? '异常类型' : '元数据条目'}已${target.nextStatus ? '启用' : '停用'}`)
      await loadItems()
    }
    statusTarget.value = null
  } catch (error) {
    statusTarget.value = null
    showError(error)
  } finally {
    statusBusy.value = false
  }
}

type DeleteTarget =
  | { kind: 'type'; row: MetadataType; sceneCode: string }
  | { kind: 'item'; row: MetadataItem; sceneCode: string }
const deleteTarget = ref<DeleteTarget | null>(null)
const deleteBusy = ref(false)
const deleteSubject = computed(() => deleteTarget.value?.kind === 'type' ? '元数据类型' : isSceneScoped.value ? '异常类型' : '元数据条目')
const deleteDescription = computed(() => {
  if (deleteTarget.value?.kind === 'type') return '元数据类型下如仍存在条目，后端将拒绝删除，请先清理条目。'
  return isSceneScoped.value
    ? '异常类型删除后，历史数据中的类型翻译不受影响。'
    : '元数据条目下如仍存在子项，后端将拒绝删除，请先清理子项。'
})

function removeType(row: MetadataType) {
  if (busy.value || deleteBusy.value) return
  errorMessage.value = ''
  notice.value = ''
  deleteTarget.value = { kind: 'type', row, sceneCode: props.sceneCode || '' }
}

function removeItem(row: MetadataItem) {
  if (busy.value || deleteBusy.value) return
  errorMessage.value = ''
  notice.value = ''
  deleteTarget.value = { kind: 'item', row, sceneCode: props.sceneCode || '' }
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || deleteBusy.value || busy.value) return
  if ((props.sceneCode || '') !== target.sceneCode) {
    deleteTarget.value = null
    return
  }
  deleteBusy.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const subject = target.kind === 'type' ? '元数据类型' : isSceneScoped.value ? '异常类型' : '元数据条目'
    if (target.kind === 'type') {
      if (isSceneScoped.value && (await getMetadataTypeDetail(String(target.row.id))).code !== scopedTypeCode.value) throw new Error('只能维护当前场景的异常类型')
      await deleteMetadataType(String(target.row.id))
    } else if (isSceneScoped.value) {
      await deleteSceneAbnormalType(String(target.row.id))
    } else {
      await deleteMetadataItem(String(target.row.id))
    }
    deleteTarget.value = null
    showSuccess(`${subject}已删除`)
    if (target.kind === 'type') await loadTypes(false)
    else await loadItems()
  } catch (error) {
    deleteTarget.value = null
    showError(error)
  } finally {
    deleteBusy.value = false
  }
}

const itemEditorOpen = ref(false)
const itemEditorMode = ref<EditorMode>('add')
const itemForm = reactive({ id: '', typeId: '', parentId: '', code: '', name: '', sort: 0, remark: '' })
const itemEditorTitle = computed(() => ({ add: '新增元数据条目', edit: '编辑元数据条目', view: '元数据条目详情' })[itemEditorMode.value])

async function openItemEditor(mode: EditorMode, row?: MetadataItem) {
  if (!selectedType.value) return showError(new Error('请先选择元数据类型'))
  if (isSceneScoped.value && selectedType.value.code !== scopedTypeCode.value) return showError(new Error('只能维护当前场景的异常类型'))
  itemEditorMode.value = mode
  Object.assign(itemForm, { id: '', typeId: selectedTypeId.value, parentId: '', code: '', name: '', sort: 0, remark: '' })
  if (row) {
    busy.value = true
    try {
      const detail = isSceneScoped.value ? normalizeItem(row) : normalizeItem(await getMetadataItemDetail(String(row.id)))
      Object.assign(itemForm, detail)
    } catch (error) {
      showError(error)
      return
    } finally {
      busy.value = false
    }
  }
  itemEditorOpen.value = true
}

async function submitItem() {
  if (!selectedType.value || (isSceneScoped.value && selectedType.value.code !== scopedTypeCode.value)) return showError(new Error('只能维护当前场景的异常类型条目'))
  const codePattern = isSceneScoped.value ? /^[A-Z0-9_]{1,50}$/ : /^[a-zA-Z0-9_]{1,50}$/
  if (!(isSceneScoped.value && itemEditorMode.value === 'edit') && !codePattern.test(itemForm.code)) return showError(new Error(isSceneScoped.value ? '异常类型编码需为 1–50 位大写字母、数字或下划线' : '条目编码需为 1–50 位字母、数字或下划线'))
  if (!itemForm.name.trim()) return showError(new Error('请输入条目名称'))
  busy.value = true
  try {
    const editable = { code: itemForm.code.trim(), name: itemForm.name.trim(), sort: Number(itemForm.sort || 0), remark: itemForm.remark }
    if (isSceneScoped.value && itemEditorMode.value === 'add') {
      await addSceneAbnormalType({ sceneCode: props.sceneCode!, ...editable })
    } else if (isSceneScoped.value) {
      await updateSceneAbnormalType({ id: itemForm.id, name: editable.name, sort: editable.sort, remark: editable.remark })
    } else if (itemEditorMode.value === 'add') {
      await addMetadataItem({ ...editable, typeId: selectedTypeId.value, parentId: itemForm.parentId || undefined })
    } else {
      await updateMetadataItem({ id: itemForm.id, ...editable })
    }
    itemEditorOpen.value = false
    const subject = isSceneScoped.value ? '异常类型' : '元数据条目'
    showSuccess(itemEditorMode.value === 'add' ? `${subject}已新增` : `${subject}已更新`)
    await loadItems()
  } catch (error) {
    showError(error)
  } finally {
    busy.value = false
  }
}

function toggleItem(row: MetadataItem) {
  statusTarget.value = { kind: 'item', row, nextStatus: row.status === 0 ? 1 : 0 }
}

function parentName(parentId?: string) {
  if (!parentId || parentId === '0') return '一级条目'
  return items.value.find((item) => String(item.id) === String(parentId))?.name || parentId
}

onMounted(() => void loadTypes(false))
watch(() => props.sceneCode, () => {
  if (!deleteBusy.value) deleteTarget.value = null
  if (isSceneScoped.value) void loadTypes(false)
})
</script>

<template>
  <div class="metadata-panel" :class="{ 'metadata-panel--scene': isSceneScoped }">
    <OperationToast v-model="notice" type="success" />
    <OperationToast v-model="errorMessage" type="error" />

    <div class="metadata-layout">
      <section v-if="!isSceneScoped" class="metadata-card type-card">
        <header>
          <div><h3>{{ isSceneScoped ? '场景专属类型' : '元数据类型' }}</h3><span>{{ types.length }} 项</span></div>
          <button v-if="!isSceneScoped || !types.length" class="metadata-button metadata-button--primary" type="button" @click="openTypeEditor('add')">＋ 新增类型</button>
        </header>
        <form v-if="!isSceneScoped" class="metadata-filter type-filter" @submit.prevent="loadTypes(false)">
          <input class="ui-filter-search" v-model.trim="typeFilters.keyword" placeholder="搜索类型名称或编码">
          <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="typeFilters.status"><ElOption value="" label="全部状态" /><ElOption :value="1" label="启用" /><ElOption :value="0" label="停用" /></ElSelect>
          <button type="submit">查询</button>
        </form>
        <div ref="listPanel" class="type-list">
          <div v-if="typeLoading" class="metadata-empty">正在加载元数据类型…</div>
          <div v-else-if="!types.length" class="metadata-empty">{{ isSceneScoped ? '当前场景尚未配置异常类型，请先新增类型' : '暂无元数据类型' }}</div>
          <article v-for="row in listRows" v-else :key="row.id" :class="{ active: String(row.id) === selectedTypeId }" @click="selectType(row)">
            <div class="type-title"><strong>{{ row.name }}</strong><span class="metadata-status" :class="row.status === 0 ? 'off' : 'on'">{{ row.status === 0 ? '停用' : '启用' }}</span></div>
            <code>{{ row.code }}</code><p>{{ row.description || '暂无描述' }}</p>
            <footer><span>最大层级：{{ row.maxLevel === 0 ? '不限' : row.maxLevel }}</span><span>排序：{{ row.sort ?? 0 }}</span></footer>
            <div class="type-actions" @click.stop><button @click="openTypeEditor('view', row)">详情</button><button @click="openTypeEditor('edit', row)">编辑</button><button @click="toggleType(row)">{{ row.status === 0 ? '启用' : '停用' }}</button><button class="danger" @click="removeType(row)">删除</button></div>
          </article>
        </div>
        <PanelListPager v-model="listPage" :total="types.length" :size="listSize" aria-label="元数据类型分页" />
      </section>

      <section class="metadata-card item-card">
        <header class="item-card-header">
          <div><h3>{{ isSceneScoped ? `${props.sceneName || props.sceneCode} · 异常类型数据` : selectedType ? `${selectedType.name} · 条目` : '元数据条目' }}</h3><span>{{ items.length }} 项</span></div>
          <div class="item-header-actions">
            <div class="view-switch"><button :class="{ active: itemView === 'list' }" type="button" @click="itemView = 'list'">条目管理</button><button :class="{ active: itemView === 'tree' }" type="button" @click="itemView = 'tree'">层级树</button><button :class="{ active: itemView === 'options' }" type="button" @click="itemView = 'options'">下拉预览</button></div>
            <button class="metadata-button metadata-button--primary" type="button" :disabled="!selectedType" @click="openItemEditor('add')">＋ {{ isSceneScoped ? '新增异常类型' : '新增条目' }}</button>
            <slot />
          </div>
        </header>
        <div v-if="selectedType" class="metadata-overview"><div><span>全部条目</span><strong>{{ items.length }}</strong></div><div><span>启用条目</span><strong>{{ enabledItemCount }}</strong></div><div><span>层级节点</span><strong>{{ flatTreeNodes.length }}</strong></div><div><span>业务可选项</span><strong>{{ flatOptionNodes.length }}</strong></div></div>
        <form v-if="itemView === 'list'" class="metadata-filter item-filter" @submit.prevent="loadItems">
          <input class="ui-filter-search" v-model.trim="itemFilters.keyword" placeholder="搜索条目名称或编码">
          <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-if="!isSceneScoped" v-model="itemFilters.parentId"><ElOption value="" label="全部层级" /><ElOption value="0" label="仅一级条目" /><ElOption v-for="item in items" :key="item.id" :value="item.id" :label="String(item.name)" /></ElSelect>
          <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="itemFilters.status"><ElOption value="" label="全部状态" /><ElOption :value="1" label="启用" /><ElOption :value="0" label="停用" /></ElSelect>
          <button type="submit">查询</button>
          <button type="button" @click="Object.assign(itemFilters, { keyword: '', status: '', parentId: '' }); loadItems()">重置</button>
        </form>
        <div v-if="itemView === 'list'" class="metadata-table-wrap">
          <table data-record-table="metadata">
            <thead><tr><th>条目名称</th><th>编码</th><th>层级</th><th>父级</th><th>排序</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-if="itemLoading"><td colspan="7" class="metadata-empty">正在加载元数据条目…</td></tr>
              <tr v-else-if="!selectedType"><td colspan="7" class="metadata-empty">请从左侧选择元数据类型</td></tr>
              <tr v-else-if="!items.length"><td colspan="7" class="metadata-empty">该类型暂无条目</td></tr>
              <tr v-for="row in items" v-else :key="row.id">
                <td><strong>{{ row.name }}</strong><small>{{ row.remark || '-' }}</small></td><td><code>{{ row.code }}</code></td><td>{{ row.level }} 级</td><td>{{ parentName(row.parentId) }}</td><td>{{ row.sort ?? 0 }}</td><td><span class="metadata-status" :class="row.status === 0 ? 'off' : 'on'">{{ row.status === 0 ? '停用' : '启用' }}</span></td>
                <td class="row-actions"><button @click="openItemEditor('view', row)">详情</button><button @click="openItemEditor('edit', row)">编辑</button><button @click="toggleItem(row)">{{ row.status === 0 ? '启用' : '停用' }}</button><button class="danger" @click="removeItem(row)">删除</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else-if="itemView === 'tree'" class="tree-preview">
          <div class="preview-intro"><div><strong>完整层级结构</strong><p>包含启用和停用条目，便于检查父子关系。</p></div><span>{{ flatTreeNodes.length }} 个节点</span></div>
          <div v-if="itemLoading" class="metadata-empty">正在读取条目树…</div><div v-else-if="!flatTreeNodes.length" class="metadata-empty">暂无树形条目</div>
          <article v-for="node in flatTreeNodes" v-else :key="node.id" class="tree-node" :style="{ '--depth': node.depth }"><span class="tree-connector">{{ node.childCount ? '▾' : '•' }}</span><div><strong>{{ node.name }}</strong><code>{{ node.code }}</code></div><small>{{ node.depth + 1 }} 级</small><span class="metadata-status" :class="node.status === 0 ? 'off' : 'on'">{{ node.status === 0 ? '停用' : '启用' }}</span></article>
        </div>
        <div v-else class="tree-preview option-preview">
          <div class="preview-intro"><div><strong>业务下拉选项预览</strong><p>只展示业务表单中实际可选择的启用条目。</p></div><span>{{ flatOptionNodes.length }} 个选项</span></div>
          <div v-if="itemLoading" class="metadata-empty">正在读取下拉选项…</div><div v-else-if="!flatOptionNodes.length" class="metadata-empty">当前没有可用选项</div>
          <article v-for="node in flatOptionNodes" v-else :key="node.id" class="option-node" :style="{ '--depth': node.depth }"><span class="option-icon">{{ node.depth ? '└' : '◆' }}</span><div><strong>{{ node.name }}</strong><code>表单值：{{ node.code }}</code></div><small v-if="node.childCount">{{ node.childCount }} 个子选项</small><span class="option-ready">可用</span></article>
        </div>
      </section>
    </div>

    <div v-if="typeEditorOpen" class="metadata-modal-mask" @mousedown.self="typeEditorOpen = false">
      <section class="metadata-modal"><header><div><h2>{{ typeEditorTitle }}</h2><p>维护元数据大类配置</p></div><button @click="typeEditorOpen = false">×</button></header>
        <form @submit.prevent="submitType">
          <label><span>类型编码 *</span><input v-model.trim="typeForm.code" :disabled="typeEditorMode === 'view' || isSceneScoped" maxlength="50" required></label><label><span>类型名称 *</span><input v-model.trim="typeForm.name" :disabled="typeEditorMode === 'view'" maxlength="100" required></label>
          <label><span>最大层级</span><input v-model.number="typeForm.maxLevel" type="number" min="0" max="10" :disabled="typeEditorMode === 'view'"></label><label><span>排序</span><input v-model.number="typeForm.sort" type="number" :disabled="typeEditorMode === 'view'"></label>
          <label><span>状态</span><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="typeForm.status" :disabled="typeEditorMode === 'view'"><ElOption :value="1" label="启用" /><ElOption :value="0" label="停用" /></ElSelect></label><label class="wide"><span>描述</span><textarea v-model.trim="typeForm.description" :disabled="typeEditorMode === 'view'" maxlength="255"></textarea></label>
          <footer><button type="button" @click="typeEditorOpen = false">{{ typeEditorMode === 'view' ? '关闭' : '取消' }}</button><button v-if="typeEditorMode !== 'view'" class="primary" type="submit" :disabled="busy">保存</button></footer>
        </form>
      </section>
    </div>

    <StatusConfirmDialog :open="!!statusTarget" :action="statusTarget?.nextStatus === 1 ? 'enable' : 'disable'" :subject="statusSubject" :target="statusTarget?.row.name || ''" :description="statusTarget?.nextStatus === 1 ? `${statusSubject}启用后将重新出现在相关业务的可选项中。` : `${statusSubject}停用后将不再作为可用选项；原有配置及历史数据不会删除。`" :busy="statusBusy" @cancel="statusTarget = null" @confirm="confirmStatusChange" />
    <StatusConfirmDialog :open="!!deleteTarget" action="delete" :subject="deleteSubject" :target="deleteTarget?.row.name || ''" :description="deleteDescription" :busy="deleteBusy" @cancel="deleteTarget = null" @confirm="confirmDelete" />

    <div v-if="itemEditorOpen" class="metadata-modal-mask" @mousedown.self="itemEditorOpen = false">
      <section class="metadata-modal"><header><div><h2>{{ isSceneScoped ? ({ add: '新增异常类型', edit: '编辑异常类型', view: '异常类型详情' }[itemEditorMode]) : itemEditorTitle }}</h2><p>{{ isSceneScoped ? props.sceneName || props.sceneCode : `${selectedType?.name} · 条目配置` }}</p></div><button @click="itemEditorOpen = false">×</button></header>
        <form @submit.prevent="submitItem">
          <label><span>{{ isSceneScoped ? '类型编码' : '条目编码' }} *</span><input v-model.trim="itemForm.code" :disabled="itemEditorMode === 'view' || (isSceneScoped && itemEditorMode === 'edit')" maxlength="50" required></label><label><span>{{ isSceneScoped ? '类型名称' : '条目名称' }} *</span><input v-model.trim="itemForm.name" :disabled="itemEditorMode === 'view'" maxlength="100" required></label>
          <label v-if="!isSceneScoped"><span>父级条目</span><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="itemForm.parentId" :disabled="itemEditorMode !== 'add'"><ElOption value="" label="无（一级条目）" /><ElOption v-for="item in parentOptions" :key="item.id" :value="item.id" :label="String(item.name) + '（' + String(item.level) + '级）'" /></ElSelect></label><label><span>排序</span><input v-model.number="itemForm.sort" type="number" :disabled="itemEditorMode === 'view'"></label>
          <label class="wide"><span>备注</span><textarea v-model.trim="itemForm.remark" :disabled="itemEditorMode === 'view'" maxlength="255"></textarea></label>
          <footer><button type="button" @click="itemEditorOpen = false">{{ itemEditorMode === 'view' ? '关闭' : '取消' }}</button><button v-if="itemEditorMode !== 'view'" class="primary" type="submit" :disabled="busy">保存</button></footer>
        </form>
      </section>
    </div>
  </div>
</template>

<style scoped>
.metadata-panel--scene .metadata-layout{grid-template-columns:minmax(0,1fr)}@media(max-width:1200px){.metadata-panel--scene .metadata-layout{grid-template-columns:1fr}}
.metadata-panel{color:#dceef5}.metadata-card h3,.metadata-modal h2,.metadata-modal p{margin:0}.metadata-button{min-height:40px;padding:0 17px;border-radius:3px;font-size:14px;cursor:pointer}.metadata-button--primary{color:#fff;background:linear-gradient(135deg,#1488b5,#16a9c6);border:1px solid #42cbe9}.metadata-button:disabled{opacity:.45;cursor:not-allowed}.metadata-layout{display:grid;grid-template-columns:minmax(330px,36%) minmax(0,1fr);gap:18px}.metadata-card{min-height:650px;overflow:hidden;background:#0b2638e8;border:1px solid #1b536b;border-radius:6px;box-shadow:0 12px 30px #00121d44}.metadata-card>header{min-height:62px;padding:0 18px;display:flex;align-items:center;justify-content:space-between;background:#0d2d41;border-bottom:1px solid #1b536b}.metadata-card>header>div{display:flex;align-items:center;gap:10px}.metadata-card h3{font-size:20px;color:#edfaff}.metadata-card header span{color:#6fa1b4;font-size:12px}.metadata-filter{padding:12px;display:grid;gap:8px;background:#0a2435;border-bottom:1px solid #173e51}.type-filter{grid-template-columns:minmax(0,1fr) 105px auto}.item-filter{grid-template-columns:minmax(170px,1fr) 160px 110px auto auto}.metadata-filter input,.metadata-filter select{width:100%;min-height:40px;padding:0 10px;box-sizing:border-box;color:#e9f8fc;background:#071d2b;border:1px solid #20546a;border-radius:3px;font-size:13px}.metadata-filter button,.type-actions button,.row-actions button{color:#77d6f1;background:transparent;border:0;cursor:pointer}.metadata-filter button{padding:0 12px;background:#0b4058;border:1px solid #236984;border-radius:3px}.type-list{max-height:calc(100vh - 285px);overflow:auto;padding:10px}.type-list article{position:relative;margin-bottom:8px;padding:14px;background:var(--ui-surface);border:1px solid var(--ui-border);border-radius:5px;cursor:pointer;transition:background .16s ease,border-color .16s ease}.type-list article:hover{background:var(--ui-hover);border-color:var(--ui-border)}.type-list article.active{background:var(--ui-selected);border-color:var(--ui-accent)}.type-title{display:flex;justify-content:space-between;align-items:center}.type-title strong{color:#effaff;font-size:15px}.type-list code,.metadata-table-wrap code{color:#61c8e8}.type-list p{height:34px;margin:9px 0;color:#759aa9;font-size:12px;line-height:1.45;overflow:hidden}.type-list footer{display:flex;gap:16px;color:#658d9e;font-size:12px}.type-actions{margin-top:10px;padding-top:8px;border-top:1px solid #163e50}.type-actions button{padding:2px 8px}.type-actions .danger,.row-actions .danger{color:#ef8794}.metadata-status{padding:3px 7px;border-radius:3px;font-size:12px}.metadata-status.on{color:#79e5c4;background:#174a43}.metadata-status.off{color:#e9a4ad;background:#512b34}.metadata-table-wrap{max-height:calc(100vh - 285px);overflow:auto}.metadata-table-wrap table{width:100%;min-width:820px;border-collapse:collapse;font-size:13px}.metadata-table-wrap th{height:42px;padding:0 11px;color:#78a7b8;background:#081f2e;text-align:left;font-weight:500}.metadata-table-wrap td{height:55px;padding:8px 11px;color:#c4dae3;border-top:1px solid #153d50}.metadata-table-wrap tbody tr:hover{background:#0f3043}.metadata-table-wrap td strong,.metadata-table-wrap td small{display:block}.metadata-table-wrap td strong{color:#edfaff;font-weight:500}.metadata-table-wrap td small{margin-top:4px;color:#668d9d;font-size:12px}.row-actions{white-space:nowrap}.row-actions button{padding:3px 5px;font-size:12px}.metadata-empty{height:220px!important;color:#6f98a8!important;text-align:center!important}.type-list .metadata-empty{display:grid;place-items:center}.metadata-message{position:fixed;top:82px;left:50%;z-index:120;max-width:560px;padding:11px 40px 11px 16px;transform:translateX(-50%);color:#fff;border-radius:4px;box-shadow:0 10px 30px #00131faa;font-size:13px}.metadata-message--success{background:#167b6a;border:1px solid #42c9a8}.metadata-message--error{background:#8e3544;border:1px solid #e26d7b}.metadata-message button{position:absolute;top:4px;right:7px;color:#fff;background:transparent;border:0;font-size:20px;cursor:pointer}.metadata-modal-mask{position:fixed;inset:0;z-index:110;padding:30px;display:grid;place-items:center;background:#00111ccc;backdrop-filter:blur(3px)}.metadata-modal{width:min(720px,95vw);max-height:92vh;overflow:auto;background:#0b2638;border:1px solid #2583a5;border-radius:7px;box-shadow:0 22px 70px #000b}.metadata-modal>header{padding:18px 22px;display:flex;justify-content:space-between;align-items:center;background:#0d3045;border-bottom:1px solid #205f78}.metadata-modal h2{color:#fff;font-size:22px}.metadata-modal header p{margin-top:4px;color:#6f9bab;font-size:13px}.metadata-modal header button{width:32px;height:32px;color:#9fc5d2;background:transparent;border:0;font-size:24px;cursor:pointer}.metadata-modal form{padding:22px;display:grid;grid-template-columns:1fr 1fr;gap:16px}.metadata-modal label span{display:block;margin-bottom:7px;color:#85aab8;font-size:13px}.metadata-modal input,.metadata-modal select,.metadata-modal textarea{width:100%;min-height:42px;padding:0 11px;box-sizing:border-box;color:#e9f8fc;background:#071d2b;border:1px solid #20546a;border-radius:3px;font-size:14px}.metadata-modal textarea{min-height:80px;padding-top:9px;resize:vertical}.metadata-modal input:disabled,.metadata-modal select:disabled,.metadata-modal textarea:disabled{color:#7894a0;background:#102530}.metadata-modal .wide{grid-column:1/-1}.metadata-modal form>footer{grid-column:1/-1;display:flex;justify-content:flex-end;gap:10px}.metadata-modal form>footer button{min-height:40px;padding:0 18px;color:#aedbea;background:#0a2738;border:1px solid #276781;border-radius:3px;cursor:pointer}.metadata-modal form>footer .primary{color:#fff;background:linear-gradient(135deg,#1488b5,#16a9c6);border-color:#42cbe9}@media(max-width:1200px){.metadata-layout{grid-template-columns:1fr}.metadata-card{min-height:400px}.type-list,.metadata-table-wrap{max-height:480px}.item-filter{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:720px){.metadata-filter,.item-filter,.type-filter,.metadata-modal form{grid-template-columns:1fr}.metadata-modal .wide,.metadata-modal form>footer{grid-column:auto}}
.item-header-actions{flex-wrap:wrap;justify-content:flex-end;display:flex!important;align-items:center;gap:12px!important}.view-switch{padding:3px;display:flex!important;gap:2px!important;background:var(--ui-surface);border:1px solid var(--ui-border);border-radius:5px}.view-switch button{min-height:32px;padding:0 11px;color:var(--ui-muted);background:transparent;border:0;border-radius:3px;cursor:pointer;transition:color .16s ease,background .16s ease}.view-switch button:hover:not(.active){color:var(--ui-text);background:var(--ui-hover)}.view-switch button.active{color:#fff;background:var(--ui-action);box-shadow:none}.metadata-overview{padding:10px 14px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;background:linear-gradient(90deg,#0b2d41,#092537);border-bottom:1px solid #17475b}.metadata-overview>div{padding:8px 11px;display:flex;align-items:center;justify-content:space-between;background:#081f2e;border:1px solid #16465c;border-radius:4px}.metadata-overview span{color:#719baa;font-size:12px}.metadata-overview strong{color:#6edaf4;font-size:16px}.tree-preview{max-height:calc(100vh - 390px);overflow:auto}.preview-intro{margin:14px;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;background:linear-gradient(135deg,#0d3348,#09283a);border:1px solid #1d5a73;border-radius:6px}.preview-intro strong{color:#effaff;font-size:14px}.preview-intro p{margin:5px 0 0;color:#7299aa;font-size:12px}.preview-intro>span{padding:5px 9px;color:#70d8f1;background:#0a4963;border-radius:12px;font-size:12px}.tree-node,.option-node{min-height:48px;margin:0 14px;padding:6px 12px 6px calc(14px + var(--depth) * 28px);display:grid;grid-template-columns:22px minmax(0,1fr) auto auto;align-items:center;gap:10px;border-top:1px solid #143b4d}.tree-node:hover,.option-node:hover{background:#0d3043}.tree-connector,.option-icon{color:#43c9ed}.tree-node strong,.tree-node code,.option-node strong,.option-node code{display:block}.tree-node strong,.option-node strong{color:#e8f8fd;font-size:14px}.tree-node code,.option-node code{margin-top:2px;color:#609caf;font-size:12px}.tree-node small,.option-node small{color:#7297a7;font-size:12px}.option-ready{padding:3px 8px;color:#79e5c4;background:#174a43;border-radius:3px;font-size:12px}.tree-preview>.metadata-empty{display:grid;place-items:center}@media(max-width:1200px){.tree-preview{max-height:480px}.item-card-header{align-items:flex-start!important;padding:12px 18px!important}.item-header-actions{align-items:flex-end;flex-direction:column}}@media(max-width:720px){.view-switch button{padding:0 7px}.metadata-overview{grid-template-columns:repeat(2,1fr)}}
/* 一屏展示：面板撑满视口，卡片内只有列表/表格区消耗剩余高度并内部滚动，页面本身不再被顶高。 */
.metadata-panel{display:flex;flex-direction:column;height:100%;min-height:0}

.metadata-panel .metadata-layout{flex:1;min-height:0;grid-template-rows:minmax(0,1fr)}
.metadata-panel .metadata-card{display:flex;flex-direction:column;min-height:0;height:100%}
.metadata-panel .metadata-card>header,
.metadata-panel .metadata-card>.metadata-filter,
.metadata-panel .metadata-card>.metadata-overview,
.metadata-panel .metadata-card>footer{flex:none}
.metadata-panel .type-list,
.metadata-panel .metadata-table-wrap,
.metadata-panel .tree-preview,
.metadata-panel .option-preview{flex:1;min-height:0;max-height:none;overflow:auto;overscroll-behavior:contain}
@media(max-width:1200px){
  .metadata-panel:not(.metadata-panel--scene) .metadata-layout{grid-template-rows:minmax(0,2fr) minmax(0,3fr)}
  .metadata-panel .metadata-card{overflow:auto}
  .metadata-card .metadata-filter{display:flex;overflow-x:auto}
  .metadata-filter > :is(input,.el-select){flex:1 0 135px}
  .metadata-filter > button{flex:none}
  .metadata-panel .metadata-card > :is(.type-list,.metadata-table-wrap,.tree-preview){min-height:90px}
}
</style>
