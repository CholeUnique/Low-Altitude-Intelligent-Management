/** Small, bounded optical-flow tracker. Only downsampled grayscale pixels are
 * read; no original frames or media are retained. Angles are image-clockwise. */
export interface GrayFrame { width:number; height:number; pixels:Float32Array }
export interface ImageMotion { rotation:number; inliers:number; error:number }
const sample=(f:GrayFrame,x:number,y:number)=>{
  const ix=Math.floor(x),iy=Math.floor(y),dx=x-ix,dy=y-iy,p=iy*f.width+ix
  return f.pixels[p]!*(1-dx)*(1-dy)+f.pixels[p+1]!*dx*(1-dy)+f.pixels[p+f.width]!*(1-dx)*dy+f.pixels[p+f.width+1]!*dx*dy
}
function shrink(f:GrayFrame):GrayFrame{
  const width=Math.floor(f.width/2),height=Math.floor(f.height/2),pixels=new Float32Array(width*height)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const p=y*2*f.width+x*2;pixels[y*width+x]=(f.pixels[p]!+f.pixels[p+1]!+f.pixels[p+f.width]!+f.pixels[p+f.width+1]!)/4}
  return {width,height,pixels}
}
function corners(f:GrayFrame){
  const result:Array<[number,number,number]>=[]
  for(let cy=10;cy<f.height-10;cy+=9)for(let cx=10;cx<f.width-10;cx+=9){
    let best:[number,number,number]=[0,cx,cy]
    for(let y=cy-3;y<=cy+3;y+=3)for(let x=cx-3;x<=cx+3;x+=3){
      let a=0,b=0,c=0
      for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const p=(y+j)*f.width+x+i,gx=(f.pixels[p+1]!-f.pixels[p-1]!)/2,gy=(f.pixels[p+f.width]!-f.pixels[p-f.width]!)/2;a+=gx*gx;b+=gx*gy;c+=gy*gy}
      const score=(a+c-Math.hypot(a-c,2*b))/2
      if(score>best[0])best=[score,x,y]
    }
    if(best[0]>250)result.push(best)
  }
  return result.sort((a,b)=>b[0]-a[0]).slice(0,90)
}
function track(pyramidA:GrayFrame[],pyramidB:GrayFrame[],x:number,y:number){
  let dx=0,dy=0
  for(let level=pyramidA.length-1;level>=0;level--){
    const a=pyramidA[level]!,b=pyramidB[level]!,px=x/2**level,py=y/2**level
    if(level!==pyramidA.length-1){dx*=2;dy*=2}
    if(px<5||py<5||px>=a.width-6||py>=a.height-6)continue
    for(let iteration=0;iteration<12;iteration++){
      const qx=px+dx,qy=py+dy
      if(qx<5||qy<5||qx>=b.width-6||qy>=b.height-6)return
      let aa=0,ab=0,bb=0,ex=0,ey=0
      for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){
        const xx=qx+i,yy=qy+j,gx=(sample(b,xx+1,yy)-sample(b,xx-1,yy))/2,gy=(sample(b,xx,yy+1)-sample(b,xx,yy-1))/2,diff=sample(a,px+i,py+j)-sample(b,xx,yy)
        aa+=gx*gx;ab+=gx*gy;bb+=gy*gy;ex+=gx*diff;ey+=gy*diff
      }
      const det=aa*bb-ab*ab;if(det<1)return
      const ux=(bb*ex-ab*ey)/det,uy=(aa*ey-ab*ex)/det
      if(Math.hypot(ux,uy)>5)return
      dx+=ux;dy+=uy;if(ux*ux+uy*uy<.0004)break
    }
  }
  return [x+dx,y+dy] as [number,number]
}
export function imageMotion(a:GrayFrame,b:GrayFrame):ImageMotion|undefined{
  if(a.width!==b.width||a.height!==b.height)return
  const pa=[a,shrink(a)],pb=[b,shrink(b)]
  const pairs:Array<[number,number,number,number]>=[]
  for(const [,x,y] of corners(a)){
    const next=track(pa,pb,x,y);if(!next)continue
    const back=track(pb,pa,next[0],next[1]);if(!back||Math.hypot(back[0]-x,back[1]-y)>.8)continue
    pairs.push([x,y,...next])
  }
  if(pairs.length<12)return
  let best:number[]=[],bestError=Infinity
  // Deterministic RANSAC: reject moving vehicles, water and mismatched patches.
  for(let i=0;i<Math.min(100,pairs.length*2);i++){
    const p=pairs[i%pairs.length]!,q=pairs[(i*17+7)%pairs.length]!,x=q[0]-p[0],y=q[1]-p[1],u=q[2]-p[2],v=q[3]-p[3],norm=x*x+y*y
    if(norm<225)continue
    const c=(x*u+y*v)/norm,s=(x*v-y*u)/norm
    if(Math.abs(Math.hypot(c,s)-1)>.12)continue
    const tx=p[2]-c*p[0]+s*p[1],ty=p[3]-s*p[0]-c*p[1],inliers:number[]=[];let error=0
    pairs.forEach(([x,y,u,v],index)=>{const e=Math.hypot(c*x-s*y+tx-u,s*x+c*y+ty-v);if(e<1.2){inliers.push(index);error+=e}})
    if(inliers.length>best.length||(inliers.length===best.length&&error<bestError)){best=inliers;bestError=error}
  }
  if(best.length<12||best.length<pairs.length*.65)return
  let x=0,y=0,u=0,v=0
  for(const i of best){const p=pairs[i]!;x+=p[0];y+=p[1];u+=p[2];v+=p[3]}
  x/=best.length;y/=best.length;u/=best.length;v/=best.length
  let dot=0,cross=0,norm=0
  for(const i of best){const p=pairs[i]!,dx=p[0]-x,dy=p[1]-y,du=p[2]-u,dv=p[3]-v;dot+=dx*du+dy*dv;cross+=dx*dv-dy*du;norm+=dx*dx+dy*dy}
  if(norm/best.length<100)return
  const scale=Math.hypot(dot,cross)/norm,rotation=Math.atan2(cross,dot)*180/Math.PI
  if(scale<.94||scale>1.06||Math.abs(rotation)>15)return
  return {rotation,inliers:best.length,error:bestError/best.length}
}

export interface TurnSample { time:number; heading:number }
export function measuredTelemetryOffset(samples:TurnSample[],heading:(time:number)=>number|undefined):number|undefined{
  if(samples.length<35||samples[samples.length-1]!.time-samples[0]!.time<4)return
  const velocities:Array<[number,number,number]>=[]
  for(let i=4;i<samples.length;i++){
    const a=samples[i-4]!,b=samples[i]!,dt=b.time-a.time
    if(dt<.2||dt>.65)continue
    velocities.push([a.time,b.time,(((b.heading-a.heading)%360+540)%360)-180])
  }
  const energy=velocities.reduce((sum,v)=>sum+v[2]**2,0)
  if(energy<400)return
  const scores:Array<{offset:number;score:number}>=[]
  for(let offset=-3;offset<=3.001;offset+=.05){
    let dot=0,vv=0,ss=0,count=0
    for(const [a,b,v] of velocities){const h1=heading(a+offset),h2=heading(b+offset);if(h1===undefined||h2===undefined)continue;const s=((h2-h1+540)%360)-180;dot+=v*s;vv+=v*v;ss+=s*s;count++}
    if(count<velocities.length*.95||ss<100)continue
    scores.push({offset,score:dot/Math.sqrt(vv*ss)})
  }
  scores.sort((a,b)=>b.score-a.score)
  const best=scores[0];if(!best||best.score<.8||Math.abs(best.offset)>2.9)return
  // Reject ambiguous/noisy matches rather than moving GPS on a guess.
  const rival=scores.find(s=>Math.abs(s.offset-best.offset)>.6)
  if(rival&&best.score-rival.score<.04)return
  return Math.round(best.offset*20)/20
}
