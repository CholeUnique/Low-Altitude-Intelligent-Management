<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import L from 'leaflet'
import droneIconUrl from '@/assets/icons/drone.svg'
import { mountDroneModel, type DroneModelMarker } from '@/utils/drone-model-marker'
import type { CollectionMediaEntry } from '@/utils/collection-media-pager'
import { generateFlightReviewSrt, getFlightReviewVideoSrtFile } from '@/api/flight-review'
import { decodeVideoSrt } from '@/utils/video-telemetry'
import { prepareTranscodedVideo } from '@/utils/video-transcode'
import { photoQuadMatrix } from '@/utils/collection-photo-map'
import { bindProjectionFrameClock, projectionMediaOrigin } from '@/utils/video-projection-clock'
import { imageMotion, measuredTelemetryOffset, type GrayFrame, type TurnSample } from '@/utils/video-visual-motion'
import { parseProjectionSrt, projectionAtTime, projectionCourseHeading, projectionModelHeadingOffset, projectionHorizontalFov, projectionMissing, videoGroundCorners, videoRouteCorners, videoTrackSegments, type ProjectionPoint } from '@/utils/video-ground-projection'
import VideoPlaybackLocation from './VideoPlaybackLocation.vue'

const props=defineProps<{map:L.Map;entry:CollectionMediaEntry}>()
const emit=defineEmits<{close:[]}>()
const video=ref<HTMLVideoElement>(),url=ref(''),busy=ref(true),error=ref(''),playbackPrompt=ref(''),srtError=ref(''),frameError=ref(''),time=ref(0)
const points=shallowRef<ProjectionPoint[]>([]),flatGround=ref(false),fov=ref<number|string>(''),takeoffHeight=ref<number|string>(0),opacity=ref(.8),follow=ref(true)
const modelHeadingOffset=computed(()=>projectionModelHeadingOffset(points.value))
const routeAligned=ref(true)
const trackBusy=ref(false),trackSource=ref('后端配套 SRT'),generating=ref(false)
const automaticOffset=ref<number>(),manualOffset=ref<number|string>(''),visualYaw=ref<number>()
const telemetryOffset=computed(()=>manualOffset.value===''?(automaticOffset.value??0):Number(manualOffset.value))
const position=computed(()=>{
  if(!Number.isFinite(telemetryOffset.value))return
  const point=projectionAtTime(points.value,time.value+telemetryOffset.value)
  return point&&visualYaw.value!==undefined?{...point,yaw:visualYaw.value}:point
})
const aspect=ref(0)
const scalePercent=ref<number|string>(100),yawOffset=ref<number|string>(0),eastOffset=ref<number|string>(0),northOffset=ref<number|string>(0)
const calibration=computed(()=>({flatGround:flatGround.value,horizontalFov:fov.value===''?undefined:Number(fov.value),takeoffHeight:takeoffHeight.value===''?NaN:Number(takeoffHeight.value),scale:scalePercent.value===''?NaN:Number(scalePercent.value)/100,yawOffset:yawOffset.value===''?NaN:Number(yawOffset.value),eastOffset:eastOffset.value===''?NaN:Number(eastOffset.value),northOffset:northOffset.value===''?NaN:Number(northOffset.value)}))
const missing=computed(()=>projectionMissing(position.value,calibration.value))
const dataMissing=computed(()=>missing.value.filter(item=>item!=='地面高程／平地近似确认'))
const effectiveFov=computed(()=>projectionHorizontalFov(position.value,calibration.value))
const estimatedFov=computed(()=>fov.value===''&&position.value?.horizontalFov===undefined&&position.value?.equivalentFocalMm!==undefined)
const routeHeading=computed(()=>projectionCourseHeading(points.value,time.value+telemetryOffset.value)
  ?? position.value?.aircraftYaw
  ?? (position.value?.yaw===undefined?undefined:position.value.yaw+modelHeadingOffset.value))
const currentCorners=computed(()=>routeAligned.value
  ? videoRouteCorners(position.value,aspect.value,calibration.value,routeHeading.value)
  : videoGroundCorners(position.value,aspect.value,calibration.value))
const status=computed(()=>srtError.value||frameError.value||(dataMissing.value.length?`需补充投影参数：${dataMissing.value.join('、')}`:!aspect.value?'正在读取视频尺寸…':!flatGround.value?'数据已就绪，点击“开始叠加到地图”即可按平地近似显示。':!currentCorners.value?'当前镜头接近地平线，暂不铺地；下视后自动叠加。':`正在叠加到地图 · 画面与边框逐解码帧同步`))
const controller=new AbortController()
const layers=L.layerGroup().addTo(props.map)
let marker:L.Marker|undefined,disposed=false,fallback=false,frameReady=false,fitNextFrame=false
let droneModel:DroneModelMarker|undefined
let mediaOrigin=0,originKnown=false
let motionFrame:GrayFrame|undefined,motionTime:number|undefined,quietSince:number|undefined,lastOffsetCheck=-Infinity
let motionCanvas:HTMLCanvasElement|undefined,motionContext:CanvasRenderingContext2D|null=null,acceptedOffset:number|undefined,acceptedCount=0
const turnSamples:TurnSample[]=[]
let calibrationKey=''
let playbackPromptTimer:ReturnType<typeof setTimeout>|undefined
function clearPlaybackPrompt(){if(playbackPromptTimer!==undefined){clearTimeout(playbackPromptTimer);playbackPromptTimer=undefined}playbackPrompt.value=''}
function showPlaybackPrompt(){clearPlaybackPrompt();playbackPrompt.value='请点击视频的播放按钮开始播放。';playbackPromptTimer=setTimeout(()=>{playbackPrompt.value='';playbackPromptTimer=undefined},3500)}
function resetMotion(){motionFrame=undefined;motionTime=undefined;visualYaw.value=undefined;quietSince=undefined;turnSamples.length=0;acceptedOffset=undefined;acceptedCount=0;lastOffsetCheck=-Infinity}
function trackFrame(player:HTMLVideoElement,frameTime:number){
  const point=projectionAtTime(points.value,frameTime+telemetryOffset.value)
  // Planar image rotation measures yaw only for a near-nadir, unrolled camera.
  if(!point||point.yaw===undefined||(point.pitch??0)>-80||Math.abs(point.roll??90)>5){resetMotion();return}
  if(!motionCanvas){motionCanvas=document.createElement('canvas');motionContext=motionCanvas.getContext('2d',{willReadFrequently:true})}
  if(!motionContext)return
  const factor=Math.min(192/player.videoWidth,144/player.videoHeight),width=Math.round(player.videoWidth*factor),height=Math.round(player.videoHeight*factor)
  if(motionCanvas.width!==width||motionCanvas.height!==height){motionCanvas.width=width;motionCanvas.height=height;resetMotion()}
  let frame:GrayFrame
  try{
    motionContext.drawImage(player,0,0,width,height)
    const rgba=motionContext.getImageData(0,0,width,height).data,pixels=new Float32Array(width*height)
    for(let i=0;i<pixels.length;i++)pixels[i]=rgba[i*4]!*.299+rgba[i*4+1]!*.587+rgba[i*4+2]!*.114
    frame={width,height,pixels}
  }catch{resetMotion();return} // CORS/decoder restrictions never break playback.
  const elapsed=motionTime===undefined?0:frameTime-motionTime
  if(elapsed===0&&motionFrame)return
  const motion=motionFrame&&elapsed>0&&elapsed<=.35?imageMotion(motionFrame,frame):undefined
  if(motion&&visualYaw.value!==undefined){
    // Ground texture rotates opposite to camera yaw. This is current-frame
    // motion, so a delayed/smoothed subtitle cannot postpone an actual turn.
    visualYaw.value=((visualYaw.value-motion.rotation+540)%360)-180
    const previous=projectionAtTime(points.value,frameTime-elapsed+telemetryOffset.value)
    const subtitleSpeed=previous?.yaw===undefined?Infinity:Math.abs(((point.yaw-previous.yaw+540)%360)-180)/elapsed
    if(Math.abs(motion.rotation)/elapsed<2&&subtitleSpeed<2){
      quietSince??=frameTime
      if(frameTime-quietSince>1){const delta=((point.yaw-visualYaw.value+540)%360)-180;visualYaw.value+=delta*(1-Math.exp(-elapsed/4))}
    }else quietSince=undefined
  }else{
    resetMotion();visualYaw.value=point.yaw
  }
  motionFrame=frame;motionTime=frameTime
  turnSamples.push({time:frameTime,heading:visualYaw.value})
  while(turnSamples.length&&turnSamples[0]!.time<frameTime-24)turnSamples.shift()
  if(quietSince!==undefined&&frameTime-quietSince>1&&frameTime-lastOffsetCheck>.5&&turnSamples.length>70){
    lastOffsetCheck=frameTime
    const offset=measuredTelemetryOffset(turnSamples,t=>projectionAtTime(points.value,t)?.yaw)
    if(offset!==undefined){
      if(acceptedOffset!==undefined&&Math.abs(offset-acceptedOffset)<=.15)acceptedCount++;else acceptedCount=1
      acceptedOffset=offset
      if(acceptedCount>=3&&manualOffset.value===''){
        automaticOffset.value=offset
        try{if(calibrationKey)localStorage.setItem(calibrationKey,String(offset))}catch{/* Storage can be disabled. */}
      }
    }
  }
}
let trackVersion=0
const tracks:L.Polyline[]=[]
let surface:HTMLCanvasElement|undefined,surfaceContext:CanvasRenderingContext2D|null=null,surfaceLayer:L.Layer|undefined
class GroundFrame extends L.Layer {
  onAdd(map:L.Map){map.getPane('collection-video')!.appendChild(surface!);return this}
  onRemove(){surface?.remove();return this}
}
function hideSurface(){if(surface)surface.style.display='none'}
function readMediaOrigin(){if(!originKnown&&video.value){const origin=projectionMediaOrigin(video.value);if(origin!==undefined){mediaOrigin=origin;originKnown=true}}}
function updateGeometry(){
  if(disposed)return
  const point=position.value
  if(!point){if(marker)layers.removeLayer(marker);hideSurface();return}
  if(!marker)marker=L.marker([point.latitude,point.longitude],{icon:L.divIcon({className:'projection-drone-marker',html:`<span class="projection-drone-model"><img src="${droneIconUrl}" alt=""/></span>`,iconSize:[52,52],iconAnchor:[26,26]}),interactive:false,keyboard:false,zIndexOffset:1000,title:'无人机位置',alt:'无人机'}).addTo(layers)
  else{marker.setLatLng([point.latitude,point.longitude]);if(!layers.hasLayer(marker))marker.addTo(layers)}
  const model=marker.getElement()?.querySelector<HTMLElement>('.projection-drone-model')
  if(model&&droneModel?.element!==model){droneModel?.dispose();droneModel=mountDroneModel(model)}
  const cameraHeading=point.yaw===undefined?undefined:point.yaw+(calibration.value.yawOffset||0)
  const heading=routeAligned.value?routeHeading.value:cameraHeading===undefined?undefined:cameraHeading+modelHeadingOffset.value
  if(heading!==undefined){
    droneModel?.setHeading(heading)
    surface?.setAttribute('data-camera-heading',String(cameraHeading))
    surface?.setAttribute('data-model-heading-offset',String(modelHeadingOffset.value))
    surface?.setAttribute('data-display-heading',String(heading))
    surface?.setAttribute('data-projection-mode',routeAligned.value?'route-rectangle':'camera-perspective')
  }
  const corners=currentCorners.value
  if(!corners||!surface||!frameReady||frameError.value){hideSurface();return}
  const matrix=photoQuadMatrix(corners.map(([lng,lat])=>{const p=props.map.latLngToLayerPoint([lat,lng]);return [p.x,p.y]}),[surface.width,surface.height])
  if(!matrix){hideSurface();return}
  surface.style.display='block';surface.style.transform=matrix;surface.style.opacity=String(opacity.value)
}
function captureFrame(mediaTime:number){
  const player=video.value
  if(disposed||!player||player.seeking||player.readyState<2||!player.videoWidth||!player.videoHeight)return
  readMediaOrigin()
  const width=Math.min(960,player.videoWidth),height=Math.round(width*player.videoHeight/player.videoWidth)
  if(!surface){
    surface=document.createElement('canvas');surface.className='collection-video-ground-frame';surface.style.cssText='position:absolute;left:0;top:0;max-width:none;transform-origin:0 0;pointer-events:none;'
    surfaceContext=surface.getContext('2d');surfaceLayer=new GroundFrame().addTo(layers)
  }
  if(!surfaceContext){frameError.value='当前浏览器无法创建视频画布。';return}
  if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height}
  surface.style.width=`${width}px`;surface.style.height=`${height}px`
  try{
    surfaceContext.clearRect(0,0,width,height)
    surfaceContext.drawImage(player,0,0,width,height)
    // The outline belongs to the very same bitmap and transform as the video.
    // It cannot rotate/resize independently or lag a newly decoded frame.
    surfaceContext.strokeStyle='#ffe24b';surfaceContext.lineWidth=6
    surfaceContext.strokeRect(3,3,width-6,height-6)
  }catch{frameError.value='视频帧无法读取，保留航迹与播放器；请检查视频跨域和解码支持。';hideSurface();return}
  const frameTime=Math.max(0,mediaTime-mediaOrigin)
  trackFrame(player,frameTime)
  time.value=frameTime;aspect.value=player.videoWidth/player.videoHeight;frameReady=true
  surface.setAttribute('data-frame-time',String(mediaTime))
  surface.setAttribute('data-srt-time',String(time.value+telemetryOffset.value))
  surface.setAttribute('data-telemetry-offset',String(telemetryOffset.value))
  surface.setAttribute('data-visual-yaw',visualYaw.value===undefined?'':String(visualYaw.value))
  surface.setAttribute('data-media-origin',String(mediaOrigin))
  const point=position.value
  surface.setAttribute('data-srt-start',point?String(point.start):'')
  surface.setAttribute('data-srt-end',point?String(point.end):'')
  updateGeometry()
  if(fitNextFrame&&currentCorners.value){fitNextFrame=false;fitCurrentFrame();centerOnDrone(true)}
  else centerOnDrone()
}
// Follow the same decoded frame as the ground image, including paused seeks.
// Short pans smooth normal flight; large timeline jumps recenter immediately.
function centerOnDrone(immediate=false){
  const point=position.value
  if(!follow.value||!point)return
  const center=props.map.getCenter()
  const distance=Math.hypot((center.lng-point.longitude)*Math.cos(point.latitude*Math.PI/180),center.lat-point.latitude)*111320
  if(distance<.01)return
  props.map.panTo([point.latitude,point.longitude],{animate:!immediate&&distance<80,duration:.1,easeLinearity:1,noMoveStart:true})
}
watch(follow,value=>{if(value)centerOnDrone(true)})
// Map movement and parameter edits reproject the last captured frame only.
function sync(){if(video.value)aspect.value=video.value.videoHeight?video.value.videoWidth/video.value.videoHeight:0;readMediaOrigin();updateGeometry()}
function fitCurrentFrame(){if(currentCorners.value){const bounds=L.latLngBounds(currentCorners.value.map(([lng,lat])=>[lat,lng])),width=props.map.getSize().x;props.map.fitBounds(bounds,{paddingTopLeft:[Math.min(430,width*.35),60],paddingBottomRight:[Math.min(360,width*.3),90],maxZoom:19})}}
watch(video,(player,_old,onCleanup)=>{
  frameReady=false;mediaOrigin=0;originKnown=false;hideSurface()
  if(!player)return
  const release=bindProjectionFrameClock(player,captureFrame,()=>{frameReady=false;resetMotion();hideSurface()})
  onCleanup(release)
},{flush:'post'})
function resetAlignment(){scalePercent.value=100;yawOffset.value=0;eastOffset.value=0;northOffset.value=0}
async function startProjection(){
  const player=video.value;if(!player)return
  flatGround.value=true;frameError.value=''
  fitNextFrame=true
  const ratio=player.videoHeight?player.videoWidth/player.videoHeight:0
  readMediaOrigin()
  const point=projectionAtTime(points.value,Math.max(0,player.currentTime-mediaOrigin))
  if(!videoGroundCorners(point,ratio,calibration.value)){
    const first=points.value.find(p=>(p.pitch??0)<=-75&&videoGroundCorners(p,ratio,calibration.value))
    if(first)player.currentTime=first.start+mediaOrigin
  }
  sync()
  if(frameReady&&currentCorners.value&&!player.seeking){fitNextFrame=false;fitCurrentFrame();centerOnDrone(true)}
  clearPlaybackPrompt();try{await player.play()}catch{if(!disposed)showPlaybackPrompt()}
}
function fitTrack(){const segments=videoTrackSegments(points.value);if(segments.length)props.map.fitBounds(L.latLngBounds(segments.flat()),{paddingTopLeft:[80,80],paddingBottomRight:[360,90],maxZoom:18});else if(points.value[0])props.map.setView([points.value[0].latitude,points.value[0].longitude],18)}
async function loadVideo(force=false){
  clearPlaybackPrompt();busy.value=true;error.value=''
  try{const src=await prepareTranscodedVideo(props.entry.media,controller.signal,()=>{},force);if(!disposed)url.value=src}
  catch(reason){if(!disposed)error.value=reason instanceof Error?reason.message:'视频读取失败'}
  finally{if(!disposed)busy.value=false}
}
async function videoError(){
  clearPlaybackPrompt();frameReady=false;hideSurface()
  if(fallback){error.value='兼容视频仍无法播放，请检查文件服务或下载原片。';return}
  fallback=true;url.value='';await loadVideo(true)
}
async function loadTrack(file?:File){
  const version=++trackVersion
  trackBusy.value=true;srtError.value='';points.value=[];hideSurface()
  if(marker)layers.removeLayer(marker)
  for(const track of tracks)track.remove()
  tracks.length=0
  try{
    const source=await decodeVideoSrt(file??await getFlightReviewVideoSrtFile(props.entry.media.id,controller.signal))
    const result=parseProjectionSrt(source)
    if(disposed||version!==trackVersion)return
    if(!result.length)throw new Error('当前视频 SRT 没有有效 GPS，无法显示飞行航迹。')
    trackSource.value=file?`本地：${file.name}`:'后端配套 SRT'
    points.value=result
    resetMotion();automaticOffset.value=undefined;manualOffset.value=''
    // Cache only this video's measured correction, bound to exact SRT content.
    let hash=2166136261;for(let i=0;i<source.length;i++)hash=Math.imul(hash^source.charCodeAt(i),16777619)
    calibrationKey=`video-projection-sync-v1:${props.entry.media.id}:${hash>>>0}`
    try{const stored=localStorage.getItem(calibrationKey);if(stored!==null&&Number.isFinite(Number(stored))&&Math.abs(Number(stored))<=3)automaticOffset.value=Number(stored)}catch{/* Optional cache. */}
    for(const segment of videoTrackSegments(result))tracks.push(L.polyline(segment,{color:'#43ddec',weight:3,opacity:.85,interactive:false}).addTo(layers))
    fitTrack();sync()
  }catch(reason){if(!disposed&&version===trackVersion)srtError.value=reason instanceof Error?reason.message:'SRT 读取失败'}
  finally{if(!disposed&&version===trackVersion)trackBusy.value=false}
}
function chooseSrt(event:Event){const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(file)void loadTrack(file)}
async function generateTrack(){
  if(generating.value)return
  generating.value=true
  try{const ready=await generateFlightReviewSrt(props.entry.media.id);if(disposed)return;if(ready)await loadTrack();else srtError.value='字幕正在准备，请稍后点击重新读取 SRT。'}
  catch(reason){if(!disposed)srtError.value=reason instanceof Error?reason.message:'字幕生成失败'}
  finally{if(!disposed)generating.value=false}
}
watch([calibration,opacity,routeAligned],()=>updateGeometry())
watch(manualOffset,()=>{resetMotion();updateGeometry()})
onMounted(async()=>{
  if(!props.map.getPane('collection-video')){const pane=props.map.createPane('collection-video');pane.style.zIndex='350';pane.style.pointerEvents='none'}
  props.map.on('move zoom viewreset',updateGeometry)
  await nextTick();await Promise.allSettled([loadVideo(),loadTrack()])
})
onBeforeUnmount(()=>{disposed=true;clearPlaybackPrompt();controller.abort();droneModel?.dispose();video.value?.pause();props.map.off('move zoom viewreset',updateGeometry);surfaceLayer?.remove();layers.remove();if(video.value){video.value.removeAttribute('src');video.value.load()}})
</script>
<template>
 <section class="video-projection-panel" aria-label="视频航迹投影">
  <header><b>视频航迹投影</b><button @click="emit('close')" aria-label="关闭视频航迹投影">×</button></header>
  <small class="video-name">{{ entry.media.name }}</small>
  <div class="projection-scroll">
  <button class="start-projection" :disabled="!points.length||!aspect||!!dataMissing.length" @click="startProjection">{{ flatGround?'定位并继续叠加':'开始叠加到地图' }}</button>
  <p class="projection-state" role="status">{{ trackBusy?'正在读取飞行遥测…':status }}</p>
  <video v-if="url" ref="video" :src="url" controls playsinline preload="metadata" crossorigin="anonymous" @loadedmetadata="sync" @playing="clearPlaybackPrompt" @error="videoError"/>
  <p v-if="busy" role="status">正在准备视频…</p><p v-if="playbackPrompt" class="playback-prompt" role="status">{{ playbackPrompt }}</p><p v-if="error" class="error" role="alert">{{ error }}</p>
  <div class="track-tools"><button :disabled="!points.length" @click="fitTrack">定位航迹</button><label><input v-model="follow" type="checkbox"/>跟随飞行位置</label></div>
  <details class="alignment-controls"><summary>调整画面贴合</summary>
   <p>{{ automaticOffset===undefined?'正在根据实际转弯校准遥测时间；画面方向实时跟随。':`已测得遥测延迟 ${automaticOffset.toFixed(2)} 秒，位置与方向统一校时。` }}</p>
   <label>遥测时间校正（秒，正值提前航迹）<input v-model="manualOffset" type="number" min="-3" max="3" step=".05" :placeholder="`自动：${(automaticOffset??0).toFixed(2)}`"/></label>
   <p>以同一桥头、道路交叉口作参照。只校准画面，不修改原始 GPS；校准值仅作用于当前打开的视频。</p>
   <label>画面比例（%）<input v-model.number="scalePercent" type="number" min="25" max="300" step="1"/></label>
   <label>方向校正（°，相机透视模式）<input v-model.number="yawOffset" :disabled="routeAligned" type="number" min="-180" max="180" step=".1"/></label>
   <label>东西偏移（米，向东为正）<input v-model.number="eastOffset" type="number" step=".5"/></label>
   <label>南北偏移（米，向北为正）<input v-model.number="northOffset" type="number" step=".5"/></label>
   <button @click="resetAlignment">恢复原始贴合参数</button>
  </details>
  <button v-if="srtError" :disabled="generating||trackBusy" @click="generateTrack">{{ generating?'正在生成配套字幕…':'生成并读取 SRT' }}</button>
  <p v-if="estimatedFov&&effectiveFov" class="calibration-note">SRT 等效焦距 {{ position?.equivalentFocalMm }} mm → 水平视场角约 {{ effectiveFov.toFixed(1) }}°；按 35mm 画幅宽度估算，可在参数中校正视频裁切。</p>
  <div class="track-tools"><button :disabled="trackBusy" @click="loadTrack()">重新读取 SRT</button><label class="srt-file">选择配套 SRT<input type="file" accept=".srt" :disabled="trackBusy" @change="chooseSrt"/></label></div>
  <small class="video-name">{{ trackSource }}{{ trackSource.startsWith('本地：')?' · 仅在浏览器读取':'' }}</small>
  <details><summary>投影参数</summary>
   <label class="flat-confirm"><input v-model="routeAligned" type="checkbox"/>航线对齐矩形</label>
   <p>{{ routeAligned?'矩形随航线方向更新；斜拍画面按矩形近似展示。取消勾选可查看相机透视范围。':'相机透视模式：按云台俯仰、横滚和偏航计算范围，斜拍时可能呈梯形。' }}</p>
   <p>仅依据当前视频的配套 SRT；缺参时保留航迹，不猜测画面范围。</p>
   <label>水平视场角（度）<input v-model="fov" type="number" min="1" max="170" step=".1" placeholder="优先读取 SRT；缺失时填写"/></label>
   <label class="flat-confirm"><input v-model="flatGround" type="checkbox"/>确认使用起飞点地面的平地近似</label>
   <label>起飞点距该地面高度（米）<input v-model="takeoffHeight" type="number" step=".1"/></label>
   <label>画面透明度<input v-model.number="opacity" type="range" min=".1" max="1" step=".05"/></label>
   <p>地形高差、镜头畸变和定位误差会影响贴合精度。画面和边框随视频解码帧同步更新，不额外限制投影帧率。</p>
   <p class="model-credit">无人机模型：<a href="https://sketchfab.com/3d-models/dji-fpv-by-sdc-high-performance-drone-d471ea8c6235457b8e131842e2cf3783" target="_blank" rel="noopener noreferrer">SDC PERFORMANCE · DJI FPV</a>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>），已减面处理。</p>
  </details>
  </div>
  <VideoPlaybackLocation :point="position" />
 </section>
</template>
<style scoped>
.video-projection-panel{position:absolute;z-index:470;left:12px;bottom:80px;width:min(390px,calc(100% - 380px));max-height:calc(100% - 160px);overflow:auto;scrollbar-width:none;padding:12px;box-sizing:border-box;border:1px solid #78b7cf66;border-radius:12px;background:var(--ui-modal-background);color:var(--ui-text);box-shadow:0 10px 30px #00182466;font-size:12px}.video-projection-panel header,.track-tools{display:flex;align-items:center;justify-content:space-between;gap:8px}.video-projection-panel header b{font-size:14px}.video-projection-panel button{padding:6px 9px;border:1px solid var(--ui-border);border-radius:6px;background:var(--ui-input);color:var(--ui-text);cursor:pointer}.video-projection-panel button:disabled{opacity:.5}.video-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:8px 0;color:var(--ui-muted)}video{display:block;width:100%;max-height:210px;background:#000}.track-tools{margin-top:8px}.track-tools label,.flat-confirm{display:flex!important;align-items:center;gap:5px}.projection-state,.playback-prompt{color:#ffdf83;line-height:1.6}.error{color:#ffa88e}.video-projection-panel details{border-top:1px solid var(--ui-border);padding-top:8px}.video-projection-panel summary{cursor:pointer;color:#72e2eb}.video-projection-panel details label{display:grid;gap:5px;margin:10px 0}.video-projection-panel input[type=number]{width:100%;box-sizing:border-box;padding:6px;border:1px solid var(--ui-border);border-radius:5px;background:var(--ui-input);color:var(--ui-text)}.video-projection-panel p{line-height:1.6}.video-projection-panel details p{color:var(--ui-muted)}@media(max-width:900px){.video-projection-panel{width:calc(100% - 320px)}}@media(max-width:700px){.video-projection-panel{left:8px;right:8px;top:60px;bottom:auto;width:auto;max-height:calc(56% - 60px)}}
</style>
<style>
.projection-drone-marker{border:0;background:transparent;pointer-events:none}.projection-drone-model{position:relative;display:grid;place-items:center;width:52px;height:52px;filter:drop-shadow(0 2px 2px #00121cb3) drop-shadow(0 0 1px #eaffff)}.projection-drone-model>img{position:absolute;width:24px;height:24px;filter:brightness(0) invert(1)}.projection-drone-canvas{position:relative;display:block;width:52px;height:52px}.projection-drone-model[data-model-state=ready]>img{display:none}.model-credit a{color:#7bdeec}
</style>
<style scoped>
.srt-file{position:relative;overflow:hidden;padding:6px 9px;border:1px solid var(--ui-border);border-radius:6px;background:var(--ui-input);color:var(--ui-text);cursor:pointer}.srt-file input{position:absolute;inset:0;width:100%;opacity:0;cursor:pointer}
.start-projection{display:block;width:100%;margin-top:10px;background:#147c9d!important;border-color:#62dce5!important;font-weight:700}.calibration-note{color:var(--ui-muted);font-size:11px}
.video-projection-panel{bottom:12px;display:flex;flex-direction:column;height:min(610px,calc(100% - 72px));max-height:calc(100% - 72px);overflow:hidden}.video-projection-panel>header,.video-projection-panel>.video-name,.video-projection-panel>.playback-location{flex:none}.projection-scroll{flex:1;min-height:0;overflow:auto;scrollbar-width:none}.video-projection-panel video{max-height:170px}.projection-state{margin:8px 0;font-size:12px}
@media(max-width:700px){.video-projection-panel{bottom:auto;max-height:calc(56% - 60px)}}
</style>
