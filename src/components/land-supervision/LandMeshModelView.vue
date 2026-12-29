<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,ref,watch} from 'vue'
import {Scene,PerspectiveCamera,WebGLRenderer,Color,Group,Box3,Vector3,BufferGeometry,Line,LineSegments,LineBasicMaterial,SRGBColorSpace,type Mesh,type Material,type Texture} from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {validateModelManifest,modelRings,modelCovers,type TexturedModelManifest} from '@/utils/georeferenced-model'
import type {LandGeometry} from '@/types/land-supervision'
const props=withDefaults(defineProps<{geometry?:LandGeometry;manifestUrl?:string}>(),{manifestUrl:'/models/fuzimiao/manifest.json'})
const host=ref<HTMLElement>(),manifest=ref<TexturedModelManifest>(),error=ref(''),loading=ref(true),loaded=ref(0)
const rings=computed(()=>manifest.value?modelRings(props.geometry,manifest.value):[]),covered=computed(()=>manifest.value&&modelCovers(rings.value,manifest.value))
const scene=new Scene(),camera=new PerspectiveCamera(45,1,.1,20000),models=new Group(),boundary=new Group(),controller=new AbortController(),bounds=new Box3()
let renderer:WebGLRenderer|undefined,controls:OrbitControls|undefined,resize:ResizeObserver|undefined,disposed=false
function render(){if(!disposed)renderer?.render(scene,camera)}
function disposeGroup(group:Group){
 const geometries=new Set<BufferGeometry>(),materials=new Set<Material>(),textures=new Set<Texture>()
 group.traverse(item=>{const mesh=item as Mesh;if(mesh.geometry)geometries.add(mesh.geometry);if(mesh.material)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){materials.add(material);for(const v of Object.values(material))if(v&&typeof v==='object'&&(v as Texture).isTexture)textures.add(v as Texture)}})
 geometries.forEach(g=>g.dispose());textures.forEach(t=>{const image=t.source?.data as {close?:()=>void}|undefined;image?.close?.();t.dispose()});materials.forEach(m=>m.dispose());group.clear()
}
function showPlot(){
 disposeGroup(boundary);if(!manifest.value||!covered.value){render();return}
 const bottom=manifest.value.bounds[4]-manifest.value.origin[2]-1
 for(const ring of rings.value){
  boundary.add(new Line(new BufferGeometry().setFromPoints(ring.map(p=>new Vector3(...p))),new LineBasicMaterial({color:0xffdf43,depthTest:false})))
  const posts:Vector3[]=[];for(const p of ring.slice(0,-1))posts.push(new Vector3(...p),new Vector3(p[0],bottom,p[2]))
  boundary.add(new LineSegments(new BufferGeometry().setFromPoints(posts),new LineBasicMaterial({color:0xffdf43,transparent:true,opacity:.45,depthTest:false})))
 }
 boundary.traverse(item=>{item.renderOrder=10});render()
}
function fit(box:Box3){
 if(!controls||box.isEmpty())return
 const center=box.getCenter(new Vector3()),size=box.getSize(new Vector3()),distance=Math.max(size.x/Math.max(.2,camera.aspect),size.z,size.y,20)*1.65
 controls.target.copy(center);camera.position.copy(center).add(new Vector3(distance*.55,distance*.7,distance*.65));camera.near=Math.max(.05,distance/10000);camera.updateProjectionMatrix();controls.update();render()
}
function fitModel(){fit(bounds)}
function fitPlot(){if(!covered.value||!manifest.value)return;const b=new Box3().setFromPoints(rings.value.flat().map(p=>new Vector3(...p)));b.min.y=manifest.value.bounds[4]-manifest.value.origin[2];fit(b)}
function topView(){if(!controls)return;const distance=camera.position.distanceTo(controls.target);camera.position.copy(controls.target).add(new Vector3(0,distance,.01));controls.update();render()}
function resizeView(){if(!host.value||!renderer)return;const {width,height}=host.value.getBoundingClientRect();if(!width||!height)return;camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height);render()}
watch(()=>props.geometry,()=>{try{showPlot();if(covered.value)fitPlot()}catch(e){error.value=e instanceof Error?e.message:'图斑坐标转换失败'}},{deep:true})
onMounted(async()=>{
 try{
  renderer=new WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=SRGBColorSpace;scene.background=new Color('#092331');scene.add(models,boundary);host.value!.appendChild(renderer.domElement)
  controls=new OrbitControls(camera,renderer.domElement);controls.minDistance=3;controls.maxDistance=10000;controls.maxPolarAngle=Math.PI*.49;controls.addEventListener('change',render)
  resize=new ResizeObserver(resizeView);resize.observe(host.value!);resizeView()
  const response=await fetch(props.manifestUrl,{signal:controller.signal});if(!response.ok)throw Error('南京夫子庙模型未准备好，请先运行本地OSGB转换脚本')
  const m=validateModelManifest(await response.json());if(disposed)return;manifest.value=m
  const loader=new GLTFLoader()
  for(const part of m.models){
   const url=new URL(part.url,new URL(props.manifestUrl,location.href)),res=await fetch(url,{signal:controller.signal});if(!res.ok)throw Error(`模型块读取失败（${res.status}）`)
   const data=await res.arrayBuffer();if(data.byteLength!==part.bytes)throw Error('模型块长度与清单不一致，请重新转换')
   if(disposed)return
   const gltf=await loader.parseAsync(data,new URL('.',url).href)
   if(disposed){disposeGroup(gltf.scene);return}
   models.add(gltf.scene);loaded.value++;bounds.setFromObject(models);showPlot();if(covered.value)fitPlot();else fitModel()
  }
 }catch(e){if(!disposed)error.value=e instanceof Error?e.message:'三维模型加载失败，请检查WebGL支持'}
 finally{if(!disposed)loading.value=false}
})
onBeforeUnmount(()=>{disposed=true;controller.abort();resize?.disconnect();controls?.dispose();disposeGroup(boundary);disposeGroup(models);renderer?.dispose();renderer?.forceContextLoss();renderer?.domElement.remove()})
</script>
<template>
 <section class="land-mesh-model" aria-label="南京夫子庙三维模型">
  <div ref="host" class="mesh-canvas"/>
  <nav class="mesh-tools"><button @click="fitModel" :disabled="!loaded">定位模型</button><button @click="fitPlot" :disabled="!loaded||!covered">定位图斑</button><button @click="topView" :disabled="!loaded">俯视</button></nav>
  <div class="mesh-state"><b>{{ manifest?.name||'南京夫子庙景区' }}</b><span>{{ loading?'模型加载中…':`${loaded} 个纹理模型块 · ${manifest?.sourceCrs||''}` }}</span><span>拖动旋转 · 右键平移 · 滚轮缩放</span></div>
  <p v-if="error" class="mesh-notice" role="alert">{{ error }}</p>
  <p v-else-if="manifest&&rings.length&&!covered" class="mesh-notice">当前图斑不在南京夫子庙这两个测试块内；已保留图斑原位置。</p>
  <small class="mesh-caption">南京夫子庙 · OSGB 纹理模型测试。黄色线保持原图斑平面边界，高度仅作标示。</small>
 </section>
</template>
<style scoped>
.land-mesh-model{position:relative;flex:1;min-height:300px;overflow:hidden;border:1px solid var(--ui-border);border-radius:10px;background:#092331}.mesh-canvas{position:absolute;inset:0}.mesh-canvas :deep(canvas){display:block;width:100%;height:100%}.mesh-tools{position:absolute;left:10px;top:10px;display:flex;gap:6px}.mesh-tools button{background:#10394ef2;color:#e0f4ff;border:1px solid #6c9ab166;border-radius:6px;padding:6px 9px;font-size:12px}.mesh-state{position:absolute;left:10px;bottom:42px;display:grid;gap:4px;padding:8px 10px;border-radius:8px;background:#082e42e8;color:#cae9f6;font-size:12px;pointer-events:none}.mesh-state b{color:#8eeaf4}.mesh-caption{position:absolute;left:10px;right:10px;bottom:8px;font-size:11px;color:#a8c3cd;background:#092331dc;padding:4px}.mesh-notice{position:absolute;top:48px;left:10px;right:10px;background:#4a3027ef;color:#ffdeb2;padding:9px;border-radius:6px;font-size:12px}
</style>
