import fs from 'node:fs'
import path from 'node:path'
import proj4 from 'proj4'

// LAS 1.2, uncompressed format 3. Read sequentially with bounded memory; originals stay untouched.
const [input,output='public/pointcloud/qinhu',limitText='500000']=process.argv.slice(2)
if(!input)throw Error('Usage: node scripts/prepare-local-pointcloud.mjs <LAS directory> [output] [points per file]')
const limit=Number(limitText)
if(!Number.isInteger(limit)||limit<1000||limit>1000000)throw Error('Point budget must be 1000–1000000')
fs.mkdirSync(output,{recursive:true})
const files=fs.readdirSync(input).filter(n=>/\.las$/i.test(n)).sort()
if(!files.length)throw Error('No LAS files')
const sources=files.map(name=>{
 const fd=fs.openSync(path.join(input,name),'r'),h=Buffer.alloc(227);fs.readSync(fd,h,0,h.length,0)
 if(h.toString('ascii',0,4)!=='LASF'||h[24]!==1||h[25]!==2||h[104]!==3||h.readUInt16LE(105)!==34)throw Error(`${name}: expected LAS 1.2 format 3 / 34 bytes`)
 let cursor=h.readUInt16LE(94),wkt=''
 for(let i=0;i<h.readUInt32LE(100);i++){const v=Buffer.alloc(54);fs.readSync(fd,v,0,54,cursor);cursor+=54;const n=v.readUInt16LE(20),data=Buffer.alloc(n);fs.readSync(fd,data,0,n,cursor);cursor+=n;if(v.readUInt16LE(18)===2112)wkt=data.toString('utf8').replace(/\0+$/,'')}
 fs.closeSync(fd)
 const count=h.readUInt32LE(107),start=h.readUInt32LE(96)
 if(fs.statSync(path.join(input,name)).size<start+count*34)throw Error(`${name}: truncated LAS`)
 return {name,count,start,wkt,scale:[131,139,147].map(o=>h.readDoubleLE(o)),offset:[155,163,171].map(o=>h.readDoubleLE(o)),bounds:[187,203,179,195,219,211].map(o=>h.readDoubleLE(o))}
})
if(sources.some(s=>!s.wkt||s.wkt!==sources[0].wkt))throw Error('Missing or differing coordinate systems; prepare separately')
const wkt=sources[0].wkt
// Use the actual source WKT; never assign a guessed EPSG code.
const project=proj4(wkt,'EPSG:4326')
const bounds=[Math.min(...sources.map(s=>s.bounds[0])),Math.min(...sources.map(s=>s.bounds[1])),Math.max(...sources.map(s=>s.bounds[2])),Math.max(...sources.map(s=>s.bounds[3])),Math.min(...sources.map(s=>s.bounds[4])),Math.max(...sources.map(s=>s.bounds[5]))]
const origin=[Math.floor((bounds[0]+bounds[2])/2),Math.floor((bounds[1]+bounds[3])/2),0]
const tiles=new Map(),coarse=[],tileSize=256
let previewCount=0,demoPoint,demoDistance=Infinity
for(const source of sources){
 const fd=fs.openSync(path.join(input,source.name),'r'),step=Math.ceil(source.count/limit),buffer=Buffer.alloc(34*500000)
 let sampled=0
 try{for(let first=0;first<source.count;first+=500000){
  const length=Math.min(500000,source.count-first),bytes=length*34
  const read=fs.readSync(fd,buffer,0,bytes,source.start+first*34);if(read!==bytes)throw Error('Incomplete point data')
  for(let j=(step-first%step)%step;j<length;j+=step){
   const o=j*34,p=source.scale.map((s,k)=>buffer.readInt32LE(o+4*k)*s+source.offset[k])
   if(!p.every(Number.isFinite)||p[0]<bounds[0]||p[0]>bounds[2]||p[1]<bounds[1]||p[1]>bounds[3]||p[2]<bounds[4]||p[2]>bounds[5])continue
   const rgb=[0,1,2].map(k=>buffer.readUInt16LE(o+28+k*2)),point=[p[0]-origin[0],p[2]-origin[2],origin[1]-p[1],...rgb]
   const key=`${Math.floor(p[0]/tileSize)}_${Math.floor(p[1]/tileSize)}`
   if(!tiles.has(key))tiles.set(key,[])
   tiles.get(key).push(point)
   if(sampled++%16===0)coarse.push(point)
   const distance=(p[0]-507200)**2+(p[1]-3610700)**2
   if(distance<demoDistance){demoDistance=distance;demoPoint=p}
  }
 }}finally{fs.closeSync(fd)}
 previewCount+=sampled;console.log(`${source.name}: ${source.count} source → ${sampled} preview points`)
}
function write(name,points){
 const n=points.length,b=Buffer.alloc(n*15),max=Math.max(...[0,1,2].map(k=>points.reduce((v,p)=>Math.max(v,p[k+3]),0)))
 for(let i=0;i<n;i++){for(let k=0;k<3;k++)b.writeFloatLE(points[i][k],i*12+k*4);for(let k=0;k<3;k++)b[n*12+i*3+k]=Math.round(points[i][k+3]/(max>255?257:1))}
 fs.writeFileSync(path.join(output,name),b)
 return {url:name,count:n}
}
const overview=write('overview.bin',coarse),entries=[]
for(const [key,points] of tiles){const [x,y]=key.split('_').map(Number);entries.push({...write(`tile-${key}.bin`,points),bounds:[x*tileSize,y*tileSize,(x+1)*tileSize,(y+1)*tileSize]})}
const demoProjected=[[demoPoint[0]-30,demoPoint[1]-30],[demoPoint[0]+30,demoPoint[1]-30],[demoPoint[0]+30,demoPoint[1]+30],[demoPoint[0]-30,demoPoint[1]+30],[demoPoint[0]-30,demoPoint[1]-30]]
const manifest={version:1,name:'泰州溱湖湿地公园',sourceFormat:'LAS 1.2 / Point Format 3',sourceWkt:wkt,origin,bounds,sourcePointCount:sources.reduce((n,s)=>n+s.count,0),sourceBytes:sources.reduce((n,s)=>n+fs.statSync(path.join(input,s.name)).size,0),previewCount,overview,tiles:entries,sourceFiles:sources.map(s=>({name:s.name,points:s.count,bounds:s.bounds})),demo:{center:project.forward(demoPoint.slice(0,2)),geometry:{type:'Polygon',coordinates:[demoProjected.map(p=>project.forward(p))]}},heightDatum:'未提供垂直基准；原始 LAS 高程'}
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2))
console.log(JSON.stringify({previewCount,tiles:entries.length,center:manifest.demo.center,bounds,origin}))
