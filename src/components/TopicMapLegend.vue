<script lang="ts">
import type { TopicDisplayMode } from '@/utils/topic-renderer'

export interface LegendSymbol {
  label: string
  color: string
  pattern?: string
  mode: TopicDisplayMode
  geometry: string
  standard?: boolean
  administrative?: boolean
  fillOpacity?: number
  dashed?: boolean
}
export interface LegendGroup { key: string; name: string; symbols: LegendSymbol[] }
</script>

<script setup lang="ts">
import { useId } from 'vue'
defineProps<{ groups: LegendGroup[]; interactive?:boolean; embedded?: boolean }>()
const emit=defineEmits<{select:[key:string,label:string]}>()
const patternId = useId()
const isPoint = (symbol: LegendSymbol) => /point/i.test(symbol.geometry)
const isLine = (symbol: LegendSymbol) => /polyline/i.test(symbol.geometry)
const repeatsHeading = (group: LegendGroup) => group.symbols.length === 1 && group.symbols[0]?.label === group.name
// 与地图渲染器一致：三调面状图式的细轮廓为灰色，边界模式使用地类色。
const stroke = (symbol: LegendSymbol) => symbol.standard && symbol.mode === 'filled' ? '#605d5c' : symbol.color
</script>

<template>
  <aside v-if="groups.length" class="map-symbol-legend" :class="{ 'is-embedded': embedded }" style="--legend-density:1" aria-label="地图图例">
    <header><h2>图例</h2></header>
    <div class="map-symbol-content" aria-label="图例符号列表">
      <div class="map-symbol-columns">
        <section v-for="(group, groupIndex) in groups" :key="group.key" class="map-legend-group" :class="{ 'is-single': repeatsHeading(group) }" :aria-label="group.name">
          <h3 v-if="!repeatsHeading(group)">{{ group.name }}</h3>
          <ul class="map-symbol-grid">
            <li v-for="(symbol, index) in group.symbols" :key="index" class="map-symbol-row" :class="{interactive}" :role="interactive?'button':undefined" :tabindex="interactive?0:undefined" :aria-label="interactive?`定位并高亮 ${symbol.label}`:undefined" @click="interactive&&emit('select',group.key,symbol.label)" @keydown.enter.prevent="interactive&&emit('select',group.key,symbol.label)" @keydown.space.prevent="interactive&&emit('select',group.key,symbol.label)">
              <svg class="map-symbol" viewBox="0 0 40 26" aria-hidden="true" :data-mode="symbol.mode">
                <defs v-if="symbol.pattern && symbol.mode === 'filled'">
                  <pattern :id="`${patternId}-${groupIndex}-${index}`" width="36" height="36" patternUnits="userSpaceOnUse">
                    <image :href="symbol.pattern" width="36" height="36" />
                  </pattern>
                </defs>
                <!-- 只衬托轮廓，边界模式保持中空，避免将衬底误读为面填充。 -->
                <template v-if="symbol.mode === 'boundary' && !symbol.administrative">
                  <circle v-if="isPoint(symbol)" cx="20" cy="13" r="4.5" fill="none" stroke="#34474b" stroke-width="3.6" />
                  <path v-else-if="isLine(symbol)" d="M 3 18 L 14 10 L 25 15 L 37 7" fill="none" stroke="#34474b" stroke-width="4.2" />
                  <rect v-else x="4" y="4" width="32" height="18" fill="none" stroke="#34474b" stroke-width="3.6" />
                </template>
                <circle v-if="isPoint(symbol)" cx="20" cy="13" r="4.5" :fill="symbol.mode === 'filled' ? symbol.color : 'none'" :stroke="symbol.color" :stroke-width="symbol.mode === 'boundary' ? 2.4 : 1.2" />
                <path v-else-if="isLine(symbol)" d="M 3 18 L 14 10 L 25 15 L 37 7" fill="none" :stroke="symbol.color" :stroke-width="symbol.mode === 'boundary' ? 3 : 2" />
                <template v-else>
                  <rect v-if="symbol.administrative" x="4" y="4" width="32" height="18" fill="none" stroke="#135888" stroke-width="5" />
                  <rect x="4" y="4" width="32" height="18"
                    :fill="symbol.mode === 'boundary' ? 'none' : symbol.pattern ? `url(#${patternId}-${groupIndex}-${index})` : symbol.color"
                    :fill-opacity="symbol.fillOpacity" :stroke-dasharray="symbol.dashed ? '6 4' : undefined"
                    :stroke="stroke(symbol)" :stroke-width="symbol.mode === 'boundary' ? 2.4 : symbol.standard ? .5 : 1.2" />
                </template>
              </svg>
              <span class="map-symbol-label">{{ symbol.label }}</span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.map-symbol-legend {
  position: absolute;
  z-index: 440;
  right: auto;
  left: 20px;
  bottom: 10px;
  width: var(--details-width, 320px);
  max-width: calc(100% - 40px);
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: visible;
  max-height: none;
  border: 1px solid #d6e0e2;
  border-radius: 6px;
  background: #fff;
  color: #253f4a;
  box-shadow: 0 2px 10px #00182038;
  pointer-events: auto;
}
header { flex: none; display: flex; align-items: center; justify-content: center; gap: calc(14px * var(--legend-density)); padding: calc(13px * var(--legend-density)) calc(18px * var(--legend-density)) calc(10px * var(--legend-density)); }
header::before, header::after { content: ''; height: 1px; flex: 1; background: #d6e0e2; }
h2 { margin: 0; font-size: max(14px, calc(14px * var(--legend-density))); font-weight: 600; line-height: calc(20px * var(--legend-density)); letter-spacing: calc(6px * var(--legend-density)); padding-left: calc(6px * var(--legend-density)); }
.map-symbol-legend.is-embedded {
  position: static;
  width: 100%;
  max-width: none;
  max-height: inherit;
  overflow: hidden;
  text-align: left;
  text-shadow: none;
}
.is-embedded header h2, .is-embedded h3 { color: inherit; }
.is-embedded .map-symbol-content {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: #95adb6 transparent;
}
.map-symbol-content { padding: 0 calc(16px * var(--legend-density)) calc(12px * var(--legend-density)); overflow: visible; }
.map-symbol-columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: calc(8px * var(--legend-density)); row-gap: calc(8px * var(--legend-density)); }
.map-legend-group { min-width: 0; grid-column: 1 / -1; }
.map-legend-group.is-single { grid-column: auto; }
.is-embedded .map-legend-group.is-single:has(+ .map-legend-group:not(.is-single)) { grid-column: 1 / -1; }
h3 { margin: 0 0 calc(7px * var(--legend-density)); font-size: max(14px, calc(14px * var(--legend-density))); font-weight: 600; line-height: calc(18px * var(--legend-density)); overflow-wrap: anywhere; break-after: avoid-column; }
.map-symbol-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(4px * var(--legend-density)) calc(8px * var(--legend-density)); list-style: none; padding: 0; margin: 0; }
.is-single .map-symbol-grid { grid-template-columns: minmax(0, 1fr); }
.map-symbol-row { display: grid; grid-template-columns: calc(40px * var(--legend-density)) minmax(0, 1fr); align-items: center; column-gap: calc(8px * var(--legend-density)); min-height: calc(28px * var(--legend-density)); break-inside: avoid-column; }
.map-symbol { display: block; width: calc(40px * var(--legend-density)); height: calc(26px * var(--legend-density)); overflow: visible; }
.map-symbol-label { font-size: max(12px, calc(12px * var(--legend-density))); line-height: calc(18px * var(--legend-density)); overflow-wrap: anywhere; }
.is-compact header { padding: calc(8px * var(--legend-density)) calc(12px * var(--legend-density)) calc(6px * var(--legend-density)); }
.is-compact h3 { margin-bottom: calc(4px * var(--legend-density)); line-height: calc(16px * var(--legend-density)); }
.is-compact .map-symbol-row { grid-template-columns: calc(32px * var(--legend-density)) minmax(0, 1fr); min-height: calc(24px * var(--legend-density)); column-gap: calc(6px * var(--legend-density)); }
.is-compact .map-symbol { width: calc(32px * var(--legend-density)); height: calc(22px * var(--legend-density)); }
</style>

<style scoped>.map-symbol-row.interactive{cursor:pointer;pointer-events:auto;border-radius:4px}.map-symbol-row.interactive:hover,.map-symbol-row.interactive:focus-visible{background:#072941bb;outline:1px solid #7ddde655}</style>
