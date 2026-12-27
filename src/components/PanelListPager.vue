<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ total: number; size: number }>()
const page = defineModel<number>({ required: true })
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.size)))
</script>

<template>
  <nav class="panel-list-pager">
    <span class="page-record-count">共 <b>{{ total }}</b> 条记录　每页显示 <b>{{ size }}</b> 条</span>
    <div>
      <button type="button" aria-label="上一页" :disabled="page <= 1" @click="page--">‹</button>
      <span aria-live="polite">{{ page }} / {{ pages }}</span>
      <button type="button" aria-label="下一页" :disabled="page >= pages" @click="page++">›</button>
    </div>
  </nav>
</template>

<style scoped>
.panel-list-pager {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  padding: 8px 10px;
  gap: 6px;
  border-top: 1px solid var(--ui-divider);
  color: var(--ui-body);
  font-size: 12px;
}
.panel-list-pager div { display: flex; align-items: center; gap: 7px; white-space: nowrap; }
.panel-list-pager button {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--ui-border);
  border-radius: 5px;
  background: var(--ui-input);
  color: var(--ui-body);
  font-size: 18px;
  cursor: pointer;
}
.panel-list-pager button:hover:not(:disabled) { background: var(--ui-hover); }
.panel-list-pager button:disabled { opacity: .4; cursor: default; }
</style>
