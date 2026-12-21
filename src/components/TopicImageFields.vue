<script setup lang="ts">
import type { MapServiceItem } from '@/api/map-service'

defineProps<{ options: MapServiceItem[]; single?: boolean; disabled?: boolean }>()
const before = defineModel<string>('before', { required: true })
const after = defineModel<string>('after', { required: true })
</script>

<template>
  <div class="topic-image-fields">
    <label v-if="!single"><span>前期影像 <em>*</em></span>
      <ElSelect v-model="before" filterable :teleported="false" :disabled="disabled" class="system-select" popper-class="system-select-options" aria-label="前期影像" placeholder="请选择前期影像">
        <ElOption v-for="item in options" :key="item.id" :label="item.name" :value="String(item.id)" />
      </ElSelect>
    </label>
    <label><span>{{ single ? '监管影像' : '后期影像' }} <em>*</em></span>
      <ElSelect v-model="after" filterable :teleported="false" :disabled="disabled" class="system-select" popper-class="system-select-options"
        :aria-label="single ? '监管影像' : '后期影像'" :placeholder="single ? '请选择监管影像' : '请选择后期影像'">
        <ElOption v-for="item in options" :key="item.id" :label="item.name" :value="String(item.id)" />
      </ElSelect>
    </label>
    <small v-if="!disabled && options.length < (single ? 1 : 2)">可选影像不足，请检查地图服务及所属期配置。</small>
    <small v-else-if="!single && before && before === after">前期和后期请选择不同的影像。</small>
  </div>
</template>

<style scoped>
.topic-image-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr)); gap:12px; grid-column:1/-1; }
.topic-image-fields label { display:grid; min-width:0; gap:8px; font-size:13px; }
em { color:#ff7979; font-style:normal; }
small { grid-column:1/-1; color:#ffc579; }
</style>
