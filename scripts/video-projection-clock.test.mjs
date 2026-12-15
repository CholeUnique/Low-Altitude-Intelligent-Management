import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const module={exports:{}}
new Function('module','exports',ts.transpileModule(readFileSync('src/utils/video-projection-clock.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(module,module.exports)
const {bindProjectionFrameClock,projectionMediaOrigin}=module.exports
assert.equal(projectionMediaOrigin({seekable:{length:1,start:()=>.363358}}),.363358)
assert.equal(projectionMediaOrigin({seekable:{length:0}}),undefined)
let now=0,rafId=0
const rafs=new Map()
globalThis.requestAnimationFrame=fn=>{rafs.set(++rafId,fn);return rafId}
globalThis.cancelAnimationFrame=id=>rafs.delete(id)
Object.defineProperty(globalThis.performance,'now',{configurable:true,value:()=>now})
function makeVideo(decoded=true){
 const events=new Map(),callbacks=new Map();let id=0
 const video={currentTime:90,paused:false,ended:false,seeking:false,readyState:4,
  addEventListener(name,fn){events.set(name,fn)},removeEventListener(name){events.delete(name)},emit(name){events.get(name)?.()},
  present(wall,mediaTime){now=wall;const pending=[...callbacks.values()];callbacks.clear();for(const fn of pending)fn(wall,{mediaTime})},callbacks,events,
 }
 if(decoded){video.requestVideoFrameCallback=fn=>{callbacks.set(++id,fn);return id};video.cancelVideoFrameCallback=id=>callbacks.delete(id)}
 return video
}
{
 const video=makeVideo(),captures=[];let invalidated=0
 const cancel=bindProjectionFrameClock(video,time=>captures.push(time),()=>invalidated++)
 video.present(0,2)
 assert.deepEqual(captures,[2],'The frame PTS, not currentTime=90, drives both pixels and pose')
 video.currentTime=99;video.emit('timeupdate');assert.deepEqual(captures,[2],'Playback progress cannot move a border independently')
 for(let i=1;i<=30;i++)video.present(i*1000/30,2+i/30)
 assert.equal(captures.length,31,'Every newly decoded frame updates pixels and pose together')
 video.present(1010,3);assert.equal(captures.length,31,'Repeated callbacks for the same presented frame do not redraw')
 video.paused=true;video.emit('pause');assert.equal(captures.at(-1),3,'Pause freezes the last displayed frame timestamp')
 const before=captures.length
 video.seeking=true;video.emit('seeking');assert.equal(invalidated,1)
 video.present(1100,3);assert.equal(captures.length,before,'Old decoded pixels cannot acquire a new seek pose')
 video.currentTime=40;video.seeking=false;video.readyState=1;video.emit('seeked');assert.equal(captures.length,before,'Never capture a target without decoded current data')
 video.readyState=4;video.emit('seeked');assert.equal(captures.at(-1),40,'A completed paused seek must render even when no further rVFC is delivered')
 video.present(1200,40);assert.equal(captures.at(-1),40)
 cancel();assert.equal(video.callbacks.size,0);assert.equal(video.events.size,0)
}
{
 now=0;const video=makeVideo(false),captures=[]
 const cancel=bindProjectionFrameClock(video,time=>captures.push(time),()=>{})
 for(let i=0;i<60;i++){now=i*1000/60;video.currentTime=i/60;const pending=[...rafs.values()];rafs.clear();for(const fn of pending)fn(now)}
 assert.equal(captures.length,61,'Fallback follows each new media time without a separate throttling delay')
 const unchanged=captures.length;const repeat=[...rafs.values()];rafs.clear();for(const fn of repeat)fn(now)
 assert.equal(captures.length,unchanged,'An unchanged fallback media timestamp does not redraw')
 video.paused=true;video.emit('pause');assert.equal(rafs.size,0)
 video.seeking=true;video.emit('seeking');const count=captures.length;video.emit('loadeddata');assert.equal(captures.length,count)
 video.seeking=false;video.currentTime=10;video.emit('seeked');assert.equal(captures.at(-1),10)
 cancel();assert.equal(rafs.size,0);assert.equal(video.events.size,0)
}
console.log('PASS: every presented frame, no duplicate redraw or independent progress clock, seek invalidation, pause, fallback and cleanup')
