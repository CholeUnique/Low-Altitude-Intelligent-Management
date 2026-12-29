import type { Job, DomSource, imageryApi } from '../api/imagery'
import type { MapServiceItem } from '../api/map-service'

export interface PublicationEntry extends Job {
  name:string
  created:number
  sourceIds:string[]
  deleted?:boolean
}

export function updateHistory(entries:PublicationEntry[],job:Job,name:string,sourceIds?:string[]) {
  const rest=entries.filter(item=>String(item.jobId)!==String(job.jobId))
  const previous=entries.find(item=>String(item.jobId)===String(job.jobId))
  const entry:PublicationEntry={
    jobId:String(job.jobId),status:job.status,progress:job.progress,stage:job.stage,error:job.error,
    imageryId:job.imageryId??previous?.imageryId,name,sourceIds:sourceIds??previous?.sourceIds??[],
    created:previous?.created??Date.now(),deleted:previous?.deleted,
  }
  return [entry,...rest].sort((a,b)=>b.created-a.created).slice(0,50)
}

export function publicationFlags(entries:PublicationEntry[]){
  const flags=new Map<string,'RUNNING'|'SUCCEEDED'>()
  for(const item of entries){
    if(item.deleted||item.status==='FAILED')continue
    for(const id of item.sourceIds){
      if(!flags.has(id)||item.status==='RUNNING')flags.set(id,item.status)
    }
  }
  return flags
}

// onlyAvailable 只过滤本页，total 仍包括磁盘缺失的文件。逐页统计，只保留 ID。
export async function availableFiles(read:typeof imageryApi.sources,signal:AbortSignal){
  const ids=new Set<string>()
  for(let pageNum=1, seen=0; ;pageNum++){
    signal.throwIfAborted()
    const {records,total}=await read({pageNum,pageSize:200},signal)
    if(!Number.isFinite(Number(total))||(!records.length&&seen<total))throw Error('来源统计不完整')
    for(const item of records)if(item.localExists)ids.add(String(item.assetFileId))
    seen+=records.length
    if(seen>=total)return ids
  }
}

export function serviceHint(file:DomSource,services:MapServiceItem[]){
  if(file.serviceUrl && services.some(s=>s.serviceUrl===file.serviceUrl))return '已有同址服务'
  if(file.assetName && services.some(s=>s.name===file.assetName))return '已有同名服务'
  return ''
}

export function importDefaults(service:MapServiceItem){
  return {
    name:service.name.slice(0,100),mapServiceName:service.name.slice(0,94)+' · 影像副本',
    serviceType:service.type,serviceUrl:service.serviceUrl,imageryTime:service.serviceTime?.slice(0,10)||'',
    remark:(service.remark||'').length<=255?service.remark||'':'',status:0 as const,
  }
}
