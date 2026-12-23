<script setup lang="ts">
import { computed, ref } from 'vue'
import { topicImageLabel, type TopicImage } from '@/utils/topic-imagery'

const props = defineProps<{ services: TopicImage[]; before: string; after: string }>()
const emit = defineEmits<{ cancel: []; confirm: [before: string, after: string] }>()
const beforeId = ref(props.before)
const afterId = ref(props.after)
const valid = computed(() => beforeId.value !== afterId.value &&
  [beforeId.value, afterId.value].every(id => id && props.services.some(service => String(service.id) === id)))

function confirm() {
  if (valid.value) emit('confirm', beforeId.value, afterId.value)
}
</script>

<template>
  <Teleport to="body">
    <div class="imagery-mask">
      <section class="imagery-dialog" role="dialog" aria-modal="true" aria-label="选择两期对比影像">
        <h3>选择两期对比影像</h3>
        <p>先选择前、后两期影像，再在任一侧绘制图斑。</p>
        <label>前期影像
          <ElSelect v-model="beforeId" :teleported="false" class="system-select" popper-class="system-select-options" placeholder="请选择前期影像" aria-label="前期影像">
            <ElOption v-for="service in services" :key="String(service.id)" :value="String(service.id)" :label="topicImageLabel(service)" />
          </ElSelect>
        </label>
        <label>后期影像
          <ElSelect v-model="afterId" :teleported="false" class="system-select" popper-class="system-select-options" placeholder="请选择后期影像" aria-label="后期影像">
            <ElOption v-for="service in services" :key="String(service.id)" :value="String(service.id)" :label="topicImageLabel(service)" />
          </ElSelect>
        </label>
        <p v-if="services.length < 2" role="status">需至少两期可用影像才能开始绘制。</p>
        <p v-else-if="beforeId && beforeId === afterId" role="status">前期和后期请选择不同的影像。</p>
        <footer>
          <button type="button" @click="emit('cancel')">取消</button>
          <button type="button" :disabled="!valid" @click="confirm">确认并开始绘制</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.imagery-mask { position:fixed; z-index:4300; inset:0; display:grid; place-items:center; background:#10243199; backdrop-filter:blur(2px); }
.imagery-dialog { width:min(560px,calc(100vw - 36px)); padding:20px; box-sizing:border-box; border:1px solid #426d82; border-radius:12px; background:#103247; color:#e3f3fa; }
h3 { margin:0 0 12px; }
p { font-size:12px; color:#b5d2df; }
label { display:grid; gap:6px; margin-top:14px; font-size:13px; }
footer { display:flex; justify-content:flex-end; gap:8px; margin-top:18px; }
button { padding:8px 12px; border:1px solid #5da6bf; border-radius:5px; background:#126c8a; color:white; cursor:pointer; }
button:disabled { opacity:.5; cursor:not-allowed; }
</style>
