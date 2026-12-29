import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import proj4 from 'proj4'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),module={exports:{}}
new Function('require','module','exports',ts.transpileModule(fs.readFileSync('src/utils/georeferenced-model.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(id=>{assert.equal(id,'proj4');return proj4},module,module.exports)
const {validateModelManifest,readModelManifest,validateModelGlb,modelPoint,modelRings,modelCovers}=module.exports
const definition='+proj=tmerc +lat_0=0 +lon_0=120 +k=1 +x_0=500000 +y_0=0 +ellps=GRS80 +units=m +no_defs'
const sample={version:1,kind:'textured-mesh',name:'test',sourceCrs:'EPSG:4549',sourceDefinition:definition,origin:[500000,0,0],bounds:[499900,-100,500100,100,0,30],models:[{url:'a.glb',vertices:3,triangles:1,bytes:100}],heightDatum:'unknown'}
assert.equal(validateModelManifest(sample),sample);assert.deepEqual(modelPoint([120,0],sample),[0,31,0])
assert.deepEqual(await readModelManifest(new Response(JSON.stringify(sample))),sample)
await assert.rejects(()=>readModelManifest(new Response('<!doctype html><html>SPA fallback</html>',{headers:{'Content-Type':'text/html'}})),/资源未找到.*网页/)
await assert.rejects(()=>readModelManifest(new Response('not found',{status:404})),/资源未找到.*404/)
await assert.rejects(()=>readModelManifest(new Response('{broken json')),/清单格式无效/)
assert.throws(()=>validateModelGlb(new TextEncoder().encode('<!doctype html><html></html>').buffer,28),/资源未找到.*网页/)
assert.throws(()=>validateModelGlb(new ArrayBuffer(4),4),/文件格式无效/)
assert(modelPoint([120,.001],sample)[2]<-110,'North maps to negative Three Z')
assert(Math.abs(modelPoint([120.001,0],sample)[0]-111.31949)<.001,'Projected metres and false easting')
assert.throws(()=>modelPoint([384000,3543000],sample),/经纬度/)
assert.throws(()=>validateModelManifest({...sample,models:[{...sample.models[0],url:'../private.glb'}]}),/清单/)
assert.throws(()=>validateModelManifest({...sample,models:[...sample.models,...sample.models,...sample.models]}),/最多两个/)
assert.throws(()=>validateModelManifest({...sample,bounds:[500100,-100,499900,100,0,30]}),/范围/)
const shape={type:'MultiPolygon',coordinates:[[[[120,0],[120.0002,0],[120.0002,.0002],[120,0]],[[120.00003,.00003],[120.00005,.00003],[120.00005,.00005],[120.00003,.00003]]],[[[120.0005,0],[120.0006,0],[120.0006,.0001],[120.0005,0]]]]},before=JSON.stringify(shape),rings=modelRings(shape,sample)
assert.equal(rings.length,3);assert.equal(JSON.stringify(shape),before,'Stored geometry and polygon holes are immutable');assert(modelCovers(rings,sample))
assert.equal(modelCovers(modelRings({type:'Polygon',coordinates:[[[119,32],[119.01,32],[119.01,32.01],[119,32]]]},sample),sample),false)
const file='public/models/fuzimiao/manifest.json'
assert(fs.existsSync(file),'Bundled two-block demo manifest must be present after checkout/merge')
{
 const m=JSON.parse(fs.readFileSync(file,'utf8'));validateModelManifest(m)
 assert.equal(m.sourceCrs,'EPSG:4549');assert.deepEqual(m.origin,[384000,3543000,0]);assert.equal(m.models.length,2)
 assert(m.center[0]>118.7&&m.center[0]<118.9&&m.center[1]>32&&m.center[1]<32.1,'Nanjing data, not previous Qinhu data')
 const original=JSON.stringify(m.demo.geometry),points=modelRings(m.demo.geometry,m)[0]
 for(let i=0;i<4;i++)assert(Math.abs(Math.hypot(points[i+1][0]-points[i][0],points[i+1][2]-points[i][2])-24)<.001)
 assert.equal(JSON.stringify(m.demo.geometry),original);assert(modelCovers([points],m))
 const parser=process.argv[2]?require('./osgb-parser-adapter.cjs').loadParser('release/osgb-tools/node_modules/osg-serializer-js'):null
 let totalVertices=0,totalTriangles=0,totalTextures=0
 for(const model of m.models){
  const b=fs.readFileSync('public/models/fuzimiao/'+model.url);validateModelGlb(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),model.bytes);assert.equal(b.readUInt32LE(0),0x46546c67);assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);assert.equal(b.length,model.bytes)
  assert.throws(()=>validateModelGlb(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),model.bytes+4),/清单不一致/)
  const jsonLength=b.readUInt32LE(12),gltf=JSON.parse(b.subarray(20,20+jsonLength).toString()),bin=b.subarray(28+jsonLength)
  assert.equal(gltf.buffers[0].byteLength,bin.length);assert.equal(gltf.images.length,model.textures);assert(gltf.images.every(i=>!i.uri&&i.mimeType==='image/jpeg'));assert(gltf.buffers.every(buf=>!buf.uri))
  const viewBytes=id=>{const v=gltf.bufferViews[id];assert(v.byteOffset+v.byteLength<=bin.length);return bin.subarray(v.byteOffset,v.byteOffset+v.byteLength)}
  const source=[]
  if(parser){const d=parser.read(fs.readFileSync(path.join(process.argv[2],model.source)));function walk(n,state){const s=n.StateSet||state;if(n.VertexArray)source.push({positions:n.VertexArray,uv:n.TexCoordArray[0],image:s.TextureAttributeList.map(t=>t.value.StateAttribute.Image).find(i=>i?.Data).Data});for(const c of n.Children||[])walk(c,s)}walk(d);assert.equal(source.length,gltf.meshes.length)}
  let vertices=0,triangles=0
  gltf.meshes.forEach((mesh,meshIndex)=>{
   const first=mesh.primitives[0],position=gltf.accessors[first.attributes.POSITION],uv=gltf.accessors[first.attributes.TEXCOORD_0],p=viewBytes(position.bufferView),t=viewBytes(uv.bufferView);vertices+=position.count
   for(const primitive of mesh.primitives){assert.equal(primitive.mode,4);const accessor=gltf.accessors[primitive.indices],indices=viewBytes(accessor.bufferView);triangles+=accessor.count/3;for(let i=0;i<accessor.count;i++)assert(indices.readUInt32LE(i*4)<position.count)}
   if(source.length){const raw=source[meshIndex];assert.equal(position.count,raw.positions.length);for(let i=0;i<position.count;i++){assert.equal(p.readFloatLE(i*12),Math.fround(raw.positions[i][0]));assert.equal(p.readFloatLE(i*12+4),Math.fround(raw.positions[i][2]));assert.equal(p.readFloatLE(i*12+8),Math.fround(-raw.positions[i][1]));assert.equal(t.readFloatLE(i*8),Math.fround(raw.uv[i][0]));assert.equal(t.readFloatLE(i*8+4),Math.fround(1-raw.uv[i][1]))}assert(viewBytes(gltf.images[meshIndex].bufferView).equals(raw.image),'Embedded source JPEG stays byte-identical')}
  })
  assert.equal(vertices,model.vertices);assert.equal(triangles,model.triangles);totalVertices+=vertices;totalTriangles+=triangles;totalTextures+=gltf.images.length
 }
 console.log(`PASS: actual two GLBs, ${totalVertices} vertices, ${totalTriangles} triangles, ${totalTextures} embedded textures${parser?', all source coordinates/UVs/JPEGs compared':''}`)
}
console.log('PASS: source CRS, east/up/south axes, immutable MultiPolygon/holes, model coverage, 24m roundtrip and manifest validation')
