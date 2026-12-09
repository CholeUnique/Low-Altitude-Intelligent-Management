<script setup lang="ts">
import { Fold } from '@element-plus/icons-vue'
import { useSidebarCollapse } from '@/composables/useSidebarCollapse'
const collapsed=useSidebarCollapse()
</script>
<template><button type="button" class="sidebar-collapse-toggle" :aria-label="collapsed?'展开菜单':'收起菜单'" :title="collapsed?'展开菜单':'收起菜单'" :aria-expanded="!collapsed" @click="collapsed=!collapsed"><Fold/></button></template>
<style scoped>
button.sidebar-collapse-toggle{display:flex!important;align-items:center!important;justify-content:center!important;width:34px!important;height:34px!important;min-height:34px!important;padding:7px!important;flex:none!important;margin:8px 8px 0 auto!important;border:1px solid transparent!important;border-radius:8px!important;background:transparent!important;color:#a8cbd8!important;cursor:pointer!important;box-sizing:border-box!important}button.sidebar-collapse-toggle:hover{color:#f1fcff!important;background:#3b7d962e!important;border-color:#527d9540!important}.sidebar-collapse-toggle svg{display:block;width:18px;height:18px;transition:transform .3s cubic-bezier(.22,1,.36,1)}.sidebar-collapse-toggle[aria-expanded=false] svg{transform:rotateY(180deg)}@media(prefers-reduced-motion:reduce){.sidebar-collapse-toggle svg{transition:none}}
</style>
