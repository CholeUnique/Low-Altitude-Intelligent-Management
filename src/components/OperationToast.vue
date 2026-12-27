<script setup lang="ts">
import { watch } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'

const props = defineProps<{
  modelValue: string
  duration?: number
  type: 'success' | 'warning' | 'error' | 'info'
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

// 弹窗关闭或列表刷新后仍保留操作结果，直到消息自身消失。
let active: ReturnType<typeof ElMessage> | undefined
watch(() => props.modelValue, message => {
  if (!message) return
  active?.close()
  const toast = ElMessage({
    message,
    type: props.type,
    duration: props.duration ?? (props.type === 'error' ? 6000 : props.type === 'warning' ? 4500 : 3000),
    offset: 80,
    showClose: true,
    customClass: 'operation-toast',
    appendTo: document.fullscreenElement as HTMLElement || document.body,
    onClose() {
      if (active === toast && props.modelValue === message) emit('update:modelValue', '')
    },
  })
  active = toast
}, { immediate: true })
</script>

<template><!-- 消息由 ElMessage 统一挂载，不占用页面布局。 --></template>

<style>
body .el-message:is(.operation-toast, .workbench-feedback-popup, .component-feedback-message) {
  --tone: var(--toast-color, #76d7ff);
  z-index: 1000000 !important;
  width: max-content;
  max-width: min(520px, calc(100vw - 32px));
  box-sizing: border-box;
  padding: 12px 40px 12px 16px;
  background: #102f42;
  border: 1px solid color-mix(in srgb, var(--tone) 45%, #102f42);
  border-radius: 10px;
  box-shadow: 0 8px 30px #00142255;
}
body .el-message.el-message--success { --toast-color: #50dfb9; }
body .el-message.el-message--warning { --toast-color: #ffcb68; }
body .el-message.el-message--error { --toast-color: #ff9099; }
body .el-message:is(.operation-toast, .workbench-feedback-popup, .component-feedback-message) .el-message__content {
  color: #effaff;
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
body .el-message:is(.operation-toast, .workbench-feedback-popup, .component-feedback-message) .el-icon {
  color: var(--tone);
}
</style>
