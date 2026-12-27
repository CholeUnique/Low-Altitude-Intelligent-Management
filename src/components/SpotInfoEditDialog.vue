<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  open: boolean
  title: string
  description?: string
  busy?: boolean
  error?: string
}>(), { description: '', busy: false, error: '' })
const emit = defineEmits<{ cancel: []; save: [value: { title: string; description: string }] }>()
const draftTitle = ref('')
const draftDescription = ref('')

watch(() => props.open, open => {
  if (!open) return
  draftTitle.value = props.title || ''
  draftDescription.value = props.description || ''
}, { immediate: true })

const valid = computed(() => {
  const title = draftTitle.value.trim()
  return Boolean(title) && title.length <= 200 && draftDescription.value.trim().length <= 1000
})
function submit() {
  if (!valid.value || props.busy) return
  emit('save', { title: draftTitle.value.trim(), description: draftDescription.value.trim() })
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="spot-info-mask" @click.self="!busy && emit('cancel')">
      <form class="spot-info-dialog" role="dialog" aria-modal="true" aria-label="编辑图斑信息" @submit.prevent="submit">
        <header><div><h3>编辑图斑信息</h3><p>仅修改图斑名称和描述，不改变边界、影像和任务关联。</p></div><button type="button" :disabled="busy" aria-label="关闭编辑图斑信息" @click="emit('cancel')">×</button></header>
        <label><span>图斑名称 <em>*</em></span><input v-model="draftTitle" maxlength="200" required :disabled="busy" aria-label="图斑名称" placeholder="请输入图斑名称" /></label>
        <label><span>图斑描述</span><textarea v-model="draftDescription" rows="4" maxlength="1000" :disabled="busy" aria-label="图斑描述" placeholder="请输入图斑描述" /></label>
        <p v-if="error" class="spot-info-error" role="alert">{{ error }}</p>
        <footer><button type="button" class="secondary" :disabled="busy" @click="emit('cancel')">取消</button><button type="submit" class="primary" :disabled="busy || !valid">{{ busy ? '正在保存…' : '保存' }}</button></footer>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.spot-info-mask { position: fixed; z-index: 4600; inset: 0; display: grid; place-items: center; padding: 20px; background: #00111dcc; }
.spot-info-dialog { width: min(560px, 96vw); max-height: calc(100dvh - 40px); overflow: auto; box-sizing: border-box; display: grid; gap: 14px; padding: 20px; border: 1px solid #2f6d85; border-radius: 10px; background: #0d2f43; color: #dceef5; box-shadow: 0 24px 70px #00121c80; }
.spot-info-dialog header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid #235269; }
.spot-info-dialog h3 { margin: 0; color: #eefaff; font-size: 18px; }
.spot-info-dialog header p { margin: 5px 0 0; color: #8fb4c5; font-size: 12px; line-height: 1.6; }
.spot-info-dialog header button { flex: none; border: 0; background: transparent; color: #a9cbd8; font-size: 24px; line-height: 1; cursor: pointer; }
.spot-info-dialog label { display: grid; gap: 6px; font-size: 12px; }
.spot-info-dialog label > span { color: #a9c9d8; font-weight: 600; }
.spot-info-dialog em { color: #ff9f8e; font-style: normal; }
.spot-info-dialog input, .spot-info-dialog textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid #2c5f78; border-radius: 6px; background: #08283b; color: #e2f5ff; font: inherit; font-size: 13px; }
.spot-info-dialog input { height: 36px; }
.spot-info-dialog textarea { min-height: 96px; resize: vertical; line-height: 1.6; }
.spot-info-dialog input:focus, .spot-info-dialog textarea:focus { outline: none; border-color: var(--ui-accent, #45d8ef); box-shadow: 0 0 0 2px rgb(69 216 239 / 15%); }
.spot-info-dialog input:disabled, .spot-info-dialog textarea:disabled { opacity: .6; }
.spot-info-error { margin: 0; padding: 8px 10px; border: 1px solid #ff9a8650; border-radius: 5px; color: #ffb3a5; background: #963f3b20; font-size: 12px; }
.spot-info-dialog footer { display: flex; justify-content: flex-end; gap: 9px; padding-top: 4px; }
.spot-info-dialog footer button { min-height: 34px; padding: 0 15px; border-radius: 5px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.spot-info-dialog footer button:disabled { opacity: .5; cursor: not-allowed; }
.spot-info-dialog footer .secondary { border: 1px solid #3e7188; background: #123c52; color: #c8e6f2; }
.spot-info-dialog footer .primary { border: 1px solid #2fc4da; background: #168ba8; color: #fff; }
@media (prefers-reduced-motion: reduce) { .spot-info-dialog :is(input, textarea) { transition: none; } }
</style>
