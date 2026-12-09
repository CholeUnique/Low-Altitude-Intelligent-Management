import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Three from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const bytes=readFileSync('src/assets/models/drone-map.glb')
assert(bytes.length<1_100_000,'The map must not download the original 16 MB model')
const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
const actual=await new GLTFLoader().parseAsync(buffer,'')
const bounds=new Three.Box3().setFromObject(actual.scene)
assert(!bounds.isEmpty())
assert(bounds.getSize(new Three.Vector3()).length()>1)
let triangles=0
actual.scene.traverse(object=>{
  if(!(object instanceof Three.Mesh))return
  const geometry=object.geometry,vertices=geometry.getAttribute('position')
  assert(geometry.getAttribute('normal'))
  for(const value of vertices.array)assert(Number.isFinite(value))
  for(const value of geometry.index.array)assert(value<vertices.count,'No wrapped 16-bit indices')
  triangles+=geometry.index.count/3
})
assert(triangles<50_000)
assert.equal(actual.asset.extras.license.split(' ')[0],'CC-BY-4.0')

let fetches=0,renders=0,disposed=0,lostContexts=0,releasedGeometry=0,releasedMaterial=0,failContext=false
const pending=[],rendered=[],pivot=[.1,.2,.3]
class FakeRenderer {
  constructor(){if(failContext)throw Error('WebGL unavailable');this.domElement={className:'',setAttribute(){},remove(){}}}
  setPixelRatio(value){assert(value<=2)}
  setSize(width,height){assert.equal(width,52);assert.equal(height,52)}
  setClearColor(){}
  render(scene,camera){renders++;scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);const heading=scene.children.find(c=>c instanceof Three.Group),airframe=heading.children[0].children[0];rendered.push(heading.rotation.y);assert(new Three.Vector3(...pivot).applyMatrix4(airframe.matrixWorld).length()<1e-8,'The physical rotor centre stays at the GPS origin at every heading');assert.equal(camera.position.z,0,'A vertical map camera does not skew headings or displace the anchor')}
  dispose(){disposed++}
  forceContextLoss(){lostContexts++}
}
function scene(){
  const root=new Three.Group(),geometry=new Three.BoxGeometry(1,.2,1),material=new Three.MeshStandardMaterial()
  geometry.addEventListener('dispose',()=>releasedGeometry++)
  material.addEventListener('dispose',()=>releasedMaterial++)
  root.add(new Three.Mesh(geometry,material));return root
}
const deps={three:{...Three,WebGLRenderer:FakeRenderer},'three/addons/loaders/GLTFLoader.js':{GLTFLoader:class{parseAsync(){return new Promise(resolve=>pending.push(()=>resolve({scene:scene(),asset:{extras:{mapMarker:{pivot,levelPitchDegrees:-7.635}}}})))}}},'@/assets/models/drone-map.glb?url':{__esModule:true,default:'/drone-map.glb'}}
globalThis.window={devicePixelRatio:3}
globalThis.fetch=async url=>{assert.equal(url,'/drone-map.glb');fetches++;return{ok:true,arrayBuffer:async()=>buffer}}
const mod={exports:{}}
new Function('require','module','exports',ts.transpileModule(readFileSync('src/utils/drone-model-marker.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(id=>deps[id],mod,mod.exports)
const {mountDroneModel}=mod.exports
const element=()=>({dataset:{},appendChild(){}})
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()}
const host=element(),marker=mountDroneModel(host)
marker.setHeading(90);await flush();pending.shift()();await flush()
assert.equal(host.dataset.modelState,'ready');assert.equal(renders,1)
assert(Math.abs(rendered.at(-1)-Math.PI/2)<1e-8)
marker.setHeading(90);marker.setHeading(NaN);assert.equal(renders,1,'Map moves and invalid headings must not waste GPU frames')
marker.setHeading(180);assert.equal(renders,2)
marker.dispose();marker.dispose();assert.equal(disposed,1);assert.equal(lostContexts,1);assert.equal(releasedGeometry,1);assert.equal(releasedMaterial,1)
marker.setHeading(270);assert.equal(renders,2,'No rendering after close')
const late=mountDroneModel(element());await flush();late.dispose();pending.shift()();await flush()
assert.equal(fetches,1,'Switching videos reuses the same downloaded bytes')
assert.equal(releasedGeometry,2);assert.equal(releasedMaterial,2,'A late model load must release its own GPU resources')
failContext=true;const fallback=element();mountDroneModel(fallback);assert.equal(fallback.dataset.modelState,'unavailable')
console.log('PASS: real optimized GLB, valid mesh indices/materials, heading, render-on-change, cached bytes, fallback and GPU cleanup')
