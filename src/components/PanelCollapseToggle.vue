<script setup lang="ts">
import { computed } from 'vue'
import { Fold } from '@element-plus/icons-vue'

const props = withDefaults(defineProps<{
  collapsed?: boolean
  side?: 'left' | 'right'
  label: string
}>(), { collapsed: false, side: 'left' })
defineEmits<{ toggle: [] }>()

const actionLabel = computed(() => `${props.collapsed ? '展开' : '收起'}${props.label}`)
</script>

<template>
  <button
    type="button"
    class="panel-collapse-toggle"
    :class="[`panel-collapse-toggle--${side}`, { 'is-collapsed': collapsed }]"
    :aria-label="actionLabel"
    :title="actionLabel"
    :aria-expanded="!collapsed"
    @click="$emit('toggle')"
  >
    <Fold aria-hidden="true" />
  </button>
</template>

<style scoped>
.panel-collapse-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 34px;
  height: 34px;
  min-height: 34px;
  padding: 7px;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 8px;
  color: var(--ui-muted, #a8cbd8);
  background: transparent;
  cursor: pointer;
  transition: color .18s ease, background-color .18s ease, border-color .18s ease;
}
.panel-collapse-toggle:hover {
  color: var(--ui-text, #f1fcff);
  background: var(--ui-hover, #3b7d962e);
  border-color: var(--ui-border, #527d9540);
}
.panel-collapse-toggle:focus-visible {
  color: var(--ui-text, #f1fcff);
  background: var(--ui-hover, #3b7d962e);
  border-color: var(--ui-accent, #22d3ee);
  outline: 2px solid var(--ui-accent, #22d3ee);
  outline-offset: 1px;
}
.panel-collapse-toggle svg {
  display: block;
  width: 18px;
  height: 18px;
  transition: transform .28s cubic-bezier(.22, 1, .36, 1);
}
.panel-collapse-toggle--right:not(.is-collapsed) svg,
.panel-collapse-toggle--left.is-collapsed svg {
  transform: rotateY(180deg);
}
@media (prefers-reduced-motion: reduce) {
  .panel-collapse-toggle,
  .panel-collapse-toggle svg { transition: none; }
}
</style>
