import { computed, shallowRef } from 'vue'
import L from 'leaflet'
import type { ImageRecord } from '@/api/imagery'
import { boundaryExtent, parseBoundary, type Boundary } from '@/utils/imagery-boundary'
import { DomPreviewError, isDomDescriptor, loadDomDescriptor } from '@/utils/dom-preview'
import { createMapServiceLayer, MAP_SERVICE_IMAGERY_PANE } from '@/utils/map-service-layer'

export type PreviewImage = Pick<ImageRecord,'id'|'name'|'serviceType'|'serviceUrl'|'status'|'remark'> & {
  reference?: Boundary|string
}

interface Slot {
  image:PreviewImage
  geometry?:Boundary
  order:number
  request:AbortController
  bounds?:L.LatLngBounds
  layer?:L.Layer
  pending:boolean
  error:string
}

function geometryOf(value:PreviewImage['reference']){
  if(typeof value!=='string')return value
  try{return parseBoundary(value)}catch{return undefined}
}

function boundsOf(geometry?:Boundary){
  if(!geometry)return
  const [w,s,e,n]=boundaryExtent(geometry)
  return L.latLngBounds([s,w],[n,e])
}

function setOrder(slot:Slot){
  if(slot.layer instanceof L.GridLayer || slot.layer instanceof L.LayerGroup)
    slot.layer.setZIndex(slot.order+1)
}

export function usePreviewLayers(){
  // Leaflet 实例保持非响应式，按文件 ID 增量维护。异步返回顺序不改变叠放顺序。
  const slots=new Map<string,Slot>()
  const descriptors=new Map<string,Awaited<ReturnType<typeof loadDomDescriptor>>>()
  const sourceBounds=shallowRef<L.LatLngBounds>()
  const references=shallowRef<Array<Boundary|L.LatLngBounds>>([])
  const issues=shallowRef<string[]>([])
  const pending=shallowRef(0)
  const message=computed(()=>{
    if(issues.value.length)return slots.size===1?issues.value[0]:issues.value.length+' 份来源暂不可预览'
    return pending.value?'正在加载 '+pending.value+' 份影像…':''
  })

  function updateStatus(){
    const ordered=[...slots.values()].sort((a,b)=>a.order-b.order)
    pending.value=ordered.filter(slot=>slot.pending).length
    issues.value=ordered.filter(slot=>slot.error).map(slot=>slots.size===1?slot.error:
      (slot.order+1)+' · '+slot.image.name+'　'+slot.error)
  }

  function updateBounds(){
    const next=L.latLngBounds([])
    const ranges:Array<Boundary|L.LatLngBounds>=[]
    for(const slot of slots.values()){
      if(!slot.bounds?.isValid())continue
      next.extend(slot.bounds)
      ranges.push(slot.geometry??slot.bounds)
    }
    references.value=ranges
    sourceBounds.value=next.isValid()?next:undefined
  }

  function remove(key:string,slot:Slot){
    slots.delete(key)
    slot.request.abort()
    slot.layer?.remove()
  }

  function clearLayers(){
    slots.forEach((slot,key)=>remove(key,slot))
    updateBounds()
    updateStatus()
  }

  async function domLayer(slot:Slot){
    const url=slot.image.serviceUrl
    const timeout=window.setTimeout(()=>slot.request.abort(),8000)
    try{
      const descriptor=descriptors.get(url)??await loadDomDescriptor(url,slot.request.signal)
      slot.request.signal.throwIfAborted()
      if(!descriptors.has(url)&&descriptors.size>=10)descriptors.delete(descriptors.keys().next().value!)
      descriptors.set(url,descriptor)
      const {template,...options}=descriptor
      return {
        layer:L.tileLayer(template,{...options,pane:MAP_SERVICE_IMAGERY_PANE,
          minZoom:Math.max(0,options.minNativeZoom-5),maxZoom:22,noWrap:true,keepBuffer:1}),
        bounds:L.latLngBounds(options.bounds),
      }
    }finally{window.clearTimeout(timeout)}
  }

  async function load(map:L.Map,slot:Slot,fitAll:()=>void){
    const {image}=slot
    const current=()=>slots.get(String(image.id))===slot
    const dom=isDomDescriptor(image.serviceUrl)
    function status(error:string){
      if(!current())return
      slot.pending=false
      slot.error=error
      updateStatus()
    }
    try{
      if(!image.serviceUrl){status('缺少在线瓦片地址');return}
      const handle=dom?await domLayer(slot):await createMapServiceLayer({
        ...image,type:image.serviceType,dataType:'IMAGERY',
        boundaryGeojson:slot.geometry?JSON.stringify(slot.geometry):undefined,
      },undefined,{fallbackRequestBounds:slot.bounds})
      if(!current())return
      if(handle.bounds?.isValid()&&(!slot.bounds||dom)){
        const expanded=!slot.bounds?.contains(handle.bounds)
        slot.bounds=handle.bounds
        updateBounds()
        if(expanded)fitAll()
      }
      const layer=slot.layer=handle.layer
      setOrder(slot)
      if(layer instanceof L.GridLayer){
        let loaded=false
        const check=()=>{
          if(!current()||loaded)return
          // 平移至其他成果时，视野外的图层不计为失败。
          status(slot.bounds&&!map.getBounds().intersects(slot.bounds)?'':'当前视野未加载到来源瓦片')
        }
        layer.on('loading',()=>{loaded=false}).on('tileload',()=>{
          if(!loaded){loaded=true;status('')}
        }).on('load',check)
        layer.addTo(map)
        if(!layer.isLoading())check()
      }else{
        layer.addTo(map)
        status('')
      }
    }catch(e){
      status(e instanceof DomPreviewError?e.message:dom?'无法读取来源瓦片描述，请检查网络或刷新来源':'影像服务不可用')
    }
  }

  function syncLayers(map:L.Map,images:PreviewImage[],fitAll:()=>void){
    const ids=new Set(images.map(image=>String(image.id)))
    slots.forEach((slot,key)=>{if(!ids.has(key))remove(key,slot)})
    const added:Slot[]=[]
    images.forEach((image,order)=>{
      const key=String(image.id)
      const old=slots.get(key)
      if(old){
        const prev=old.image
        if(prev.serviceUrl===image.serviceUrl&&prev.serviceType===image.serviceType&&prev.remark===image.remark
          &&(isDomDescriptor(image.serviceUrl)||prev.reference===image.reference)){
          old.order=order
          setOrder(old)
          return
        }
        remove(key,old)
      }
      const geometry=geometryOf(image.reference)
      const slot:Slot={image,geometry,order,request:new AbortController(),bounds:boundsOf(geometry),pending:true,error:''}
      slots.set(key,slot)
      added.push(slot)
    })
    updateBounds()
    updateStatus()
    fitAll()
    for(const slot of added)void load(map,slot,fitAll)
  }

  return {sourceBounds,references,message,issues,syncLayers,clearLayers}
}
