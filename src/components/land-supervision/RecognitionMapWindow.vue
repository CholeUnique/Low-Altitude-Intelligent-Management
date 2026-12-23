<script setup lang="ts">
import { shallowRef } from 'vue'
import { Close, FullScreen } from '@element-plus/icons-vue'
import { useMapFullscreen } from '@/composables/useMapFullscreen'
import { topicImageLabel, type TopicImage } from '@/utils/topic-imagery'

const props = defineProps<{
  group?: ReturnType<typeof useMapFullscreen> & { root: typeof root }
  hideFullscreen?: boolean
  label: string
  services: TopicImage[]
  disabled: boolean
}>()
const imageId = defineModel<string>({ required: true })
const root = shallowRef<HTMLElement>()
const { fullscreen, toggle } = props.group ?? useMapFullscreen(root)
</script>

<template>
  <section ref="root" class="land-recognition-map" :class="{ 'is-fullscreen': !group && fullscreen }">
    <header>
      <b>{{ label }}</b>
      <ElSelect v-model="imageId" class="system-select" popper-class="system-select-options"
                :append-to="fullscreen ? (group ? group.root.value : root) : undefined" :disabled="disabled"
                :placeholder="'请选择' + label" :aria-label="'选择' + label">
        <ElOption v-for="item in services" :key="String(item.id)" :value="String(item.id)" :label="topicImageLabel(item)" />
      </ElSelect>
      <button v-if="!hideFullscreen" type="button" class="map-fullscreen" :aria-pressed="fullscreen"
              :aria-label="(group ? '影像区域' : label) + (fullscreen ? '退出全屏' : '全屏')"
              :title="fullscreen ? '退出全屏' : '地图全屏'" @click="toggle">
        <Close v-if="fullscreen" /><FullScreen v-else />
      </button>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.land-recognition-map.is-fullscreen {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100dvh;
  z-index: 1400;
  background: #092535;
  border: 0;
  border-radius: 0;
}
.land-recognition-map > header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  background: #0a3045;
}
header:not(:has(.map-fullscreen)) { grid-template-columns: auto minmax(0, 1fr); }
header b { font-size: 12px; white-space: nowrap; }
.land-recognition-map .map-fullscreen {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 8px;
  border: 1px solid var(--ui-border);
  background: #103745;
  color: #e4f7ff;
  cursor: pointer;
}
.map-fullscreen svg { width: 16px; height: 16px; }
.map-fullscreen:is(:hover, :focus-visible) { color: #60efff; background: #14546b; }
</style>
