import L from 'leaflet'
import type { TaskGeometryFeatureCollection } from '@/api/governance-task'
import type { MapServiceItem } from '@/api/map-service'
import { memberSample, evolutionPeriods, taskSample, type EvolutionPeriod } from './area-evolution'
import { EmptyCoverageError, sampleEvolutionZoom } from './evolution-tile'
import { createMapServiceLayer, CoverageAwareArcGisTileLayer } from './map-service-layer'

class NoDecodedTileError extends EmptyCoverageError {}

// 同一套加载检查用于小范围预检和实际播放，避免把 Leaflet 的 load（请求结束）误当成 tileload（瓦片成功）。
async function loadGrids(map:L.Map,layer:L.Layer,pane:string,signal:AbortSignal,probe=false,priority?:[number,number]) {
  signal.throwIfAborted()
  const grids:L.GridLayer[]=[]
  function assign(child:L.Layer) {
    if (child instanceof L.LayerGroup) {child.eachLayer(assign);return}
    child.options.pane=pane
    if (child instanceof L.GridLayer) grids.push(child)
  }
  assign(layer)
  if (!grids.length) throw new EmptyCoverageError('没有可播放的影像图层')
  const loaded=new Set<L.GridLayer>()
  // 首帧在任务位置已可见时展示，其余瓦片由 Leaflet 继续补齐。
  let priorityReady=false
  let decoded=false
  const mark=(e:L.TileEvent)=>{
    decoded=true
    if(!probe || visibleTile(e.tile)) loaded.add(e.target)
    if(priority && !priorityReady) {
      const point=map.project([priority[1],priority[0]],e.coords.z)
      const cell=point.unscaleBy((e.target as L.GridLayer).getTileSize()).floor()
      priorityReady=cell.equals(e.coords)
    }
    if(priorityReady) check()
  }
  let timer:number|undefined
  let check:()=>void
  let abort:()=>void
  try {
    await new Promise<void>((resolve,reject)=>{
      let adding=true
      check=()=>{
        if (adding) return
        if (!priorityReady || loaded.size<grids.length) {
          if (grids.some(g=>g.isLoading())) return
        }
        if (loaded.size===grids.length) resolve()
        else if(decoded) reject(new EmptyCoverageError('任务位置瓦片透明'))
        else reject(new NoDecodedTileError('任务位置未加载到有效瓦片'))
      }
      abort=()=>reject(signal.reason)
      timer=window.setTimeout(()=>reject(new Error('瓦片加载超时')),probe?6500:16000)
      signal.addEventListener('abort',abort,{once:true})
      grids.forEach(g=>g.on('tileload',mark).on('load',check))
      layer.addTo(map)
      adding=false
      check()
    })
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort',abort!)
    grids.forEach(g=>g.off('tileload',mark).off('load',check))
  }
}

// 部分重投影服务会以透明画布表示缺片。跨域图片不可读时按浏览器实际解码结果判断。
function visibleTile(tile:HTMLElement) {
  if (!(tile instanceof HTMLImageElement || tile instanceof HTMLCanvasElement)) return true
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=32
  const context=canvas.getContext('2d',{willReadFrequently:true})
  if (!context) return true
  try {
    context.drawImage(tile,0,0,32,32)
    return context.getImageData(0,0,32,32).data.some((v,i)=>i%4===3 && v>0)
  } catch {return true}
}

export function createEvolutionMap(container:HTMLElement, geometry:TaskGeometryFeatureCollection) {
  const map=L.map(container,{zoomControl:false, attributionControl:false, maxZoom:22, zoomSnap:0.25})
  const token=import.meta.env.VITE_TIANDITU_TOKEN
  if (token) L.tileLayer('https://t{s}.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk='+token,
    {subdomains:'0123',maxNativeZoom:18,maxZoom:22}).addTo(map)

  const style={color:'#ffdf75',weight:2.5,opacity:1,fillOpacity:0.025,interactive:false}
  const range=geometry as GeoJSON.FeatureCollection
  L.geoJSON(range,{style:{...style,color:'#0d202a',weight:5,opacity:0.72},pointToLayer:(_,p)=>L.circleMarker(p,{radius:9,color:'#0d202a'})}).addTo(map)
  const outline=L.geoJSON(range,{style,pointToLayer:(_,p)=>L.circleMarker(p,{...style,radius:8})}).addTo(map)
  const bounds=outline.getBounds()
  function fit() {
    const compact=container.clientWidth<=720
    const bottom=container.clientHeight<=460 ? 160 : 270
    map.fitBounds(bounds,{paddingTopLeft:[32,compact?116:86],paddingBottomRight:compact?[32,Math.min(bottom,container.clientHeight*.5)]:[370,65],maxZoom:19,animate:false})
  }
  fit()
  // 同一视野复用已挂载的影像。窗格按需分配，旧窗格清空后再用，避免图层和 DOM 无限增长。
  type Frame = {
    name:string
    pane:HTMLElement
    controller:AbortController
    loadMs?:number
    layer?:L.Layer
    ready?:Promise<(()=>void)|undefined>
  }
  const frames=new Map<EvolutionPeriod,Frame>()
  const panes:string[]=[]
  let active:Frame|undefined
  let created=0
  function discard(period:EvolutionPeriod,frame:Frame) {
    if(frames.get(period)!==frame) return
    frames.delete(period)
    frame.controller.abort()
    frame.layer?.remove()
    frame.pane.style.transition='none'
    frame.pane.style.opacity='0'
    panes.push(frame.name)
  }
  function invalidate() {
    if (!active) return
    for(const [period,frame] of frames) if(frame!==active) discard(period,frame)
  }
  // 先移除隐藏层，防止每次拖动、缩放时所有缓存期次都跟随请求新瓦片。
  map.on('movestart zoomstart',invalidate)
  const observer=new ResizeObserver(()=>{
    const size=map.getSize()
    if(size.x===container.clientWidth && size.y===container.clientHeight) return
    invalidate()
    map.invalidateSize()
    fit()
  })
  observer.observe(container)
  function showFrame(frame:Frame) {
    if(frame.controller.signal.aborted) return
    const duration=!active || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 950
    const transition='opacity '+duration+'ms ease-in-out'
    if(active) {
      active.pane.style.transition=transition
      active.pane.style.opacity='0'
    }
    frame.pane.style.transition=transition
    frame.pane.style.opacity='1'
    active=frame
  }
  const sample=taskSample(geometry)
  const checkedLevels=new Map<string,number|undefined>()
  const lifetime=new AbortController()
  const initialZoom=Math.round(map.getZoom())
  async function applyNativeZoom(service:MapServiceItem, layer:CoverageAwareArcGisTileLayer,
    center:L.LatLngTuple, level:number, signal:AbortSignal) {
    const key=service.id+'/'+level
    if(!checkedLevels.has(key)) {
      const zoom=await sampleEvolutionZoom(map,layer,center,signal,level)
      signal.throwIfAborted()
      checkedLevels.set(key,zoom)
    }
    const zoom=checkedLevels.get(key)
    if(zoom!==undefined) layer.options.maxNativeZoom=zoom
  }
  async function verifyMember(service:MapServiceItem,point:[number,number]) {
    const signal=lifetime.signal
    signal.throwIfAborted()
    const {layer}=await createMapServiceLayer(service,undefined,{fallbackRequestBounds:bounds})
    signal.throwIfAborted()
    const center:L.LatLngTuple=[point[1],point[0]]
    if(layer instanceof CoverageAwareArcGisTileLayer) {
      return applyNativeZoom(service,layer,center,initialZoom,signal)
    }
    // 仅加载任务点附近的瓦片。复用真实图层以保留本地鉴权、TMS 行号和重投影规则。
    const host=document.createElement('div')
    host.style.cssText='position:absolute;visibility:hidden;width:2px;height:2px;pointer-events:none'
    container.appendChild(host)
    const probe=L.map(host,{center,zoom:initialZoom,maxZoom:22,zoomControl:false,attributionControl:false,
      zoomAnimation:false,fadeAnimation:false,trackResize:false,keyboard:false})
    try {
      // 普通远端图片尽量读取透明度。不允许跨域读像素的服务仍可用浏览器图片模式播放。
      const cors=layer instanceof L.TileLayer && /^https?:/i.test(service.serviceUrl) && !layer.options.crossOrigin
      if(cors) layer.options.crossOrigin='anonymous'
      try {await loadGrids(probe,layer,'tilePane',signal,true)}
      catch(error) {
        if(!cors || !(error instanceof NoDecodedTileError)) throw error
        layer.remove()
        layer.options.crossOrigin=false
        await loadGrids(probe,layer,'tilePane',signal,true)
      }
    } finally { probe.remove();host.remove() }
  }
  async function verify(period:EvolutionPeriod) {
    const members=period.image.periodServices || [period.image]
    const available:MapServiceItem[]=[]
    let failure:unknown
    for(const member of members) {
      lifetime.signal.throwIfAborted()
      try {
        const point=members.length>1 ? memberSample(geometry,member) : sample
        if(!point) continue
        await verifyMember(member,point)
        available.push(member)
      } catch (e) { failure=e }
    }
    lifetime.signal.throwIfAborted()
    if(available.length===members.length) return period
    // 有冗余图幅时只保留可用成员，再次确认剩余图幅能完整覆盖。
    const reduced=evolutionPeriods(geometry,available)[0]
    if(!reduced) throw failure || new EmptyCoverageError('可用图幅未完整覆盖任务范围')
    return {...period,image:reduced.image}
  }
  async function loadFrame({image}:EvolutionPeriod,next:Frame) {
    const {signal}=next.controller
    const members=image.periodServices || [image]
    const layers=await Promise.all(members.map(async member=>{
      const {layer}=await createMapServiceLayer(member,undefined,{fallbackRequestBounds:bounds})
      signal.throwIfAborted()
      if(layer instanceof CoverageAwareArcGisTileLayer) {
        const point=members.length>1 ? memberSample(geometry,member) : sample
        if(point) await applyNativeZoom(member,layer,[point[1],point[0]],Math.round(map.getZoom()),signal)
      }
      return layer
    }))
    if(signal.aborted) return
    const layer=layers.length===1 ? layers[0]! : L.layerGroup(layers)
    next.layer=layer
    await loadGrids(map,layer,next.name,signal,false,!active ? sample : undefined)
    if(signal.aborted) return
    return ()=>showFrame(next)
  }
  function prepare(period:EvolutionPeriod) {
    const cached=frames.get(period)
    if(cached?.ready) {
      frames.delete(period)
      frames.set(period,cached)
      return cached.ready
    }
    // 只允许一个后台加载中的期次，已完成的期次可复用。
    for(const [item,frame] of frames) {
      if(frame!==active && frame.loadMs===undefined) discard(item,frame)
    }
    // 上限 8 期，按当前瓦片尺寸估计约 128 MiB 的解码像素预算，至少保留过渡所需的两层。
    const size=map.getSize()
    const tiles=(Math.ceil(size.x/256)+1)*(Math.ceil(size.y/256)+1)
    let budget=512-tiles*(period.image.periodServices?.length || 1)
    for(const frame of frames.values()) budget-=frame.pane.querySelectorAll('.leaflet-tile').length
    // 循环顺序访问时仅按最久未用回收会导致每轮全部失效。优先保留加载耗时长的期次。
    const victims=[...frames].filter(([,frame])=>frame!==active)
      .sort((a,b)=>(a[1].loadMs??0)-(b[1].loadMs??0))
    for(const [item,frame] of victims) {
      if(frames.size<8 && (budget>=0 || frames.size<=1)) break
      budget+=frame.pane.querySelectorAll('.leaflet-tile').length
      discard(item,frame)
    }
    const name=panes.pop() ?? 'evolution-'+created++
    const pane=map.getPane(name) ?? map.createPane(name)
    Object.assign(pane.style,{zIndex:'310',opacity:'0',pointerEvents:'none'})
    const started=performance.now()
    const frame:Frame={name,pane,controller:new AbortController()}
    frames.set(period,frame)
    const ready=loadFrame(period,frame).then(show=>{
      frame.loadMs=performance.now()-started
      return show
    },error=>{
      if(frame.controller.signal.aborted) return undefined
      discard(period,frame)
      throw error
    })
    frame.ready=ready
    return ready
  }
  function dispose() {
    lifetime.abort()
    observer.disconnect()
    map.off('movestart zoomstart',invalidate)
    for(const [period,frame] of frames) discard(period,frame)
    active=undefined
    map.remove()
  }
  return {map,fit,verify,prepare,dispose}
}
