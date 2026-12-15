import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
function load(file,deps={},source=readFileSync(file,'utf8')){const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(id=>{assert(id in deps,`Unexpected ${id}`);return deps[id]},mod,mod.exports);return mod.exports}
const telemetry=load('src/utils/video-telemetry.ts')
const inspector=load('src/utils/srt-inspector.ts',{'./video-telemetry':telemetry})
const projection=load('src/utils/video-ground-projection.ts',{'./srt-inspector':inspector,'./video-telemetry':telemetry})
const srt=(yaw=0)=>`1\n00:00:00,000 --> 00:00:01,000\n[latitude: 32] [longitude: 120] [rel_alt: 100] [gb_yaw: ${yaw}] [gb_pitch: -90] [gb_roll: 0] [hfov: 90]\n\n2\n00:00:01,000 --> 00:00:02,000\n[latitude: 32.00001] [longitude: 120] [rel_alt: 102] [gb_yaw: 1] [gb_pitch: -90] [gb_roll: 0] [hfov: 90]`
const points=projection.parseProjectionSrt(srt(359)),calibration={flatGround:true,takeoffHeight:0}
assert.equal(projection.projectionFlightHeading(points,.5),0,'A northbound aircraft faces north, regardless of the camera looking sideways')
assert(Math.abs(projection.projectionFlightHeading(points.map((p,i)=>({...p,latitude:32,longitude:120+i*.00001})),.5)-90)<1e-4)
assert.equal(projection.projectionFlightHeading(points.map(p=>({...p,latitude:32,longitude:120})),.5),undefined,'Hovering must not invent a course from GPS noise')
assert.equal(projection.projectionFlightHeading(points.map(p=>({...p,aircraftYaw:45})),.5),45,'Actual aircraft heading takes priority over GPS course')
assert.equal(projection.projectionCourseHeading(points.map(p=>({...p,aircraftYaw:45,yaw:123})),.5),0,'Route-aligned display follows the ground track, regardless of nose/camera direction')
assert.equal(projection.projectionFlightHeading([points[0],{...points[1],start:1.2,end:2.2}],.9),undefined,'Do not infer a course across subtitle gaps')
const steadyFlight=Array.from({length:15},(_,i)=>({...points[0],start:i,end:i+1,latitude:32+i*.00005,longitude:120,yaw:i<8?180:180+(i-8)*20}))
assert(Math.abs(Math.abs(projection.projectionModelHeadingOffset(steadyFlight))-180)<1e-6,'Backward-looking footage keeps a fixed 180-degree nose/view offset calibrated on steady flight')
assert.equal(points[0].yaw,359);assert.equal(points[0].horizontalFov,90)
assert(Math.abs(projection.projectionAtTime(points,.5).yaw-360)<1e-8,'Yaw crosses north through 360, not through 180')
assert.equal(projection.projectionAtTime(points,3),undefined,'No stale position outside telemetry coverage')
const nadir={...points[0],yaw:0},corners=projection.videoGroundCorners(nadir,2,calibration)
assert(corners);const m=6378137*Math.PI/180
assert(Math.abs((corners[0][0]-120)*m*Math.cos(32*Math.PI/180)+100)<1e-6,'90-degree horizontal FOV at 100 m places left edge 100 m west')
assert(Math.abs((corners[0][1]-32)*m-50)<1e-6,'Aspect ratio sets the vertical footprint')
const smaller=projection.videoGroundCorners(nadir,2,{...calibration,scale:.8})
assert(Math.abs((smaller[0][0]-120)/(corners[0][0]-120)-.8)<1e-8,'Scale calibration shrinks about the GPS position without changing the source point')
const translated=projection.videoGroundCorners(nadir,2,{...calibration,eastOffset:10,northOffset:-5})
assert(Math.abs((translated[0][0]-corners[0][0])*m*Math.cos(32*Math.PI/180)-10)<1e-6)
assert(Math.abs((translated[0][1]-corners[0][1])*m+5)<1e-6)
assert.equal(projection.videoGroundCorners(nadir,2,{...calibration,scale:NaN}),undefined)
const east=projection.videoGroundCorners({...nadir,yaw:90},2,calibration)
assert.deepEqual(projection.videoGroundCorners(nadir,2,{...calibration,yawOffset:90}),east)
assert(east[0][0]>120&&east[0][1]>32,'Yaw rotates the footprint, preserving image top-left order')
const rolled=projection.videoGroundCorners({...nadir,roll:90},2,calibration)
assert(rolled[0][0]>120&&rolled[0][1]>32,'NED positive roll rotates camera-right toward camera-down')
assert.equal(projection.videoGroundCorners({...nadir,pitch:0},2,calibration),undefined,'Horizon-facing rays cannot project onto ground')
assert.equal(projection.videoGroundCorners(nadir,2,{flatGround:false}),undefined,'Relative altitude alone must not silently become AGL')
assert.equal(projection.videoGroundCorners({...nadir,roll:undefined},2,calibration),undefined)
assert.equal(projection.videoGroundCorners({...nadir,relativeAltitude:-1},2,calibration),undefined)
// Rectangular route mode must remain orthogonal for oblique/rolled footage, with
// cross-track edges perpendicular to the flight line and the native aspect ratio.
for(const heading of [0,37,90,179,-179])for(const pitch of [-90,-80,-65])for(const roll of [-12,0,12]){
 const quad=projection.videoRouteCorners({...nadir,yaw:142,pitch,roll},16/9,{...calibration,yawOffset:17},heading)
 assert(quad)
 const local=quad.map(([lng,lat])=>[(lng-120)*m*Math.cos(32*Math.PI/180),(lat-32)*m])
 const edges=local.map((p,i)=>[local[(i+1)%4][0]-p[0],local[(i+1)%4][1]-p[1]])
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],length=a=>Math.hypot(...a)
 assert(Math.abs(dot(edges[0],edges[1]))/(length(edges[0])*length(edges[1]))<1e-8,'No trapezoid/skew in rectangular mode')
 assert(Math.hypot(edges[0][0]+edges[2][0],edges[0][1]+edges[2][1])<1e-6,'Opposite sides remain parallel and equal')
 assert(Math.abs(dot(edges[0],[Math.sin(heading*Math.PI/180),Math.cos(heading*Math.PI/180)]))/length(edges[0])<1e-8,'Cross-track edge stays perpendicular to the flight direction')
 assert(Math.abs(length(edges[0])/length(edges[1])-16/9)<1e-8,'Native video aspect is preserved')
}
assert.equal(projection.videoRouteCorners({...nadir,pitch:0},2,calibration,0),undefined,'Rectangular mode cannot turn a horizon shot into a fictitious ground image')
assert.equal(projection.videoRouteCorners(nadir,2,calibration,undefined),undefined)
assert.equal(projection.videoRouteCorners(nadir,2,{flatGround:false},0),undefined)
const rawOnly=projection.parseProjectionSrt(srt().replaceAll('[hfov: 90]','[focal_len: 240] [drone_yaw: 90]'))
assert.equal(rawOnly[0].horizontalFov,undefined,'Raw focal_len has no known sensor calibration')
assert(projection.projectionMissing(rawOnly[0],calibration).some(s=>s.includes('视场角')))
assert(projection.videoGroundCorners(rawOnly[0],2,{...calibration,horizontalFov:70}),'Explicit calibration permits projection')
const decimal=projection.parseProjectionSrt(srt().replaceAll('[hfov: 90]','FrameCnt: 0\n[focal_len: 24.00] [dzoom_ratio: 1.00]'))
assert.equal(decimal[0].equivalentFocalMm,24)
assert(Math.abs(projection.projectionHorizontalFov(decimal[0],calibration)-73.7397952917)<1e-6)
assert(projection.videoGroundCorners(decimal[0],16/9,calibration),'The supplied DJI decimal focal format can project without inventing a missing camera angle')
assert.equal(projection.parseProjectionSrt(srt().replaceAll('[hfov: 90]','FrameCnt: 0\n[focal_len: 240]'))[0].equivalentFocalMm,undefined,'Do not mistake integer-scaled legacy focal lengths for mm')
assert.equal(projection.videoTrackSegments([...points,{...points[1],start:10,end:11,longitude:121}]).length,1,'GPS gaps/jumps do not create invented connecting paths')

// Component-level integration: API IDs, one video clock, seek sync, decoded-frame updates,
// pause and full cleanup. No business data or actual transcode requests are created.
let draws=0,borders=0,removed=0,paused=0,aborted=false,callbackId=0
const frames=new Map(),events=new Map(),videoEvents=new Map(),drawnTimes=[]
const canvas={style:{},width:0,height:0,attributes:{},getContext:()=>({clearRect(){},drawImage(video){draws++;drawnTimes.push(video.frameTime)},strokeRect(){borders++}}),setAttribute(key,value){this.attributes[key]=value},remove(){}}
let canvasCount=0
globalThis.document={createElement:()=>canvasCount++===0?canvas:{getContext:()=>null}}
const pans=[];let center={lat:31,lng:119},markerOptions,droneRotation={style:{}},droneHeading,modelDisposed=false
const map={getCenter:()=>center,panTo(target,options){pans.push({target,options});center={lat:target[0],lng:target[1]}},getPane:()=>({appendChild(){}}),on(names,fn){events.set(names,fn)},off(names){events.delete(names)},getSize:()=>({x:1200,y:700}),fitBounds(){},setView(){},getBounds:()=>({pad:()=>({contains:()=>true})}),latLngToLayerPoint:([lat,lng])=>({x:lng*1000,y:-lat*1000})}
class Layer{addTo(group){this.group=group;group.addLayer?.(this);this.onAdd?.(map);return this}remove(){this.onRemove?.();removed++;return this}}
const group={addTo(){return this},addLayer(){},removeLayer(){},hasLayer:()=>true,remove(){removed++}}
const shape=()=>({addTo(){return this},setLatLng(){},setLatLngs(){}})
const L={Layer,layerGroup:()=>group,circleMarker(){throw Error('Use the drone icon instead of a yellow dot')},divIcon:options=>options,marker(position,options){markerOptions=options;return {...shape(),getElement:()=>({querySelector:()=>droneRotation})}},polygon(){throw Error('Do not create a separate outline layer')},polyline:shape,latLng:(lat,lng)=>[lat,lng],latLngBounds:x=>x}
let source=readFileSync('src/components/collection/CollectionVideoProjection.vue','utf8').replace('</script>','defineExpose({video,points,status,time,sync,startProjection,flatGround,fov,calibration,follow,visualYaw,currentCorners,routeAligned,routeHeading});\n</script>')
const component=load('',{
 vue:Vue,leaflet:L,'@/assets/icons/drone.svg':{__esModule:true,default:'/drone.svg'},'./VideoPlaybackLocation.vue':{},'@/api/flight-review':{getFlightReviewVideoSrtFile:async(id,signal)=>{assert.equal(id,'123');signal.addEventListener('abort',()=>aborted=true);return new Blob([srt()])}},
 '@/utils/drone-model-marker':{mountDroneModel:element=>({element,setHeading(value){droneHeading=value},dispose(){modelDisposed=true}})},
 '@/utils/video-telemetry':telemetry,'@/utils/video-transcode':{prepareTranscodedVideo:async(media)=>{assert.equal(media.id,'123');return '/video.mp4'}},
 '@/utils/collection-photo-map':{photoQuadMatrix:()=> 'matrix3d(test)'},'@/utils/video-ground-projection':projection,
 '@/utils/video-projection-clock':load('src/utils/video-projection-clock.ts'),
 '@/utils/video-visual-motion':load('src/utils/video-visual-motion.ts'),
},compileScript(parse(source).descriptor,{id:'projection-test'}).content).default
component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}})
const app=renderer.createApp(component,{map,entry:{task:{id:'task'},media:{id:'123',name:'video.mp4'}}}),vm=app.mount({})
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();await Vue.nextTick()}
await flush();assert.equal(vm.points.length,2)
const player={currentTime:0,frameTime:0,paused:true,ended:false,seeking:false,readyState:2,videoWidth:1920,videoHeight:960,async play(){this.paused=false;videoEvents.get('play')?.()},pause(){paused++;this.paused=true;videoEvents.get('pause')?.()},removeAttribute(){},load(){},addEventListener(name,fn){videoEvents.set(name,fn)},removeEventListener(name){videoEvents.delete(name)},requestVideoFrameCallback(fn){frames.set(++callbackId,fn);return callbackId},cancelVideoFrameCallback(id){frames.delete(id)}}
function present(now,mediaTime){player.frameTime=mediaTime;const callbacks=[...frames.values()];frames.clear();for(const callback of callbacks)callback(now,{mediaTime})}
vm.video=player;await flush();present(0,0);vm.sync();assert.match(vm.status,/数据已就绪/,'Awaiting the start action is not reported as missing camera/terrain data')
vm.flatGround=true;await flush();vm.sync();assert(draws>0)
assert.equal(vm.routeAligned,true,'Flight-aligned rectangle is the default')
assert.equal(droneHeading,0)
assert.equal(canvas.attributes['data-projection-mode'],'route-rectangle')
assert.deepEqual(vm.currentCorners,projection.videoRouteCorners(projection.projectionAtTime(vm.points,0),2,vm.calibration,0))
vm.routeAligned=false;await flush();vm.sync()
assert.equal(canvas.style.width,'960px');assert.equal(canvas.style.height,'480px','Use native canvas dimensions instead of a subpixel 1px texture')
player.currentTime=99;vm.sync();assert.equal(vm.time,0,'Map movement cannot advance pose to a different time than the captured bitmap')
present(1500,1.5);assert.equal(vm.time,1.5);assert.equal(canvas.attributes['data-frame-time'],'1.5')
assert(pans.length>=2,'Follow recenters each updated pose even when it remains inside the viewport')
assert.deepEqual(pans.at(-1).target,[projection.projectionAtTime(vm.points,1.5).latitude,projection.projectionAtTime(vm.points,1.5).longitude])
assert.equal(pans.at(-1).options.animate,true,'Normal flight uses short smooth pans')
assert.match(markerOptions.icon.html,/drone.svg/);assert.deepEqual(markerOptions.icon.iconAnchor,[26,26]);assert.equal(droneHeading,1,'The model turns with the very same presented-frame yaw as the footprint')
vm.follow=false;await flush();const panCount=pans.length;present(1700,1.7);assert.equal(pans.length,panCount,'Free viewing does not force the map back to the aircraft')
center={lat:31,lng:119};vm.follow=true;await flush();assert.equal(pans.length,panCount+1,'Re-enabling follow while paused recenters immediately')
assert.equal(drawnTimes.at(-1),1.7,'Bitmap, SRT pose and data-frame-time all use the actual presented frame')
vm.visualYaw=70;vm.sync();assert.equal(droneHeading,70,'A current-frame optical turn drives the model immediately even if SRT yaw is delayed')
assert.deepEqual(vm.currentCorners,projection.videoGroundCorners({...projection.projectionAtTime(vm.points,vm.time),yaw:70},2,vm.calibration),'The footprint uses the same optical turn as the model')
vm.visualYaw=undefined;vm.sync()
player.paused=false;player.currentTime=99;const before=draws
for(let i=0;i<30;i++)present(2000+i*1000/30,1+i/30)
assert.equal(draws-before,30,'Every new decoded video frame updates its imagery and geometry together')
const wrappedHeading=((projection.projectionAtTime(vm.points,vm.time).yaw%360)+360)%360
assert(Math.abs(((droneHeading-wrappedHeading+540)%360)-180)<1e-7,'GPS course cannot introduce a separate turn delay')
assert.equal(borders,draws,'Every border is drawn on the exact same bitmap as its video frame')
const frameTime=vm.time,previousDraws=draws;vm.sync();assert.equal(vm.time,frameTime);assert.equal(draws,previousDraws,'Reprojecting cannot replace pixels or change frame time')
player.seeking=true;videoEvents.get('seeking')();assert.equal(canvas.style.display,'none')
present(3100,1);assert.equal(draws,previousDraws,'Seeking must not stamp an old decoded frame with the target pose')
player.currentTime=1.8;player.frameTime=1.8;player.seeking=false;player.paused=true;videoEvents.get('seeked')();assert.equal(vm.time,1.8,'Paused seeking updates after target decode, without waiting for resumed playback');present(3200,1.8);assert.equal(vm.time,1.8)
vm.points=[{...points[0],pitch:0},{...points[1],pitch:-90}];player.currentTime=0;vm.flatGround=false;await vm.startProjection()
assert.equal(player.currentTime,1,'Start projection skips the horizon-facing opening to a downward-facing segment')
assert.equal(vm.flatGround,true);assert.equal(player.paused,false)
// A route turn updates the model and rectangle together, including after seeking.
vm.points=[{...points[0],yaw:130},{...points[0],start:1,end:2,latitude:32.00005,yaw:130},{...points[0],start:2,end:3,latitude:32.00005,longitude:120.00005,yaw:130}]
vm.routeAligned=true;vm.visualYaw=70;await flush();present(5000,1.5)
assert(Math.abs(droneHeading-90)<1e-4,'Ground-track heading wins over a sideways or delayed camera turn')
assert.equal(droneHeading,vm.routeHeading,'The model and frame use the same current-frame route heading')
assert.equal(Number(canvas.attributes['data-display-heading']),droneHeading)
assert.deepEqual(vm.currentCorners,projection.videoRouteCorners({...projection.projectionAtTime(vm.points,1.5),yaw:70},2,vm.calibration,vm.routeHeading))
vm.points=[{...points[0],start:0,end:.5},{...points[1],start:2,end:3}];await flush();present(5200,1)
assert.equal(canvas.style.display,'none','Missing GPS hides the overlay rather than bridging a flight gap')
app.unmount();assert(modelDisposed);assert(aborted);assert.equal(events.size,0);assert.equal(videoEvents.size,0);assert.equal(frames.size,0);assert(removed>=1);assert(paused>0)
console.log('PASS: SRT camera fields, angle wrap, ray-plane geometry, invalid footprint guards, track gaps, decoded-frame updates, seek/pause and cleanup')
