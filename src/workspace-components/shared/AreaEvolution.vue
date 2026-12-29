<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { ArrowDown, ArrowUp, Close, Aim, VideoPause, VideoPlay, Refresh, Timer } from '@element-plus/icons-vue'
import type { TaskGeometryFeatureCollection } from '@/api/governance-task'
import { listAnalysisMapServices } from '@/api/map-service'
import { applyMapPeriodNames, loadMapPeriodNames } from '@/utils/map-service-periods'
import { EmptyCoverageError } from '@/utils/evolution-tile'
import { geometryLocation } from '@/utils/geometry-location'
import { evolutionPeriods, type EvolutionPeriod } from '@/utils/area-evolution'
import { createEvolutionMap } from '@/utils/evolution-map'
import { placeTelemetryPanel } from '@/utils/telemetry-panel'
import OverviewMapScale from '@/components/OverviewMapScale.vue'

const props=defineProps<{geometry?:TaskGeometryFeatureCollection; deptId?:string; taskName?:string; loading:boolean; error:string}>()
const emit=defineEmits<{close:[];retry:[]}>()
const dialog=ref<HTMLDialogElement>(), canvas=ref<HTMLElement>()
const viewer=shallowRef<ReturnType<typeof createEvolutionMap>>()
const periods=shallowRef<EvolutionPeriod[]>([])
const checking=ref(false), failure=ref('')
const excluded=ref<{name:string;reason:string}[]>([])
const position=ref(0), displayed=ref<number>(), waiting=ref(false), pendingChecks=ref(0)
const hover=ref(false), paused=ref(false), hidden=ref(document.hidden)
const count=computed(()=>periods.value.length)
const reel=ref<HTMLElement>(), controls=ref<HTMLElement>()
const reelPosition=ref<{left:number;top:number}>()
const drag=shallowRef<{id:number;dx:number;dy:number}>()
const stopped=computed(()=>hover.value || paused.value || hidden.value || !!drag.value)
let layoutObserver:ResizeObserver|undefined
function placeReel(left:number,top:number) {
  const panel=reel.value, host=dialog.value
  if(!panel || !host) return
  const size={width:panel.offsetWidth,height:panel.offsetHeight}
  const bounds={left:0,top:0,width:host.clientWidth,height:host.clientHeight}
  const next=placeTelemetryPanel(left,top,size,bounds)
  const buttons=controls.value
  // 右上角始终留出定位和退出按钮的空间。
  if(buttons && next.left+size.width>buttons.offsetLeft-8) {
    const below=buttons.offsetTop+buttons.offsetHeight+8
    next.top=Math.max(next.top,Math.min(below,bounds.height-size.height-8))
  }
  reelPosition.value=next
}
function beginDrag(event:PointerEvent) {
  const panel=reel.value
  if(!panel || !event.isPrimary || event.button!==0 || drag.value) return
  const handle=event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  drag.value={id:event.pointerId,dx:event.clientX-panel.offsetLeft,dy:event.clientY-panel.offsetTop}
}
function moveDrag(event:PointerEvent) {
  const start=drag.value
  if(start?.id===event.pointerId) placeReel(event.clientX-start.dx,event.clientY-start.dy)
}
function endDrag(event:PointerEvent) {
  if(drag.value?.id===event.pointerId) drag.value=undefined
}
function moveWithKey(event:KeyboardEvent) {
  const panel=reel.value
  if(!panel || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  if(event.key==='Home') {reelPosition.value=undefined;return}
  const step=event.shiftKey?40:10
  placeReel(panel.offsetLeft+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0),
    panel.offsetTop+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0))
}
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
  if (checking.value && !count.value) return pendingChecks.value ? '正在检测可播放影像…' : '正在核对影像覆盖边界…'
  return count.value ? '' : '暂无完整覆盖任务范围的可播放影像'
})
const number=(value:number)=>String(value).padStart(2,'0')
let version=0, sequence=0, timer:number|undefined, preload:number|undefined, wheelUntil=0
function reason(error:unknown) {
  if(error instanceof EmptyCoverageError || (error instanceof Error && /^瓦片/.test(error.message))) return error.message
  return error instanceof DOMException && error.name==='AbortError'?'影像请求超时':'影像服务暂不可用'
}
function prepare(order:number) {
  return viewer.value!.prepare(periods.value[order]!).catch((error:unknown)=>new Error(reason(error)))
}
function schedule() {
  window.clearTimeout(timer)
  if (count.value>1 && !stopped.value && !waiting.value) {
    timer=window.setTimeout(()=>void select(position.value+1,true),5500)
  }
}
watch(stopped,schedule)
function exclude(order:number,error:Error) {
  excluded.value.push({name:periods.value[order]!.name,reason:error.message})
  periods.value=periods.value.filter((_,i)=>i!==order)
  if (displayed.value!==undefined && displayed.value>order) displayed.value--
  position.value=displayed.value??0
}
async function select(pos:number,automatic=false) {
  if (!count.value || !viewer.value) return
  const order=index(pos)
  const request=++sequence
  window.clearTimeout(timer)
  window.clearTimeout(preload)
  waiting.value=true
  if (order!==displayed.value) {
    const show=await prepare(order)
    if (request!==sequence) return
    if (show instanceof Error) {
      exclude(order,show)
      waiting.value=false
      if (count.value && (displayed.value===undefined || !(automatic && stopped.value))) {
        await select(order%count.value,automatic)
      } else schedule()
      return
    }
    if (automatic && stopped.value) {waiting.value=false;schedule();return}
    if (show) {show();displayed.value=order;position.value=index(pos)===order?pos:order}
  }
  waiting.value=false
  schedule()
  queuePreload()
}
function queuePreload() {
  window.clearTimeout(preload)
  if (count.value<2 || waiting.value || displayed.value===undefined) return
  const request=sequence
  preload=window.setTimeout(async()=>{
    if(hidden.value || !viewer.value || count.value<2 || request!==sequence) return
    const next=index(position.value+1)
    const show=await prepare(next)
    if (request===sequence && show instanceof Error) {
      exclude(next,show)
      queuePreload()
    }
  },1000)
}
function wheel(event:WheelEvent) {
  if (drag.value || event.target instanceof Element && event.target.closest('details')) return
  event.preventDefault()
  if (!event.deltaY || performance.now()<wheelUntil || count.value<2) return
  wheelUntil=performance.now()+240
  void select(position.value+Math.sign(event.deltaY))
}
function reset() {
  version++;sequence++
  window.clearTimeout(timer);window.clearTimeout(preload)
  viewer.value?.dispose()
  viewer.value=undefined
  periods.value=[];position.value=0;displayed.value=undefined
  excluded.value=[]
  waiting.value=checking.value=false
  pendingChecks.value=0
  failure.value=''
}
async function readCatalog(deptId?:string) {
  const names=loadMapPeriodNames()
  const services=await listAnalysisMapServices(deptId)
  return services.some(item=>item.mapPeriod) ? applyMapPeriodNames(services,await names) : services
}
// 首次打开时与任务几何并行获取目录。限当前弹窗、当前部门使用一次，重新检测仍读取最新配置。
let initialCatalog: {deptId?:string;request:Promise<Awaited<ReturnType<typeof readCatalog>> | undefined>} | undefined
async function initialize() {
  reset()
  const request=version, geometry=props.geometry
  if (!geometry || !geometryLocation(geometry) || !canvas.value) return
  checking.value=true
  try {
    viewer.value=createEvolutionMap(canvas.value,geometry)
    const initial=initialCatalog
    initialCatalog=undefined
    const prefetched=initial && initial.deptId===props.deptId ? await initial.request : undefined
    if (version!==request) return
    const services=prefetched ?? await readCatalog(props.deptId)
    if (version!==request) return
    const candidates=evolutionPeriods(geometry,services,(name,reason)=>excluded.value.push({name,reason}))
    const current=viewer.value
    // 限制同时探测的期数。按时间顺序加入，首个可用期次无需等全部检查完。
    const results=new Map<number,EvolutionPeriod | null>()
    let cursor=0, next=0
    pendingChecks.value=candidates.length
    async function worker() {
      while(request===version && cursor<candidates.length) {
        const i=cursor++, candidate=candidates[i]!
        try { results.set(i,await current.verify(candidate)) }
        catch(error) {
          if(request!==version) return
          excluded.value.push({name:candidate.name,reason:reason(error)})
          results.set(i,null)
        }
        if(request!==version) return
        pendingChecks.value--
        while(results.has(next)) {
          const ready=results.get(next++)
          if(!ready) continue
          const previous=count.value
          if(previous) position.value=index(position.value)
          periods.value=[...periods.value,ready]
          if(!previous) void select(0)
          else if(previous===1) {schedule();queuePreload()}
        }
      }
    }
    await Promise.all(Array.from({length:Math.min(3,candidates.length)},worker))
  } catch (e) {
    if (version===request) failure.value=e instanceof Error ? e.message : '影像目录读取失败'
  } finally {
    if (version===request) checking.value=false
  }
}
function visibility(){hidden.value=document.hidden}
watch(()=>[props.geometry,props.deptId],initialize,{flush:'post'})
onMounted(()=>{
  if (props.loading && !geometryLocation(props.geometry)) {
    initialCatalog={deptId:props.deptId,request:readCatalog(props.deptId).catch(()=>undefined)}
  }
  dialog.value?.showModal()
  layoutObserver=new ResizeObserver(()=>{
    const pos=reelPosition.value
    if(pos) placeReel(pos.left,pos.top)
  })
  if(dialog.value) layoutObserver.observe(dialog.value)
  if(reel.value) layoutObserver.observe(reel.value)
  document.addEventListener('visibilitychange',visibility)
  void initialize()
})
onBeforeUnmount(()=>{
  layoutObserver?.disconnect()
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
    <div ref="controls" class="controls glass">
      <button type="button" title="定位任务范围" aria-label="定位任务范围" :disabled="!viewer" @click="viewer?.fit()"><Aim/></button>
      <button type="button" title="退出全屏 (Esc)" aria-label="退出区域演变" autofocus @click="emit('close')"><Close/></button>
    </div>
    <div v-if="viewer" class="legend glass"><i/>任务范围</div>
    <OverviewMapScale v-if="viewer" class="evolution-scale" :map="viewer.map"/>
    <section ref="reel" class="reel glass" aria-label="影像时间轴" :class="{dragging:drag}"
      :style="reelPosition?{left:reelPosition.left+'px',top:reelPosition.top+'px',right:'auto',bottom:'auto'}:undefined"
      @mouseenter="hover=true" @mouseleave="hover=false" @wheel="wheel">
      <header>
        <div class="handle" tabindex="0" role="group" aria-label="移动影像时间轴，方向键移动，Home 键复位" title="拖动时间轴，双击复位"
          @pointerdown="beginDrag" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="endDrag"
          @lostpointercapture="endDrag" @dblclick="reelPosition=undefined" @keydown="moveWithKey">
          <strong>影像时间轴</strong>
          <span v-if="count" class="counter">{{ number(index(position)+1) }} <small>/ {{ number(count) }}</small></span>
        </div>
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
              :aria-current="!row.offset?'true':undefined" :title="row.item.name" @click="select(row.pos)">
              <i/><b>{{ row.item.name }}</b>
            </button>
          </TransitionGroup>
        </div>
        <footer role="status">
          <span v-if="waiting">正在加载影像…</span>
          <span v-else-if="checking && pendingChecks">正在检测其余影像…</span>
          <span v-else-if="count===1">仅一期影像</span>
          <span v-else>{{ paused?'已暂停':hover?'悬停暂停 · 移开继续':'自动播放 · 由早到晚' }}</span>
          <small v-if="count>1">滚轮切换</small>
        </footer>
      </template>
      <details v-if="excluded.length && !checking" class="note">
        <summary>未纳入播放（{{ excluded.length }}）</summary>
        <ul><li v-for="(item,i) in excluded" :key="i"><b>{{ item.name }}</b>{{ item.reason }}</li></ul>
        <button v-if="count" type="button" @click="initialize"><Refresh/>重新检测</button>
      </details>
    </section>
  </dialog>
</template>
<style scoped>
.evolution {
  --row:48px; --aqua:#66f1eb; --edge:clamp(12px,1.6vw,26px);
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
.heading div,.entry b{min-width:0}
h2,p{margin:0}
h2{font-size:17px;letter-spacing:1px}
.heading p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#b8d0db;font-size:12px}
.clock{width:27px;flex:none;color:var(--aqua)}
.controls{z-index:2;top:var(--edge);right:var(--edge);gap:4px;padding:5px}
button{justify-content:center;color:inherit;border:none;background:none;font:inherit;cursor:pointer;padding:0;gap:5px;border-radius:8px}
button:focus-visible{outline:2px solid var(--aqua);outline-offset:-2px}
button:disabled{opacity:.4}
button:hover:not(:disabled){color:var(--aqua);background:#65d9ff18}
button svg{width:17px;height:17px}
.controls button{width:36px;height:36px}
.controls svg{width:20px;height:20px}
.legend{bottom:var(--edge);left:var(--edge);padding:9px 14px;gap:8px;font-size:12px;pointer-events:none}
.legend i{width:18px;height:12px;border:2px solid #ffdf75;background:#ffdf7520}
.evolution>.evolution-scale{left:calc(var(--edge) + 124px);right:auto;bottom:calc(var(--edge) + 9px);z-index:auto;filter:drop-shadow(0 1px 2px #00131e) drop-shadow(0 0 2px #00131e)}
.reel{right:var(--edge);bottom:var(--edge);width:min(324px,calc(100% - 2 * var(--edge)));max-height:calc(100% - 2 * var(--edge));overflow:auto;box-sizing:border-box}
header{gap:10px;padding:0 14px;border-bottom:1px solid #abdffe22;position:sticky;top:0;z-index:1;background:#103043}
.handle{display:flex;align-items:center;gap:9px;flex:1;min-height:51px;user-select:none;touch-action:none;cursor:grab}
.handle::before{content:"";width:8px;height:15px;background:radial-gradient(circle,#95c1d4 1px,transparent 1.3px) 0 0/4px 5px}
.handle:focus-visible{outline:2px solid var(--aqua);outline-offset:-2px;border-radius:6px}
.dragging .handle{cursor:grabbing}
.counter,.entry b{font-variant-numeric:tabular-nums}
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
.entry b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:500}
.entry.outer{opacity:.56;transform:scale(.96)}
.entry.selected{background:linear-gradient(90deg,#126679ba,#184b62a8);box-shadow:inset 0 0 0 1px #55e1e88f}
.selected i{background:var(--aqua);box-shadow:0 0 0 4px #5cf7e734,0 0 12px #4afff4}
.selected b{color:var(--aqua);font-size:15px;font-weight:700}
.spin-enter-from,.spin-leave-to{opacity:0}
.spin-leave-active{position:absolute;width:calc(100% - 18px)}
footer{justify-content:space-between;border-top:1px solid #abdffe22;color:#9de8e5;padding:10px 16px;font-size:12px}
.empty{display:grid;justify-items:center;padding:25px 16px;gap:12px;color:#c3dbe4;text-align:center}
.empty button,footer button{color:var(--aqua);font-size:12px}
.note{padding:0 16px 10px;font-size:12px;color:#b8d0db}
.note summary{cursor:pointer}
.note summary:hover{color:var(--aqua)}
.note ul{list-style:none;margin:8px 0 0;padding:0;max-height:min(20vh,156px);overflow:auto;overscroll-behavior:contain}
.note li{padding:5px 0;overflow-wrap:anywhere}
.note b{display:block;color:#eefaff}
.note button{margin-top:6px;color:var(--aqua)}

@media(max-width:720px),(max-height:570px){
  .evolution{--row:46px}
  .wheel:not(.single){height:calc(3 * var(--row));box-sizing:content-box}
  .wheel:not(.short) .entry:first-of-type{margin-top:calc(-1 * var(--row))}
  header{padding:0 12px}
  .handle{min-height:41px}
  footer{padding:6px 12px}
  .entry.selected b{font-size:14px}
  .heading{padding:7px 10px;gap:6px;max-width:calc(100% - 160px)}
}
@media(max-width:720px){
  .legend{bottom:auto;top:82px;padding:4px 8px}
  .evolution>.evolution-scale{bottom:auto;top:87px;left:calc(var(--edge) + 112px)}
  .reel{max-height:calc(100% - 122px)}
}
@media(max-height:460px){
  .wheel:not(.single){height:var(--row)}
  .wheel.short:not(.single) .entry:first-of-type{margin-top:calc(-1 * var(--row))}
  .wheel:not(.short) .entry:first-of-type{margin-top:calc(-2 * var(--row))}
}
@media(prefers-reduced-motion:reduce){.entry{transition:none}}
</style>
