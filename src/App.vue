<script setup lang="ts">
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { useRouter, useRoute } from 'vue-router'
import { computed, onBeforeUnmount, shallowRef, watch, watchEffect } from 'vue'
import { clearLiveCache } from '@/api/patrol'
import { useUserStore } from '@/stores/user'
import { getPlatformBrand } from '@/utils/platform-brand'
import BusinessLayout from '@/layouts/BusinessLayout.vue'
const route = useRoute()
const user = useUserStore()
const router = useRouter()
const isUav = computed(() => route.name === 'uav-tasks')
const liveVisible = computed(() => isUav.value && route.params.tab === 'live')
const canLive = computed(() => !!user.token && user.hasPermission('live-monitoring'))
const uavRoute = shallowRef<typeof router.currentRoute.value>()
const liveGeneration = shallowRef(0)
const retained = shallowRef(false)
let releaseTimer: ReturnType<typeof setTimeout> | undefined

// KeepAlive 会移动 iframe，导致浏览器重新导航。短时隐藏原路由节点，始终只保留一份直播墙。
function releaseLive() {
  clearTimeout(releaseTimer)
  retained.value = false
  if (!isUav.value) uavRoute.value = undefined
}
watch([() => user.token, () => user.activeDeptId, () => user.currentUser?.id, canLive], () => {
  releaseLive()
  clearLiveCache()
  liveGeneration.value++
})
watch([router.currentRoute, canLive, liveGeneration], ([current, allowed]) => {
  if (current.meta.public || !allowed) releaseLive()
  if (isUav.value) uavRoute.value = current
  else if (!retained.value) uavRoute.value = undefined
  if (allowed && liveVisible.value) {
    clearTimeout(releaseTimer)
    releaseTimer = undefined
    retained.value = true
  } else if (retained.value && releaseTimer === undefined) {
    releaseTimer = setTimeout(releaseLive, 30_000)
  }
}, { immediate: true })
onBeforeUnmount(() => clearTimeout(releaseTimer))

watchEffect(() => {
  document.title = getPlatformBrand(route.meta.public ? undefined : user.organizationId).title
  // 只决定视觉变量；路由、权限与业务状态仍由原有逻辑控制。
  document.documentElement.dataset.uiTheme = route.meta.public || route.name === 'workspace' ? 'light' : 'dark'
})
</script>

<template>
  <el-config-provider :locale="zhCn">
    <router-view v-if="route.meta.public" />
    <BusinessLayout v-else>
      <router-view v-if="!isUav" />
      <router-view v-if="uavRoute" :route="uavRoute" :retain-live="retained"
                   :live-visible="liveVisible" :live-generation="liveGeneration" />
    </BusinessLayout>
  </el-config-provider>
</template>
