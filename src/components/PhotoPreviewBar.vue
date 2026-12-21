<script setup lang="ts">
defineProps<{
  name?: string
  time?: string
  index: number
  total: number
  more?: boolean
  scale: number
  url?: string
  downloadFile?: () => void
  busy?: boolean
  notice?: string
}>()
defineEmits<{ reset: [] }>()
</script>

<template>
  <div class="photo-bar" role="group" aria-label="图片信息与操作">
    <div class="details">
      <span class="counter">{{ index }} / {{ total }}{{ more ? '+' : '' }}</span>
      <div class="info">
        <strong :title="name">{{ name || '未命名图片' }}</strong>
        <span v-if="notice" class="notice" role="status" :title="notice">{{ notice }}</span>
        <time v-else-if="time">{{ time.replace('T', ' ').slice(0, 19) }}</time>
      </div>
    </div>
    <span class="tips">方向键切换　滚轮缩放　拖拽平移　双击复位　Esc 退出</span>
    <div class="actions">
      <button type="button" class="scale" title="重置缩放和平移" aria-label="重置缩放和平移" @click="$emit('reset')">
        {{ Math.round(scale * 100) }}%
      </button>
      <component :is="downloadFile || !url ? 'button' : 'a'" class="original"
        v-bind="downloadFile || !url ? { type: 'button', disabled: busy || !downloadFile } : { href: url, download: name || '原图片', target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }"
        :title="!url && !downloadFile ? '暂无原图片地址' : undefined" @click="downloadFile?.()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
        {{ busy ? '下载中…' : '下载原图片' }}
      </component>
    </div>
  </div>
</template>

<style scoped>
.photo-bar {
  flex: none; display:flex; align-items:center; width:100%; box-sizing:border-box;
  gap:14px; padding:8px 16px; min-height:50px; border-top:1px solid #254959;
  background:#0d2939; color:#e8f7ff; font-size:13px; white-space:nowrap;
}
.details,.actions { display:flex; align-items:center; gap:inherit; min-width:0; }
.details { flex:1; }
@media (min-width:1051px) {
  .photo-bar { display:grid; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); }
  .actions { justify-self:end; }
}
.info { flex:1; min-width:0; display:flex; align-items:center; gap:14px; }
.info strong,.notice { overflow:hidden; text-overflow:ellipsis; }
.info strong { font-weight:600; }
time,.tips { color:#9ebbc9; font-size:12px; }
.notice { color:#ffd391; }
.counter,.scale { font-variant-numeric:tabular-nums; font-size:12px; padding:4px 9px; border-radius:6px; color:#a5eaff; background:#153e51; }
.photo-bar .scale,.photo-bar .original { cursor:pointer; border:1px solid #386578; font-family:inherit; }
.photo-bar .scale:hover { background:#1d5268; }
.photo-bar .original {
  display:inline-flex; align-items:center; gap:6px; height:32px; padding:0 12px; box-sizing:border-box;
  border-radius:6px; border-color:#2cbad5; color:white; background:#087f9e;
  font-size:13px; font-weight:600; text-decoration:none;
}
.original svg { width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.photo-bar .original:hover { background:#0999b9; }
.photo-bar .original:disabled { opacity:.55; cursor:default; }
@media (max-width:1050px) { .tips { display:none; } }
@media (max-width:720px) {
  .photo-bar { gap:6px; padding:8px; }
  .info { display:block; }
  .info > * { display:block; }
  time { display:none !important; }
  .photo-bar .original { padding:0 6px; }
}
</style>
