import L from 'leaflet'
import type { TaskGeometryFeatureCollection } from '@/api/governance-task'
import type { TopicImage } from './topic-imagery'
import { createTopicImageLayer } from './map-service-layer'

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
  const observer=new ResizeObserver(()=>{map.invalidateSize();fit()})
  observer.observe(container)

  // 两个固定窗格交替显示，同期图幅作为一个整体过渡，边界始终在最上层。
  const slots=[0,1].map(i=>{
    const name='evolution-'+i
    const pane=map.createPane(name)
    Object.assign(pane.style,{zIndex:'310',opacity:'0',pointerEvents:'none'})
    return {name,pane,layer:undefined as L.Layer|undefined}
  })
  let active=0
  let pending:AbortController|undefined
  let fadeTimer:number|undefined
  function cancel() {
    pending?.abort()
    pending=undefined
    const next=slots[1-active]!
    next.layer?.remove()
    next.layer=undefined
    next.pane.style.opacity='0'
    window.clearTimeout(fadeTimer)
  }
  async function prepare(image:TopicImage) {
    cancel()
    const controller=new AbortController()
    pending=controller
    const {signal}=controller
    const next=slots[1-active]!
    const {layer}=await createTopicImageLayer(image,{fallbackRequestBounds:bounds})
    if (signal.aborted) return
    next.layer=layer
    const grids:L.GridLayer[]=[]
    function assign(child:L.Layer) {
      if (child instanceof L.LayerGroup) {child.eachLayer(assign);return}
      child.options.pane=next.name
      if (child instanceof L.GridLayer) grids.push(child)
    }
    assign(layer)
    await new Promise<void>((resolve,reject)=>{
      const loaded=new Set<L.GridLayer>()
      const mark=(e:L.LeafletEvent)=>{loaded.add(e.target)}
      const check=()=>{
        if (!grids.some(g=>g.isLoading())) finish(loaded.size===grids.length)
      }
      const abort=()=>finish(true)
      const timeout=window.setTimeout(()=>finish(false),16000)
      function finish(ok:boolean) {
        window.clearTimeout(timeout)
        signal.removeEventListener('abort',abort)
        grids.forEach(g=>g.off('tileload',mark).off('load',check))
        if (ok) resolve()
        else {
          // Leaflet 在 load 回调结束后仍访问当前地图，不能同步移除失败图层。
          queueMicrotask(()=>{
            if (next.layer===layer) {layer.remove();next.layer=undefined}
          })
          reject(new Error('本期影像未能完整加载'))
        }
      }
      signal.addEventListener('abort',abort)
      grids.forEach(g=>g.on('tileload',mark).on('load',check))
      layer.addTo(map)
      check()
    })
    if (signal.aborted) return
    return ()=>{
      if (signal.aborted) return
      const old=slots[active]!
      active=1-active
      const duration=window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 950
      for (const slot of slots) slot.pane.style.transition='opacity '+duration+'ms ease-in-out'
      next.pane.style.opacity='1'
      old.pane.style.opacity='0'
      fadeTimer=window.setTimeout(()=>{old.layer?.remove();old.layer=undefined},duration)
    }
  }
  return {map,fit,prepare,dispose(){cancel();observer.disconnect();map.remove()}}
}
