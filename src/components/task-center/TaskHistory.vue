<script setup lang="ts">
import { computed } from 'vue'
import { buildTaskHistory, formatHistoryTime } from '@/utils/task-history'
import type { GovernanceTask, GovernanceTaskOperateLog, TaskAbnormal } from '@/api/governance-task'
import type { TaskWorkflow } from '@/api/task-workflow'
const props = defineProps<{ task?: GovernanceTask; logs?: GovernanceTaskOperateLog[]; flow?: TaskWorkflow; spots?: TaskAbnormal[]; loading?: boolean; error?: string; dark?: boolean;visual?:boolean }>()
const entries = computed(() => buildTaskHistory(props.task, props.logs, props.flow, props.spots))
</script>
<template>
  <section class="task-history" :class="{ dark,visual }">
    <header><h3>任务处理记录</h3><span>{{ entries.length }} 条</span></header>
    <div class="history-scroll" tabindex="0" aria-label="任务处理记录，可滚动查看">
      <p v-if="loading" class="history-message" role="status">正在加载任务处理记录…</p>
      <p v-if="error" class="history-message history-error" role="alert">{{ error }}</p>
      <ol v-if="entries.length"><li v-for="entry in entries" :key="entry.id"><div class="history-heading"><b>{{ entry.title }}</b><time>{{ formatHistoryTime(entry.time) }}</time></div><p class="history-actor">{{ entry.actor }}</p><p v-for="(line, index) in entry.content" :key="index" class="history-content">{{ line }}</p></li></ol>
      <p v-else-if="!loading && !error" class="history-message">暂无任务处理记录</p>
    </div>
  </section>
</template>
<style scoped>
.visual .history-scroll{padding:14px 20px}.visual ol{position:relative;margin-left:6px;border-left:2px solid #3e8aaa66;padding-left:22px}.visual li{position:relative;margin-bottom:12px;padding:12px 16px;border:1px solid #4387a14a;border-radius:8px;background:#35739115}.visual li:before{content:'';position:absolute;left:-30px;top:21px;width:12px;height:12px;border:2px solid #79d6e8;border-radius:50%;background:#125271;box-shadow:0 0 0 4px #164c652e}.visual li:first-child:before{background:#ffe35b;border-color:#fff3a6}.visual .history-heading b{color:#b1edf7;font-size:14px}.visual time{padding:3px 8px;border-radius:4px;background:#3b738e20;color:#99cbdc}.visual .history-actor{display:inline-block;margin:7px 0 2px;color:#71d7db;font-weight:600}.visual .history-content{color:#bdd6e1}
.task-history{display:flex;flex-direction:column;min-height:0;min-width:0;height:100%;font-family:inherit;font-size:13px;--history-text:#254863;--history-muted:#718799;--history-line:#dbe8f1;color:var(--history-text)}
.task-history.dark{--history-text:#b6d7e1;--history-muted:#83aabb;--history-line:#125271}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border-bottom:1px solid var(--history-line);flex-shrink:0}h3{margin:0;font-size:17px;font-weight:600}header>span{color:var(--history-muted);font-size:12px}
.history-scroll{flex:1;min-height:0;overflow:auto;scrollbar-width:thin;padding:0 12px}ol{list-style:none;margin:0;padding:0}li{padding:12px 0;border-bottom:1px solid var(--history-line)}li:last-child{border-bottom:0}.history-heading{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;line-height:1.6}.history-heading b{font-weight:600}time,.history-actor{color:var(--history-muted);font-size:12px}.history-actor{margin:4px 0}.history-content{margin:5px 0;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}.history-message{margin:14px 0;line-height:1.6;color:var(--history-muted)}.history-error{color:#d06959}
</style>
