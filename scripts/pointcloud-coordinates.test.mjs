import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import ts from 'typescript'
import proj4 from 'proj4'
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(readFileSync('src/utils/pointcloud-coordinates.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(id=>{assert.equal(id,'proj4');return proj4},module,module.exports)
const {cloudPoint,cloudRings,cloudCoverage,decodeCloudChunk,validateCloudManifest}=module.exports
const m={version:1,name:'test',sourceWkt:'+proj=tmerc +lat_0=0 +lon_0=120 +k=1 +x_0=500000 +y_0=0 +ellps=WGS84 +units=m +no_defs',origin:[500000,0,0],bounds:[499900,-100,500100,100,0,50],overview:{url:'overview.bin',count:1},tiles:[]}
assert.equal(validateCloudManifest(m),m)
assert.deepEqual(cloudPoint(120,0,25,m),[0,25,0],'Central meridian/false easting and east/up/south axes')
const east=cloudPoint(120.001,0,10,m);assert(Math.abs(east[0]-111.3194908)<.001);assert(Math.abs(east[2])<.001)
const north=cloudPoint(120,.001,10,m);assert(north[2]<-110&&north[2]>-111)
assert.throws(()=>cloudPoint(500000,3600000,0,m),/经纬度/)
assert.throws(()=>validateCloudManifest({...m,overview:{url:'../private.bin',count:1}}),/分块/)
assert.throws(()=>validateCloudManifest({...m,tiles:[{url:'a.bin',count:2}]}),/范围/)
const geometry={type:'MultiPolygon',coordinates:[[[[120,0],[120.0001,0],[120.0001,.0001],[120,0]],[[120.00002,.00002],[120.00003,.00002],[120.00003,.00003],[120.00002,.00002]]],[[[120.0005,0],[120.0006,0],[120.0006,.0001],[120.0005,0]]]]}
const original=JSON.stringify(geometry),rings=cloudRings(geometry,m)
assert.equal(rings.length,3,'Detached polygons and holes are preserved')
assert.equal(JSON.stringify(geometry),original,'Switching coordinate space never changes stored GeoJSON')
assert(cloudCoverage(rings,m));assert.equal(cloudCoverage(cloudRings({type:'Polygon',coordinates:[[[119,32],[119.01,32],[119.01,32.01],[119,32]]]},m),m),false)
const data=new ArrayBuffer(15);new Float32Array(data,0,3).set([1,2,3]);new Uint8Array(data,12).set([255,128,0])
const chunk=decodeCloudChunk(data,1);assert.deepEqual([...chunk.positions],[1,2,3]);assert.equal(chunk.colors[0],1);assert(chunk.colors[1]>.21&&chunk.colors[1]<.22);assert.equal(chunk.colors[2],0)
assert.throws(()=>decodeCloudChunk(data,2),/不完整/)
if(existsSync('public/pointcloud/qinhu/manifest.json')){
 const real=JSON.parse(readFileSync('public/pointcloud/qinhu/manifest.json','utf8'));validateCloudManifest(real)
 const before=JSON.stringify(real.demo.geometry),points=cloudRings(real.demo.geometry,real)[0]
 assert.equal(JSON.stringify(real.demo.geometry),before)
 for(let i=0;i<4;i++)assert(Math.abs(Math.hypot(points[i+1][0]-points[i][0],points[i+1][2]-points[i][2])-60)<.001,'Demo patch metre-scale roundtrip stays within 1 mm numerical tolerance')
 assert(cloudCoverage([points],real))
 assert(real.sourcePointCount>300000000&&real.previewCount<11000000)
 const bytes=readFileSync('public/pointcloud/qinhu/'+real.overview.url);decodeCloudChunk(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),real.overview.count)
}
console.log('PASS: source CRS, local metre axes, coordinate roundtrip, immutable MultiPolygon/holes, coverage and point-chunk validation')
