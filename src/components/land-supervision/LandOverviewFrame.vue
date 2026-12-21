<script setup lang="ts">
import { shallowRef } from 'vue'
import { ArrowLeft, ArrowRight, Close, FullScreen } from '@element-plus/icons-vue'
import { useMapFullscreen } from '@/composables/useMapFullscreen'

withDefaults(defineProps<{ drawerLabel?: string }>(), { drawerLabel: '统计和任务' })
const root = shallowRef<HTMLElement>()
const collapsed = defineModel<boolean>('collapsed', { default: false })
const { fullscreen, toggle } = useMapFullscreen(root)
</script>

<template>
  <div ref="root" class="land-topic-layout land-overview-frame"
       :class="{ 'drawer-closed': collapsed, 'is-fullscreen': fullscreen }">
    <slot :collapsed="collapsed" :host="fullscreen ? root : undefined" />
    <div :class="$slots.toolbar ? 'overview-actions' : 'overview-actions-default'">
      <button type="button" class="overview-fullscreen" :aria-pressed="fullscreen"
              :title="fullscreen ? '退出全屏' : '地图全屏'" :aria-label="fullscreen ? '退出全屏' : '地图全屏'"
              @click="toggle">
        <Close v-if="fullscreen" /><FullScreen v-else />
      </button>
      <slot name="toolbar" />
    </div>
    <button type="button" class="overview-drawer-toggle" :aria-expanded="!collapsed"
            :title="(collapsed ? '展开' : '收起') + drawerLabel"
            :aria-label="(collapsed ? '展开' : '收起') + drawerLabel" @click="collapsed = !collapsed">
      <ArrowLeft v-if="collapsed" /><ArrowRight v-else />
    </button>
  </div>
</template>

<style lang="scss">
.land-topic.land-regulatory-topic:has(> .land-overview-frame) { height: 100%; min-height: 0; }

.land-regulatory-topic .land-overview-frame {
  --gap: var(--ui-panel-gap, 10px);
  --drawer-width: min(clamp(280px, 20vw, 330px), 100% - 84px);
  --edge: calc(var(--drawer-width) + var(--gap));
  position: relative;
  isolation: isolate;
  container-type: inline-size;
  display: block;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border-radius: 14px;

  &.is-fullscreen {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    z-index: 1400;
    background: #092535;
    border-radius: 0;
    .land-map-panel { border: 0; border-radius: 0; }
  }

  .land-map-panel { position: absolute; inset: 0; min-height: 0; isolation: isolate; }
  .land-map-toolbar { left: var(--gap); right: auto; top: var(--gap); }
  .land-map-toolbar .collection-basemap button[aria-label="切换底图"] { min-width: 100px; }
  .land-map-notice, .overview-scale {
    right: calc(var(--edge) + 14px);
    transition: right var(--ui-panel-motion);
  }

  .land-right-panel {
    position: absolute;
    inset: var(--gap) var(--gap) var(--gap) auto;
    width: var(--drawer-width);
    z-index: 600;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) minmax(0, 2fr);
    gap: var(--gap);
    transition: transform var(--ui-panel-motion);
    &.statistics-collapsed { grid-template-rows: auto minmax(0, 1fr); }
    &.tasks-collapsed { grid-template-rows: minmax(0, 1fr) auto; }
    &.statistics-collapsed.tasks-collapsed { grid-template-rows: auto auto; }
    .land-panel {
      min-height: 0;
      background: var(--ui-glass, #103745ed);
      backdrop-filter: blur(16px);
      box-shadow: 0 6px 24px #00142140;
      border-radius: 14px;
    }
  }

  &.drawer-closed {
    --edge: 0px;
    .land-right-panel { transform: translateX(calc(100% + var(--gap))); pointer-events: none; }
  }

  .overview-actions-default { display: contents; }
  .overview-actions {
    position: absolute;
    top: var(--gap);
    right: calc(var(--edge) + 24px + var(--gap));
    z-index: 610;
    display: flex;
    align-items: center;
    gap: var(--gap);
    transition: right var(--ui-panel-motion);

    .overview-fullscreen { position: static; flex: none; }
    .land-map-toolbar { position: static; min-width: 0; max-width: none; }
  }

  .overview-fullscreen, .overview-drawer-toggle {
    position: absolute;
    z-index: 610;
    display: grid;
    place-items: center;
    padding: 0;
    color: #e4f7ff;
    background: #103745ee;
    border: 1px solid var(--ui-border);
    cursor: pointer;
    transition: right var(--ui-panel-motion);
    &:hover, &:focus-visible { color: #60efff; background: #14546b; }
    svg { width: 16px; height: 16px; }
  }
  .overview-drawer-toggle {
    top: calc(var(--gap) + 10px);
    right: var(--edge);
    width: 24px;
    height: 44px;
    border-radius: 7px 0 0 7px;
    border-right: none;
    svg { width: 12px; }
  }
  .overview-fullscreen {
    top: var(--gap);
    right: calc(var(--edge) + 24px + var(--gap));
    width: 38px;
    height: 38px;
    border-radius: 8px;
  }
  @container (max-width: 630px) {
    .land-right-panel { top: 70px; }
    .overview-drawer-toggle { top: 80px; }
    .overview-fullscreen { right: var(--gap); }
  }
}
</style>
