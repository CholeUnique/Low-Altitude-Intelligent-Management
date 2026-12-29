import proj4 from 'proj4'
import type { LandGeometry } from '@/types/land-supervision'

export interface CloudChunk {url:string;count:number;bounds?:number[]}
export interface CloudManifest {
  version:number;name:string;sourceWkt:string;origin:[number,number,number];bounds:number[]
  sourcePointCount:number;previewCount:number;overview:CloudChunk;tiles:CloudChunk[];heightDatum:string
}
export function validateCloudManifest(value:unknown):CloudManifest {
  const m=value as CloudManifest
  if(m?.version!==1||typeof m.sourceWkt!=='string'||!Array.isArray(m.origin)||m.origin.length!==3||!m.origin.every(Number.isFinite)
    ||!Array.isArray(m.bounds)||m.bounds.length!==6||!m.bounds.every(Number.isFinite)||!Array.isArray(m.tiles)||!m.overview)throw Error('点云清单缺少有效坐标定义或范围')
  for(const c of [m.overview,...m.tiles])if(!Number.isInteger(c.count)||c.count<=0||!/^[-\w]+\.bin$/.test(c.url))throw Error('点云分块清单无效')
  for(const c of m.tiles)if(!c.bounds||c.bounds.length!==4||!c.bounds.every(Number.isFinite))throw Error('点云分块缺少有效范围')
  proj4(m.sourceWkt,'EPSG:4326').forward(m.origin.slice(0,2))
  return m
}
/** Local scene axes: X=east, Y=source elevation, Z=south; keep metre precision near zero. */
export function cloudPoint(lon:number,lat:number,height:number,m:CloudManifest):[number,number,number] {
  if(![lon,lat,height].every(Number.isFinite)||Math.abs(lon)>180||Math.abs(lat)>90)throw Error('图斑坐标不是有效经纬度')
  const [east,north]=proj4('EPSG:4326',m.sourceWkt,[lon,lat])
  return [east!-m.origin[0],height-m.origin[2],m.origin[1]-north!]
}
export function cloudRings(geometry:LandGeometry|undefined,m:CloudManifest):Array<Array<[number,number,number]>> {
  if(!geometry)return []
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates
  return polygons.flatMap(p=>p.map(r=>r.map(point=>cloudPoint(point[0]!,point[1]!,m.bounds[5]!+3,m))))
}
export function cloudCoverage(rings:Array<Array<[number,number,number]>>,m:CloudManifest):boolean {
  return rings.some(r=>{if(!r.length)return false;const east=r.map(p=>p[0]+m.origin[0]),north=r.map(p=>m.origin[1]-p[2]);return Math.max(...east)>=m.bounds[0]!&&Math.min(...east)<=m.bounds[2]!
    &&Math.max(...north)>=m.bounds[1]!&&Math.min(...north)<=m.bounds[3]!})
}
export function decodeCloudChunk(data:ArrayBuffer,count:number){
  if(data.byteLength!==count*15)throw Error('点云分块大小不完整，请重新生成数据')
  const positions=new Float32Array(data,0,count*3),rgb=new Uint8Array(data,count*12),colors=new Float32Array(count*3)
  const lut=Float32Array.from({length:256},(_,i)=>{const v=i/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4})
  for(let i=0;i<colors.length;i++)colors[i]=lut[rgb[i]!]!
  return {positions,colors}
}
