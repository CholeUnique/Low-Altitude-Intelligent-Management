<script setup lang="ts">
defineProps<{collapsed:boolean}>()
</script>
<template><div class="sidebar-submenu" :class="{'is-closed':collapsed}" :inert="collapsed" :aria-hidden="collapsed"><div class="sidebar-submenu-content"><slot/></div></div></template>
<style scoped>
.sidebar-submenu{display:grid;grid-template-rows:1fr;opacity:1;margin-bottom:var(--sidebar-nav-gap,9px);transition:grid-template-rows .3s cubic-bezier(.22,1,.36,1),margin-bottom .3s cubic-bezier(.22,1,.36,1),opacity .16s ease .07s}.sidebar-submenu-content{min-height:0;overflow:hidden}.sidebar-submenu.is-closed{grid-template-rows:0fr;opacity:0;margin-bottom:0;transition-delay:0s}
@media(prefers-reduced-motion:reduce){.sidebar-submenu{transition:none}}
</style>
