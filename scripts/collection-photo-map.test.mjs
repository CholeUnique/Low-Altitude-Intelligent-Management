import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import proj4 from 'proj4'
function load(file,deps={}){const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(id=>{assert(id in deps,`Unexpected ${id}`);return deps[id]},mod,mod.exports);return mod.exports}
const map=load('src/utils/collection-photo-map.ts',{proj4})
const photo=(id,time,x=119.92,y=32.45,extra={})=>({task:{id:'task'},media:{id,name:`${id}.jpg`,capturedAt:time,longitude:x,latitude:y,...extra}})
const old=photo('old','2026-12-01 12:00'),latest=photo('latest','2026-12-04 12:00'),far=photo('far','2026-12-03',120.1,32.5)
const sites=map.photoSites([old,far,latest,latest,photo('bad','',undefined,undefined,{longitude:null,latitude:null})])
assert.equal(sites.length,2);assert.deepEqual(sites[0].entries.map(e=>e.media.id),['latest','old'],'Keep history across tasks/time and pick most recent capture, deduplicating IDs')
assert.equal(map.photoPosition(photo('zero','',0,0)),undefined);assert.equal(map.photoPosition(photo('invalid','',190,32)),undefined)
assert.equal(map.photoGroundCorners(latest),undefined,'GPS and altitude cannot become an invented photo footprint')
const corners=[[119.9,32.5],[119.91,32.5],[119.91,32.49],[119.9,32.49]]
const direct=map.photoGroundCorners(photo('geo','',119.9,32.5,{geoReference:{crs:'EPSG:4326',corners}}));assert(direct.every((p,i)=>p.every((v,j)=>Math.abs(v-corners[i][j])<1e-8)))
assert(map.photoGroundCorners(photo('cgcs','',119.9,32.5,{geoReference:{crs:'EPSG:4490',corners}})))
assert.equal(map.photoGroundCorners(photo('unknown','',119.9,32.5,{geoReference:{crs:'UNKNOWN',corners}})),undefined)
const projected=corners.map(p=>proj4('EPSG:4326','EPSG:3857',p))
const restored=map.photoGroundCorners(photo('projected','',119.9,32.5,{geoReference:{crs:'EPSG:3857',corners:projected}}))
assert(Math.abs(restored[2][0]-119.91)<1e-8);assert(Math.abs(restored[2][1]-32.49)<1e-8)
for(const invalid of [[[0,0],[1,1],[0,1],[1,0]],[[0,0],[0,0],[1,1],[1,0]]])assert.equal(map.photoGroundCorners(photo('bad','',119,32,{geoReference:{crs:'EPSG:4326',corners:invalid}})),undefined)
assert.equal(map.clusterPhotoSites(sites,()=>[1,1]).length,1);assert.equal(map.clusterPhotoSites(sites,p=>[p[0]*1000,p[1]*1000],1).length,2,'Zoom changes screen clustering without losing histories')
for(const corners of [[[0,0],[100,0],[100,200],[0,200]],[[10,20],[150,40],[120,180],[0,160]]]){
 const value=map.photoQuadMatrix(corners);assert(value);const m=value.slice(9,-1).split(',').map(Number)
 for(const [i,[x,y]]of [[0,0],[1,0],[1,1],[0,1]].entries()){const w=m[3]*x+m[7]*y+m[15];assert(Math.abs((m[0]*x+m[4]*y+m[12])/w-corners[i][0])<1e-7);assert(Math.abs((m[1]*x+m[5]*y+m[13])/w-corners[i][1])<1e-7)}
}
for(const [width,height] of [[960,540],[3840,2160],[1000,563]]){
 const corners=[[10,20],[350,25],[330,220],[0,210]],m=map.photoQuadMatrix(corners,[width,height]).slice(9,-1).split(',').map(Number)
 for(const [i,[x,y]] of [[0,0],[width,0],[width,height],[0,height]].entries()){
  const w=m[3]*x+m[7]*y+m[15]
  assert(Math.abs((m[0]*x+m[4]*y+m[12])/w-corners[i][0])<1e-7)
  assert(Math.abs((m[1]*x+m[5]*y+m[13])/w-corners[i][1])<1e-7)
 }
}
assert.equal(map.photoQuadMatrix([[0,0],[1,0],[1,1],[0,1]],[0,540]),undefined)
const adapter=load('src/adapters/dasFly.ts',{'@/utils/uav-component-capabilities':{}})
const normalized=adapter.toMediaList({records:[{id:'null',latitude:null,longitude:null},{id:'located',latitude:'32.45',longitude:'119.92',geoReference:{crs:'EPSG:4326',corners},relativeAltitude:60}]}).list
assert.equal(normalized[0].longitude,undefined,'Null GPS must never be cast to the equator');assert.equal(normalized[1].relativeAltitude,60);assert.deepEqual(normalized[1].geoReference.corners,corners)
console.log('PASS: coordinates, latest/history grouping, zoom clustering, projection transforms, quadrilateral homography and invalid-footprint rejection')
