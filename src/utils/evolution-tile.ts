import type L from 'leaflet'
import type { CoverageAwareArcGisTileLayer } from './map-service-layer'

export class EmptyCoverageError extends Error {}

// 部分 ArcGIS 网关对 200 返回 CORS 头，对 404 不返回。禁止将所有跨域错误当作无覆盖。
async function sampleTile(url:string, x:number, y:number, signal:AbortSignal, allowDirect:boolean) {
  let response:Response
  try {
    response=await fetch(url,{signal})
  } catch(e) {
    if (signal.aborted || !(e instanceof TypeError)) throw e
    if (!allowDirect) return 'unknown'
    const img=new Image()
    const cancel=()=>{img.src=''}
    signal.addEventListener('abort',cancel,{once:true})
    try {
      img.src=url
      await img.decode()
      return 'visible'
    } catch {return 'unknown'}
    finally {signal.removeEventListener('abort',cancel)}
  }
  if (response.status===404 || response.status===204) return 'missing'
  if (!response.ok) throw new Error('瓦片请求失败（'+response.status+'）')
  const bitmap=await createImageBitmap(await response.blob())
  try {
    // 读取任务点周围的小块，避免单个透明像素导致误判。
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=9
    const ctx=canvas.getContext('2d')
    if (!ctx) return 'unknown'
    ctx.drawImage(bitmap,4-Math.floor(x*bitmap.width),4-Math.floor(y*bitmap.height))
    const pixels=ctx.getImageData(0,0,9,9).data
    return pixels.some((v,i)=>i%4===3 && v>0)?'visible':'transparent'
  } finally {bitmap.close()}
}

// 标准墨卡托缓存。先验证任务所在瓦片，缺片时最多向上找三级。
export async function sampleEvolutionZoom(map:L.Map, layer:CoverageAwareArcGisTileLayer, point:L.LatLngTuple, signal:AbortSignal, zoom=map.getZoom()) {
  const min=layer.options.minNativeZoom??0
  const level=Math.max(min,Math.min(Math.round(zoom),layer.options.maxNativeZoom??22))
  let transparent=false,unknown=false
  const timeout=new AbortController()
  const onCancel=()=>timeout.abort()
  signal.addEventListener('abort',onCancel,{once:true})
  const timer=window.setTimeout(onCancel,6500)
  try {
    for (let z=level;z>=Math.max(min,level-3);z--) {
      signal.throwIfAborted()
      const p=map.project(point,z).divideBy(256)
      const col=Math.floor(p.x),row=Math.floor(p.y)
      const state=await sampleTile(layer.tileAddress(z,col,row),p.x-col,p.y-row,timeout.signal,z===level)
      timeout.signal.throwIfAborted()
      if (state==='visible') return z===level ? undefined : z
      if (state==='transparent') transparent=true
      if (state==='unknown') unknown=true
    }
    if (unknown && !transparent) throw new Error('瓦片不可用或跨域访问受限')
    throw new EmptyCoverageError(transparent?'任务位置采样为空白':'任务位置缺少瓦片')
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort',onCancel)
  }
}
