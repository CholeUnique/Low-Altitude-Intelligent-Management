<script setup lang="ts">
defineProps<{ collapsed: boolean; menuId?: string }>()

function positionMenu(event: Event) {
  const menu = event.currentTarget as HTMLElement
  if ((event as ToggleEvent).newState !== 'open') return
  const trigger = menu.parentElement?.querySelector(`[popovertarget="${menu.id}"]`)
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const top = Math.max(8, Math.min(rect.top, window.innerHeight - 320))
  menu.style.left = `${rect.right + 10}px`
  menu.style.setProperty('--menu-top', `${top}px`)
}

function closeOnSelection(event: MouseEvent) {
  const button = (event.target as Element).closest('button')
  if (button && !button.hasAttribute('data-has-children')) {
    (event.currentTarget as HTMLElement).hidePopover()
  }
}
</script>

<template>
  <div v-if="collapsed && menuId" :id="menuId" class="sidebar-flyout" popover="auto"
    @beforetoggle="positionMenu" @click="closeOnSelection">
    <slot />
  </div>
  <div v-else-if="!collapsed" class="sidebar-submenu">
    <slot />
  </div>
</template>

<style scoped>
.sidebar-submenu { min-width: 0; margin-bottom: var(--sidebar-nav-gap, 9px); }
.sidebar-flyout {
  position: fixed;
  inset: auto;
  margin: 0;
  box-sizing: border-box;
  width: min(260px, calc(100vw - 80px));
  top: var(--menu-top);
  max-height: min(65dvh, 100dvh - var(--menu-top, 8px) - 8px);
  overflow: auto;
  padding: 8px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  color: inherit;
  background: #0e3248;
  box-shadow: 0 8px 28px #00121f66;
}
#app .sidebar-flyout :deep(> div) {
  margin: 0;
  padding: 0;
  border: 0;
}
</style>
