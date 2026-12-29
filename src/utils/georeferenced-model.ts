import proj4 from 'proj4'
import type { LandGeometry } from '@/types/land-supervision'
export interface TexturedModelManifest {
 version:1;kind:'textured-mesh';name:string;sourceCrs:string;sourceDefinition:string
 origin:[number,number,number];bounds:[number,number,number,number,number,number];heightDatum:string
 models:Array<{url:string;vertices:number;triangles:number;textures:number;bytes:number}>
}
export function validateModelManifest(value:unknown):TexturedModelManifest {
 const m=value as TexturedModelManifest
 if(m?.version!==1||m.kind!=='textured-mesh'||typeof m.name!=='string'||typeof m.sourceDefinition!=='string'||!Array.isArray(m.origin)||m.origin.length!==3||!m.origin.every(Number.isFinite)
  ||!Array.isArray(m.bounds)||m.bounds.length!==6||!m.bounds.every(Number.isFinite)||m.bounds[0]>=m.bounds[2]||m.bounds[1]>=m.bounds[3]||m.bounds[4]>m.bounds[5]
  ||!Array.isArray(m.models)||!m.models.length||m.models.length>2)throw Error('三维模型清单缺少有效坐标或范围（当前测试最多两个模型块）')
 for(const c of m.models)if(!/^[-\w+]+\.glb$/.test(c.url)||!Number.isInteger(c.triangles)||c.triangles<=0||!Number.isInteger(c.vertices)||c.vertices<=0||!Number.isInteger(c.bytes)||c.bytes<20)throw Error('三维模型分块清单无效')
 proj4(m.sourceDefinition,'EPSG:4326',m.origin.slice(0,2))
 return m
}
const missingModelResource='三维模型资源未找到，请补齐模型文件后刷新。'
/** SPA fallback may return index.html with HTTP 200 for an absent static file. */
export async function readModelManifest(response:Response):Promise<TexturedModelManifest> {
 if(!response.ok)throw Error(`${missingModelResource}（HTTP ${response.status}）`)
 const text=await response.text()
 if(/^\s*</.test(text))throw Error(`${missingModelResource}服务器返回了网页，而不是模型清单。`)
 let value:unknown
 try{value=JSON.parse(text)}catch{throw Error('三维模型清单格式无效，请重新同步模型文件。')}
 return validateModelManifest(value)
}
export function validateModelGlb(data:ArrayBuffer,expectedBytes:number):void {
 if(data.byteLength<12||new DataView(data).getUint32(0,true)!==0x46546c67){
  if(/^\s*</.test(new TextDecoder().decode(data.slice(0,100))))throw Error(`${missingModelResource}服务器返回了网页，而不是模型文件。`)
  throw Error('三维模型文件格式无效，请重新同步模型文件。')
 }
 const view=new DataView(data)
 if(view.getUint32(4,true)!==2||view.getUint32(8,true)!==data.byteLength||data.byteLength!==expectedBytes)throw Error('模型块与清单不一致，请完整同步模型文件。')
}
/** OSG local XYZ → Three east/up/south. Geography is transformed only for display. */
export function modelPoint(point:number[],m:TexturedModelManifest):[number,number,number] {
 if(!Number.isFinite(point[0])||!Number.isFinite(point[1])||Math.abs(point[0]!)>180||Math.abs(point[1]!)>90)throw Error('图斑坐标不是有效经纬度')
 const p=proj4('EPSG:4326',m.sourceDefinition,[point[0]!,point[1]!])
 return [p[0]!-m.origin[0],m.bounds[5]-m.origin[2]+1,m.origin[1]-p[1]!]
}
export function modelRings(geometry:LandGeometry|undefined,m:TexturedModelManifest):Array<Array<[number,number,number]>> {
 if(!geometry)return []
 const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates
 return polygons.flatMap(p=>p.map(r=>r.map(p=>modelPoint(p,m))))
}
export function modelCovers(rings:Array<Array<[number,number,number]>>,m:TexturedModelManifest):boolean {
 return rings.some(r=>r.length&&Math.max(...r.map(p=>p[0]+m.origin[0]))>=m.bounds[0]&&Math.min(...r.map(p=>p[0]+m.origin[0]))<=m.bounds[2]
  &&Math.max(...r.map(p=>m.origin[1]-p[2]))>=m.bounds[1]&&Math.min(...r.map(p=>m.origin[1]-p[2]))<=m.bounds[3])
}
