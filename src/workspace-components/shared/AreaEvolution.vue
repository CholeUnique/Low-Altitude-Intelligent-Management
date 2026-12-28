<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { ArrowDown, ArrowUp, Close, Aim, VideoPause, VideoPlay, Refresh, Timer } from '@element-plus/icons-vue'
import type { TaskGeometryFeatureCollection } from '@/api/governance-task'
import { listAnalysisMapServices } from '@/api/map-service'
import { withMapPeriodNames } from '@/utils/map-service-periods'
import { inspectMapService } from '@/utils/map-service-layer'
import { topicImageLabel } from '@/utils/topic-imagery'
import { geometryLocation } from '@/utils/geometry-location'
import { evolutionPeriods, type EvolutionPeriod, type Extent } from '@/utils/area-evolution'
import { createEvolutionMap } from '@/utils/evolution-map'
import OverviewMapScale from '@/components/OverviewMapScale.vue'

const props=defineProps<{geometry?:TaskGeometryFeatureCollection; deptId?:string; taskName?:string; loading:boolean; error:string}>()
const emit=defineEmits<{close:[];retry:[]}>()
const dialog=ref<HTMLDialogElement>(), canvas=ref<HTMLElement>()
const viewer=shallowRef<ReturnType<typeof createEvolutionMap>>()
const periods=shallowRef<EvolutionPeriod[]>([])
const checking=ref(false), failure=ref(''), unknown=ref(0), checked=ref(0), total=ref(0)
const position=ref(0), displayed=ref<number>(), waiting=ref(false), failed=ref(false)
const hover=ref(false), paused=ref(false), hidden=ref(document.hidden)
const count=computed(()=>periods.value.length)
const stopped=computed(()=>hover.value || paused.value || hidden.value)
const index=(pos:number)=>(pos%count.value+count.value)%count.value
const rows=computed(()=>{
  if (!count.value) return []
  const radius=count.value===1 ? 0 : count.value<5 ? 1 : 2
  return Array.from({length:radius*2+1},(_,i)=>{
    const offset=i-radius, pos=position.value+offset, order=index(pos)
    return {offset,pos,order,item:periods.value[order]!}
  })
})
const message=computed(()=>{
  if (props.loading) return '正在定位任务范围…'
  if (props.error || failure.value) return props.error || failure.value
  if (!geometryLocation(props.geometry)) return '此任务暂无可用的空间范围'
  if (checking.value) return total.value ? '正在核对影像范围  '+checked.value+' / '+total.value : '正在读取影像目录…'
  return count.value ? '' : '暂无可确认完整覆盖任务范围的影像'
})
const number=(value:number)=>String(value).padStart(2,'0')
let version=0, sequence=0, timer:number|undefined, preload:number|undefined, wheelUntil=0
let prepared:{order:number;ready:Promise<(()=>void)|undefined>}|undefined
function prepare(order:number) {
  if (prepared?.order===order) return prepared.ready
  const ready=viewer.value!.prepare(periods.value[order]!.image).catch(()=>undefined)
  prepared={order,ready}
  return ready
}
function schedule() {
  window.clearTimeout(timer)
  if (count.value>1 && !stopped.value && !waiting.value) {
    timer=window.setTimeout(()=>void select(position.value+1,true),5500)
  }
}
watch(stopped,schedule)
async function select(pos:number,automatic=false) {
  if (!count.value || !viewer.value) return
  const order=index(pos)
  const request=++sequence
  window.clearTimeout(timer)
  window.clearTimeout(preload)
  waiting.value=true
  failed.value=false
  if (!automatic) position.value=pos
  if (order!==displayed.value) {
    const show=await prepare(order)
    if (request!==sequence) return
    if (automatic && stopped.value) {waiting.value=false;schedule();return}
    prepared=undefined
    position.value=pos
    if (show) {show();displayed.value=order}
    else failed.value=true
  }
  waiting.value=false
  schedule()
  if (count.value>1) preload=window.setTimeout(()=>{
    const next=index(pos+1)
    if (next!==displayed.value && !hidden.value) void prepare(next)
  },1200)
}
function wheel(event:WheelEvent) {
  if (!event.deltaY || performance.now()<wheelUntil || count.value<2) return
  wheelUntil=performance.now()+240
  void select(position.value+Math.sign(event.deltaY))
}
function reset() {
  version++;sequence++
  window.clearTimeout(timer);window.clearTimeout(preload)
  viewer.value?.dispose()
  viewer.value=undefined;prepared=undefined
  periods.value=[];position.value=0;displayed.value=undefined
  unknown.value=checked.value=total.value=0
  waiting.value=failed.value=checking.value=false
  failure.value=''
}
async function initialize() {
  reset()
  const request=version, geometry=props.geometry
  if (!geometry || !geometryLocation(geometry) || !canvas.value) return
  checking.value=true
  try {
    viewer.value=createEvolutionMap(canvas.value,geometry)
    const services=await withMapPeriodNames(await listAnalysisMapServices(props.deptId))
    if (version!==request) return
    total.value=services.length
    const extents=new Map<string,Extent>()
    let cursor=0
    async function inspect() {
      while (version===request && cursor<services.length) {
        const service=services[cursor++]!
        const info=await inspectMapService(service).catch(()=>undefined)
        if (version!==request) return
        if (info?.isImagery && info.bounds) extents.set(String(service.id),info.bounds)
        else if (!info || info.isImagery) unknown.value++
        checked.value++
      }
    }
    await Promise.all(Array.from({length:Math.min(6,services.length)},inspect))
    if (version!==request) return
    periods.value=evolutionPeriods(geometry,services,extents)
    if (count.value) void select(0)
  } catch (e) {
    if (version===request) failure.value=e instanceof Error ? e.message : '影像目录读取失败'
  } finally {
    if (version===request) checking.value=false
  }
}
function visibility(){hidden.value=document.hidden}
watch(()=>[props.geometry,props.deptId],initialize,{flush:'post'})
onMounted(()=>{
  dialog.value?.showModal()
  document.addEventListener('visibilitychange',visibility)
  void initialize()
})
onBeforeUnmount(()=>{
  reset()
  document.removeEventListener('visibilitychange',visibility)
  dialog.value?.close()
})
</script>

<template>
  <dialog ref="dialog" class="evolution" aria-label="区域演变" @cancel.prevent="emit('close')"
    @keydown.up.prevent="select(position-1)" @keydown.down.prevent="select(position+1)">
    <div ref="canvas" class="canvas" />
    <div class="heading glass">
      <Timer class="clock"/>
      <div><h2>区域演变</h2><p :title="taskName">{{ taskName || '当前任务范围' }}</p></div>
    </div>
    <div class="controls glass">
      <button type="button" title="定位任务范围" aria-label="定位任务范围" :disabled="!viewer" @click="viewer?.fit()"><Aim/></button>
      <button type="button" title="退出全屏 (Esc)" aria-label="退出区域演变" autofocus @click="emit('close')"><Close/></button>
    </div>
    <div v-if="viewer" class="legend glass"><i/>任务范围<OverviewMapScale :map="viewer.map"/></div>
    <section class="reel glass" aria-label="影像时间轴" @mouseenter="hover=true" @mouseleave="hover=false" @wheel.prevent="wheel">
      <header>
        <strong>影像时间轴</strong>
        <span v-if="count" class="counter">{{ number(index(position)+1) }} <small>/ {{ number(count) }}</small></span>
        <div v-if="count>1" class="actions">
          <button type="button" title="上一期" aria-label="上一期" @click="select(position-1)"><ArrowUp/></button>
          <button type="button" :title="paused?'继续自动播放':'暂停自动播放'" :aria-label="paused?'继续自动播放':'暂停自动播放'" @click="paused=!paused">
            <VideoPlay v-if="paused"/><VideoPause v-else/>
          </button>
          <button type="button" title="下一期" aria-label="下一期" @click="select(position+1)"><ArrowDown/></button>
        </div>
      </header>
      <div v-if="message" class="empty" role="status">
        {{ message }}
        <button v-if="!checking && !loading" type="button" @click="geometryLocation(geometry)?initialize():emit('retry')"><Refresh/>重新读取</button>
      </div>
      <template v-else>
        <div class="wheel" :class="{single:count===1,short:count<5}">
          <div class="rail"/>
          <TransitionGroup name="spin">
            <button v-for="row in rows" :key="row.pos" type="button" class="entry" :class="{selected:!row.offset,outer:Math.abs(row.offset)>1}"
              :aria-current="!row.offset?'true':undefined" :title="row.item.image.name" @click="select(row.pos)">
              <i/><span><b>{{ row.item.label }}</b><small>{{ topicImageLabel(row.item.image) }}</small></span>
              <em>{{ number(row.order+1) }}</em>
            </button>
          </TransitionGroup>
        </div>
        <footer role="status">
          <span v-if="failed" class="warning">加载失败{{ displayed!==undefined?'，仍显示第 '+number(displayed+1)+' 期':'' }}</span>
          <span v-else-if="waiting">正在加载影像…</span>
          <span v-else-if="count===1">仅一期影像</span>
          <span v-else>{{ paused?'已暂停':hover?'悬停暂停 · 移开继续':'自动播放 · 由早到晚' }}</span>
          <button v-if="failed" type="button" @click="select(position)"><Refresh/>重试</button>
          <small v-else-if="count>1">滚轮切换</small>
        </footer>
      </template>
      <p v-if="unknown && !checking" class="note">{{ unknown }} 幅影像范围未确认，未纳入播放</p>
    </section>
  </dialog>
</template>
<style scoped>
.evolution {
  --row:58px; --aqua:#66f1eb; --edge:clamp(12px,1.6vw,26px);
  position:fixed; inset:0; width:100%; height:100%; max-width:none; max-height:none;
  box-sizing:border-box; margin:0; padding:0; border:0; overflow:hidden;
  background:#102f40; color:#eefaff; font:14px/1.4 var(--ui-font); pointer-events:auto;
}
.canvas{position:absolute;inset:0;background:#102f40;isolation:isolate}
.glass{
  position:absolute; border:1px solid #a4e2f345; border-radius:14px;
  background:linear-gradient(125deg,#10394bf2,#071e30f2); backdrop-filter:blur(16px);
  box-shadow:0 8px 30px #05182855,inset 0 1px #ffffff0c
}
.heading,.controls,.legend,header,.actions,footer,button{display:flex;align-items:center}
.heading{left:var(--edge);top:var(--edge);gap:12px;padding:10px 16px;max-width:calc(100% - 190px)}
.heading div,.entry span{min-width:0}
h2,p{margin:0}
h2{font-size:17px;letter-spacing:1px}
.heading p,.entry small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#b8d0db;font-size:12px}
.clock{width:27px;flex:none;color:var(--aqua)}
.controls{top:var(--edge);right:var(--edge);gap:4px;padding:5px}
button{justify-content:center;color:inherit;border:none;background:none;font:inherit;cursor:pointer;padding:0;gap:5px;border-radius:8px}
button:focus-visible{outline:2px solid var(--aqua);outline-offset:-2px}
button:disabled{opacity:.4}
button:hover:not(:disabled){color:var(--aqua);background:#65d9ff18}
button svg{width:17px;height:17px}
.controls button{width:36px;height:36px}
.controls svg{width:20px;height:20px}
.legend{bottom:var(--edge);left:var(--edge);padding:9px 14px;gap:8px;font-size:12px}
.legend i{width:18px;height:12px;border:2px solid #ffdf75;background:#ffdf7520}
.legend :deep(.overview-scale){position:relative;bottom:auto;right:auto;margin-left:10px}
.reel{right:var(--edge);bottom:var(--edge);width:min(324px,calc(100% - 2 * var(--edge)));overflow:hidden;box-sizing:border-box}
header{gap:10px;padding:11px 14px;border-bottom:1px solid #abdffe22}
.counter,.entry b,.entry em{font-variant-numeric:tabular-nums}
.counter{color:var(--aqua);font-weight:700}
.counter small,footer small{color:#a8c4d1;font-size:12px;font-weight:400}
.actions{margin-left:auto;gap:3px}
.actions button{width:29px;height:29px}
.actions button:nth-child(2){color:var(--aqua);background:#18768a66}
.actions button:nth-child(2) svg{width:21px;height:21px}
.wheel{position:relative;overflow:hidden;padding:6px 9px}
.rail{position:absolute;left:29px;inset-block:0;width:1px;background:linear-gradient(transparent,#73cace,transparent)}
.entry{position:relative;justify-content:flex-start;text-align:left;width:100%;height:var(--row);padding:0 13px 0 17px;gap:15px;color:#d6e6ee;transition:opacity .4s,background-color .4s,transform .45s ease}
.entry i{width:7px;height:7px;flex:none;border-radius:50%;background:#7ea6b6;box-shadow:0 0 0 3px #123448}
.entry b,.entry small{display:block}
.entry small{margin-top:2px}
.entry em{margin-left:auto;font:normal 12px monospace;color:#a1bfcb}
.entry.outer{opacity:.56;transform:scale(.96)}
.entry.selected{background:linear-gradient(90deg,#126679ba,#184b62a8);box-shadow:inset 0 0 0 1px #55e1e88f}
.selected i{background:var(--aqua);box-shadow:0 0 0 4px #5cf7e734,0 0 12px #4afff4}
.selected b,.selected em{color:var(--aqua)}
.selected b{font-size:17px}
.selected small{color:#efffff}
.spin-enter-from,.spin-leave-to{opacity:0}
.spin-leave-active{position:absolute;width:calc(100% - 18px)}
footer{justify-content:space-between;border-top:1px solid #abdffe22;color:#9de8e5;padding:10px 16px;font-size:12px}
.empty{display:grid;justify-items:center;padding:25px 16px;gap:12px;color:#c3dbe4;text-align:center}
.empty button,footer button{color:var(--aqua);font-size:12px}
.note,.warning{color:#ffd498}
.note{padding:0 16px 10px;font-size:12px}
@media(max-width:720px),(max-height:570px){
  .evolution{--row:46px}
  .wheel:not(.single){height:calc(3 * var(--row));box-sizing:content-box}
  .wheel:not(.short) .entry:first-of-type{margin-top:calc(-1 * var(--row))}
  header,footer{padding:6px 12px}
  .entry.selected b{font-size:14px}
  .entry small{margin-top:0}
  .heading{padding:7px 10px;gap:6px;max-width:calc(100% - 160px)}
}
@media(max-width:720px){.legend{bottom:auto;top:82px;left:var(--edge);padding:4px 8px}}
@media(max-height:460px){
  .wheel:not(.single){height:var(--row)}
  .wheel.short:not(.single) .entry:first-of-type{margin-top:calc(-1 * var(--row))}
  .wheel:not(.short) .entry:first-of-type{margin-top:calc(-2 * var(--row))}
}
@media(prefers-reduced-motion:reduce){.entry{transition:none}}
</style>
