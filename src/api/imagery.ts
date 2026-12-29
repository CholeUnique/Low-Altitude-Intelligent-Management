import { apiClient } from './client'
import type { Boundary } from '@/utils/imagery-boundary'

type Id = string | number
type Page<T> = { records:T[]; total:number }
export type ImageryStatus = 0 | 1
export type ImagerySource = 'MANUAL'|'MERGE'|'SINGLE'
export interface ImageRecord {
  id:Id
  name:string
  imageryTime?:string
  sourceType:ImagerySource
  boundaryGeojson?:string
  serviceUrl:string
  serviceType:string
  status:ImageryStatus
  centerLng?:number
  centerLat?:number
  mapServiceId?:Id
  area?:number
  gsd?:number
  remark?:string
}
export interface DomSource {
  assetId:Id
  boundingGeojson?:string
  serviceUrl?:string
  assetFileId:Id
  assetName:string
  fileSize:number
  downloadTime?:string
  localExists:boolean
  gsd?:number
  assetCreateTime?:string
}
export interface Publication {
  name:string
  imageryTime?:string
  mapServiceName?:string
  remark?:string
}
export interface Registration extends Publication {
  serviceType:string
  serviceUrl:string
  boundary:Boundary
}
export interface Selection { assetFileIds:Id[]; boundary?:Boundary }
export interface Preview { boundaryGeojson:string; area:number; tifCount:number; crs?:string; manualBoundary:boolean }
export interface Job {
  imageryId?:Id
  jobId:Id
  status:'RUNNING'|'SUCCEEDED'|'FAILED'
  progress:number
  cached?:boolean
  stage?:string
  error?:string
}
export interface ImageSpot {
  spotKind:'ABNORMAL'|'UPLOAD_FEATURE'|'TOPIC_OBJECT'
  spotId:Id
  name?:string
  spotNo?:string
  foundTime?:string
  boundaryGeojson?:string
  lng?:number
  lat?:number
}
export interface SpotResult {items:ImageSpot[];meta:{total:number;truncated:boolean}}
type PageQuery = {pageNum:number;pageSize:number;keyword?:string}
export type ImageFilter = {deptId?:Id;sourceType?:ImagerySource;status?:ImageryStatus;startTime?:string;endTime?:string}

function post<T>(path:string,body:object,signal?:AbortSignal,timeout=30000) {
  return apiClient.post<never,T>('/v1/imagery/'+path,body,{signal,timeout})
}
export const imageryApi = {
  page:(query:PageQuery & ImageFilter,signal?:AbortSignal)=>post<Page<ImageRecord>>('page',query,signal),
  detail:(id:Id,signal?:AbortSignal)=>post<ImageRecord>('detail',{id},signal),
  add:(data:Registration & {status:ImageryStatus})=>post<ImageRecord>('add',data),
  update:(data:Partial<Registration> & {id:Id})=>post<void>('update',data),
  status:(id:Id,status:ImageryStatus)=>post<void>('status',{id,status}),
  remove:(id:Id)=>post<void>('delete',{id}),
  spots:(imageryId:Id,deptId?:Id,signal?:AbortSignal)=>post<SpotResult>('spot/query',{imageryId,deptId},signal),
  sources:(query:PageQuery,signal?:AbortSignal)=>post<Page<DomSource>>('source/page',query,signal),
  preview:(selection:Selection,signal?:AbortSignal)=>post<Preview>('boundary/extract',selection,signal,120000),
  publish:(data:Selection & Publication & {status:ImageryStatus})=>post<Job>('merge/accept',data,undefined,120000),
  progress:(jobId:Id,signal?:AbortSignal)=>post<Job>('merge/status',{jobId},signal),
  result:(jobId:Id,signal?:AbortSignal)=>post<{imagery:ImageRecord;mapServiceId:Id}>('merge/detail',{jobId},signal)
}
