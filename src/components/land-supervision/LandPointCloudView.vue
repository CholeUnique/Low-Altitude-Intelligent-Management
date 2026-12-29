<script setup lang="ts">
import { computed,onMounted,onBeforeUnmount,ref,watch } from 'vue'
import { Scene,PerspectiveCamera,WebGLRenderer,Color,BufferGeometry,BufferAttribute,Points,PointsMaterial,Group,Line,LineBasicMaterial,Mesh,MeshBasicMaterial,DoubleSide,SRGBColorSpace,Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cloudRings,cloudCoverage,validateCloudManifest,decodeCloudChunk,type CloudManifest,type CloudChunk } from '@/utils/pointcloud-coordinates'
import type { LandGeometry } from '@/types/land-supervision'
const props=withDefaults(defineProps<{geometry?:LandGeometry;manifestUrl?:string}>(),{manifestUrl:'/pointcloud/qinhu/manifest.json'})
const host=ref<HTMLElement>(),manifest=ref<CloudManifest>(),error=ref(''),loading=ref(true),loaded=ref(0),pointSize=ref(.8),detailLoading=ref(false)
const rings=computed(()=>manifest.value?cloudRings(props.geometry,manifest.value):[])
const covered=computed(()=>manifest.value&&cloudCoverage(rings.value,manifest.value))
let renderer:WebGLRenderer|undefined,controls:OrbitControls|undefined,resize:ResizeObserver|undefined,disposed=false,lodVersion=0
const controller=new AbortController(),scene=new Scene(),camera=new PerspectiveCamera(50,1,.1,50000),boundary=new Group()
const material=new PointsMaterial({size:.8,vertexColors:true,sizeAttenuation:true}),loadedTiles=new Map<string,Points>()
let overview:Points|undefined
function render(){if(!disposed&&renderer)renderer.render(scene,camera)}
function clearBoundary(){for(const child of [...boundary.children]){const item=child as Mesh;item.geometry.dispose();(item.material as MeshBasicMaterial).dispose();boundary.remove(item)}}
// Fence elevations are visual aids from nearby samples, never surveyed plot heights.
function boundaryHeights(){
  const m=manifest.value!,points=rings.value.flat(),xs=points.map(p=>p[0]),zs=points.map(p=>p[2]),heights:number[]=[]
  const minX=Math.min(...xs)-20,maxX=Math.max(...xs)+20,minZ=Math.min(...zs)-20,maxZ=Math.max(...zs)+20
  for(const cloud of [overview,...loadedTiles.values()]){
    const positions=cloud?.geometry.getAttribute('position');if(!positions)continue
    for(let i=0;i<positions.count;i++)if(positions.getX(i)>=minX&&positions.getX(i)<=maxX&&positions.getZ(i)>=minZ&&positions.getZ(i)<=maxZ)heights.push(positions.getY(i))
  }
  heights.sort((a,b)=>a-b)
  const bottom=(heights[Math.floor(heights.length*.1)]??m.bounds[4]!-m.origin[2])-2
  return {bottom,top:Math.max(bottom+8,(heights[Math.floor(heights.length*.9)]??bottom+5)+3)}
}
function showBoundary(){
  clearBoundary();if(!manifest.value)return
  const {bottom,top}=boundaryHeights()
  for(const sourceRing of rings.value){
    const ring=sourceRing.map(p=>[p[0],top,p[2]] as [number,number,number])
    const geometry=new BufferGeometry().setFromPoints(ring.map(p=>new Vector3(...p)))
    boundary.add(new Line(geometry,new LineBasicMaterial({color:0xffdf43,depthTest:false})))
    const vertices:number[]=[]
    for(let i=0;i<ring.length-1;i++){const a=ring[i]!,b=ring[i+1]!;vertices.push(a[0],bottom,a[2],b[0],bottom,b[2],b[0],b[1],b[2],a[0],bottom,a[2],b[0],b[1],b[2],a[0],a[1],a[2])}
    const curtain=new BufferGeometry();curtain.setAttribute('position',new BufferAttribute(new Float32Array(vertices),3))
    boundary.add(new Mesh(curtain,new MeshBasicMaterial({color:0xffdf43,side:DoubleSide,transparent:true,opacity:.09,depthWrite:false})))
  }
  boundary.renderOrder=10;render()
}
function fit(center:Vector3,radius:number){
  if(!controls)return
  controls.target.copy(center);camera.position.copy(center).add(new Vector3(radius*.7,radius*.9,radius*.85));camera.near=Math.max(.1,radius/10000);camera.updateProjectionMatrix();controls.update();render();void loadDetails()
}
function fitModel(){const m=manifest.value;if(!m)return;fit(new Vector3((m.bounds[0]!+m.bounds[2]!)/2-m.origin[0],10-m.origin[2],m.origin[1]-(m.bounds[1]!+m.bounds[3]!)/2),Math.max(m.bounds[2]!-m.bounds[0]!,m.bounds[3]!-m.bounds[1]!)*.65)}
function fitPlot(){if(!rings.value.length)return;const points=rings.value.flat(),xs=points.map(p=>p[0]),zs=points.map(p=>p[2]),{bottom,top}=boundaryHeights();fit(new Vector3((Math.min(...xs)+Math.max(...xs))/2,(bottom+top)/2,(Math.min(...zs)+Math.max(...zs))/2),Math.max(35,Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs),top-bottom)*1.1))}
function topView(){if(!controls)return;const distance=camera.position.distanceTo(controls.target);camera.position.copy(controls.target).add(new Vector3(0,distance,.01));controls.update();render()}
async function readChunk(chunk:CloudChunk){
  const response=await fetch(new URL(chunk.url,new URL(props.manifestUrl,location.href)),{signal:controller.signal})
  if(!response.ok)throw Error(`点云分块读取失败（${response.status}）`)
  const data=decodeCloudChunk(await response.arrayBuffer(),chunk.count),geometry=new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(data.positions,3));geometry.setAttribute('color',new BufferAttribute(data.colors,3));geometry.computeBoundingSphere()
  return new Points(geometry,material)
}
async function loadDetails(){
  const m=manifest.value;if(!m||!controls||disposed)return
  const version=++lodVersion,distance=camera.position.distanceTo(controls.target),east=controls.target.x+m.origin[0],north=m.origin[1]-controls.target.z
  const ordered=distance>1600?[]:m.tiles.map(tile=>{const b=tile.bounds!;return {tile,distance:Math.hypot(Math.max(b[0]!-east,0,east-b[2]!),Math.max(b[1]!-north,0,north-b[3]!))}}).filter(t=>t.distance<Math.max(220,distance)).sort((a,b)=>a.distance-b.distance).slice(0,8).map(t=>t.tile)
  const wanted=new Set(ordered.map(t=>t.url))
  for(const [id,points] of loadedTiles)if(!wanted.has(id)){scene.remove(points);points.geometry.dispose();loadedTiles.delete(id)}
  detailLoading.value=ordered.some(c=>!loadedTiles.has(c.url))
  try{for(const tile of ordered){
    if(disposed||version!==lodVersion)return
    if(loadedTiles.has(tile.url))continue
    const points=await readChunk(tile)
    if(disposed||version!==lodVersion){points.geometry.dispose();return}
    loadedTiles.set(tile.url,points);scene.add(points);render()
  }}catch(reason){if(!disposed)error.value=reason instanceof Error?reason.message:'点云细节读取失败'}
  finally{if(version===lodVersion){detailLoading.value=false;loaded.value=(m.overview.count||0)+[...loadedTiles.keys()].reduce((n,id)=>n+(m.tiles.find(t=>t.url===id)?.count||0),0);if(!disposed)showBoundary()}}
}
function resizeView(){if(!host.value||!renderer)return;const {width,height}=host.value.getBoundingClientRect();if(!width||!height)return;camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height);render()}
watch(()=>props.geometry,()=>{try{showBoundary();if(covered.value)fitPlot()}catch(reason){error.value=reason instanceof Error?reason.message:'图斑坐标转换失败'}},{deep:true})
watch(pointSize,value=>{material.size=value;render()})
onMounted(async()=>{
  try{
    renderer=new WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=SRGBColorSpace;scene.background=new Color('#092331');scene.add(boundary);host.value!.appendChild(renderer.domElement)
    controls=new OrbitControls(camera,renderer.domElement);controls.maxPolarAngle=Math.PI*.49;controls.minDistance=3;controls.maxDistance=20000;controls.addEventListener('change',render);controls.addEventListener('end',loadDetails)
    resize=new ResizeObserver(resizeView);resize.observe(host.value!);resizeView()
    const response=await fetch(props.manifestUrl,{signal:controller.signal})
    if(!response.ok)throw Error('三维数据未准备好，请先运行本地点云预处理，再重试。')
    const m=validateCloudManifest(await response.json());if(disposed)return;manifest.value=m
    overview=await readChunk(m.overview);if(disposed){overview.geometry.dispose();return};scene.add(overview);loaded.value=m.overview.count
    showBoundary();if(covered.value)fitPlot();else fitModel()
  }catch(reason){if(!disposed)error.value=reason instanceof Error?reason.message:'无法启动三维视图，请检查 WebGL 支持'}
  finally{if(!disposed)loading.value=false}
})
onBeforeUnmount(()=>{disposed=true;++lodVersion;controller.abort();resize?.disconnect();controls?.dispose();clearBoundary();overview?.geometry.dispose();for(const points of loadedTiles.values())points.geometry.dispose();loadedTiles.clear();material.dispose();renderer?.dispose();renderer?.forceContextLoss();renderer?.domElement.remove()})
</script>
<template>
 <section class="land-pointcloud" aria-label="三维点云模型">
  <div ref="host" class="pointcloud-canvas"/>
  <nav class="pointcloud-tools"><button @click="fitModel" :disabled="!manifest">定位模型</button><button @click="fitPlot" :disabled="!manifest||!rings.length">定位图斑</button><button @click="topView" :disabled="!manifest">俯视</button><label>点大小<input v-model.number="pointSize" type="range" min=".2" max="3" step=".1" aria-label="点云点大小"/></label></nav>
  <div class="pointcloud-state"><b>{{ manifest?.name||'三维点云' }}</b><span v-if="loading">正在加载点云预览…</span><span v-else-if="manifest">原始 {{ manifest.sourcePointCount.toLocaleString() }} 点 · 当前预览 {{ loaded.toLocaleString() }} 点{{ detailLoading?' · 细节加载中…':'' }}</span><span>拖动旋转 · 右键平移 · 滚轮缩放</span></div>
  <p v-if="error" class="pointcloud-error" role="alert">{{ error }}</p>
  <p v-else-if="manifest&&rings.length&&!covered" class="pointcloud-error">当前图斑位于此模型覆盖范围之外，未改变图斑位置。可选择覆盖区内的演示图斑。</p>
  <small class="pointcloud-caption">黄色围栏保持原图斑的平面边界。图斑无高程，围栏高度仅作标示；{{ manifest?.heightDatum||'使用原始点云高程' }}。</small>
 </section>
</template>
<style scoped>
.land-pointcloud{position:relative;flex:1;min-height:300px;overflow:hidden;border:1px solid var(--ui-border);border-radius:10px;background:#092331}.pointcloud-canvas{position:absolute;inset:0}.pointcloud-canvas :deep(canvas){display:block;width:100%;height:100%}.pointcloud-tools{position:absolute;left:10px;top:10px;right:10px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}.pointcloud-tools button,.pointcloud-tools label{background:#10394ef2;color:#e0f4ff;border:1px solid #6c9ab166;border-radius:6px;padding:6px 9px;font-size:12px}.pointcloud-tools label{display:flex;align-items:center;gap:6px}.pointcloud-tools input{width:80px;accent-color:#42dce2}.pointcloud-state{position:absolute;left:10px;bottom:42px;display:grid;gap:4px;padding:8px 10px;border-radius:8px;background:#082e42e8;color:#cae9f6;font-size:12px;pointer-events:none}.pointcloud-state b{color:#8eeaf4}.pointcloud-caption{position:absolute;left:10px;right:10px;bottom:8px;font-size:11px;color:#a8c3cd;background:#092331d9;padding:4px}.pointcloud-error{position:absolute;top:58px;left:10px;right:10px;background:#4a3027ef;color:#ffdeb2;padding:9px;border-radius:6px;font-size:12px}
</style>
