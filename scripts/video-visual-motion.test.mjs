import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const mod={exports:{}}
new Function('module','exports',ts.transpileModule(readFileSync('src/utils/video-visual-motion.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports)
const {imageMotion,measuredTelemetryOffset}=mod.exports
const width=192,height=108
let seed=12345
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32}
const spots=Array.from({length:200},()=>[random()*width,random()*height,1+random()*3,random()*160-80])
// Textured, static ground seen by a camera rotating and translating.
function make(angle=0,dx=0,dy=0){
 const pixels=new Float32Array(width*height),c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const u=c*(x-width/2-dx)+s*(y-height/2-dy)+width/2,v=-s*(x-width/2-dx)+c*(y-height/2-dy)+height/2
  pixels[y*width+x]=128+spots.reduce((sum,[cx,cy,r,a])=>sum+a*Math.exp(-((u-cx)**2+(v-cy)**2)/(2*r*r)),0)
 }
 return {width,height,pixels}
}
for(const angle of [-7,-3,0,3,7]){
 const motion=imageMotion(make(),make(angle,1.6,-1.2))
 assert(motion,`Track ${angle} degree turn`);assert(Math.abs(motion.rotation-angle)<.3,`${angle}: measured ${motion.rotation}`)
}
const empty={width,height,pixels:new Float32Array(width*height)}
assert.equal(imageMotion(empty,empty),undefined,'Featureless sky/water must not invent a heading')
assert.equal(imageMotion(make(),{...empty,width:100}),undefined,'Resolution changes invalidate tracking')
// A delayed AND smoothed telemetry turn, like the measured DJI sample. A global
// frame clock fix cannot remove it; estimate only from excited, confident motion.
const turn=t=>100/(1+Math.exp(-(t-14.3)*5)),samples=Array.from({length:190},(_,i)=>({time:5+i*.1,heading:turn(5+i*.1)}))
const offset=measuredTelemetryOffset(samples,t=>turn(t-1.2))
assert(Math.abs(offset-1.2)<.1,`Positive correction advances delayed telemetry, got ${offset}`)
assert(Math.abs(measuredTelemetryOffset(samples.map(p=>({...p,heading:(p.heading+330)%360})),t=>(turn(t-1.2)+330)%360)-1.2)<.1,'Crossing north must not become a false 360-degree jump')
assert.equal(measuredTelemetryOffset(samples.map(p=>({...p,heading:0})),t=>turn(t)),undefined,'Straight flight alone cannot calibrate a time offset')
assert.equal(measuredTelemetryOffset(samples,t=>3*Math.sin(t*6)),undefined,'Unrelated/noisy subtitles must not shift GPS')
assert.equal(measuredTelemetryOffset(samples.slice(0,20),t=>turn(t)),undefined,'Short observations cannot calibrate')
const measured=JSON.parse(readFileSync('scripts/fixtures/video-turn-timing.json','utf8')).samples
const measuredHeading=t=>{
 const i=Math.floor((t-5)*10),p=measured[i],q=measured[i+1]
 if(!p||!q)return
 return p[2]+(q[2]-p[2])*(t-p[0])/(q[0]-p[0])
}
assert(Math.abs(measuredTelemetryOffset(measured.filter(([time])=>time<=22).map(([time,heading])=>({time,heading})),measuredHeading)-1.2)<.11,'Measured real video turn must advance delayed, smoothed SRT by about 1.2 s')
console.log('PASS: real image rotation/translation, confidence rejection and telemetry time calibration')
