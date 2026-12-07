import type { UavFlightTaskOption } from '@/api/patrol'
import type { LiveMediaItem } from '@/mocks/patrol-live'
import type { CollectionMediaEntry } from './collection-media-pager'

interface TaskIndex { version:string; time:number; media:LiveMediaItem[] }
interface Manifest { fingerprint:string; time:number }
interface IndexStorage {
  get(store:'tasks'|'manifests',key:string):Promise<unknown>
  put(store:'tasks'|'manifests',key:string,value:unknown):Promise<void>
}
const memory=new Map<string,unknown>()
const ttl=6*60*60*1000
let database:Promise<IDBDatabase|undefined>|undefined
function openDatabase(){
  if(!database)database=new Promise(resolve=>{
    if(typeof indexedDB==='undefined'){resolve(undefined);return}
    try{
      const request=indexedDB.open('collection-media-positions-v1',1)
      request.onupgradeneeded=()=>{for(const name of ['tasks','manifests'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name)}
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>resolve(undefined);request.onblocked=()=>resolve(undefined)
    }catch{resolve(undefined)}
  })
  return database
}
export const collectionInventoryStorage:IndexStorage={
  async get(store,key){
    const cached=memory.get(`${store}:${key}`);if(cached)return cached
    const db=await openDatabase();if(!db)return
    return new Promise(resolve=>{try{const transaction=db.transaction(store,'readonly'),request=transaction.objectStore(store).get(key);request.onsuccess=()=>{if(request.result)memory.set(`${store}:${key}`,request.result);resolve(request.result)};request.onerror=()=>resolve(undefined);transaction.onabort=()=>resolve(undefined)}catch{resolve(undefined)}})
  },
  async put(store,key,value){
    memory.set(`${store}:${key}`,value)
    const db=await openDatabase();if(!db)return
    await new Promise<void>(resolve=>{try{const transaction=db.transaction(store,'readwrite');transaction.objectStore(store).put(value,key);transaction.oncomplete=()=>resolve();transaction.onerror=()=>resolve();transaction.onabort=()=>resolve()}catch{resolve()}})
  },
}
/** Stable across login renewal, isolated by API origin, user and active department.
 * The caller must first obtain the currently accessible task list from the backend.
 */
export function collectionInventoryScope(sessionScope:string){
  try{const parts=JSON.parse(sessionScope);return JSON.stringify(parts.slice(0,3))}catch{return sessionScope}
}
const versionOf=(task:UavFlightTaskOption)=>`${task.createTime}|${task.status}`
/** Keep metadata only. No file, original photo, video stream or thumbnail is downloaded here. */
function compact(media:LiveMediaItem):LiveMediaItem{
  const result:LiveMediaItem={id:media.id,name:media.name,capturedAt:media.capturedAt,thumbnail:media.thumbnail}
  for(const key of ['localThumbnailUrl','originalUrl','localFileUrl','sourceCodec','transcodeStatus','transcodeFileUrl','downloadStatus','fileCleaned','mediaType','longitude','latitude','relativeAltitude','absoluteAltitude','geoReference'] as const){
    if(media[key]!==undefined)Object.assign(result,{[key]:media[key]})
  }
  return result
}
export interface InventoryOptions {
  scope:string
  tasks:UavFlightTaskOption[]
  total:number
  signal:AbortSignal
  request:(params:{taskId:string;pageNum:number;pageSize:number},signal:AbortSignal)=>Promise<{list:LiveMediaItem[];total:number}>
  storage?:IndexStorage
}
/** Complete location index, built once with 3 bounded metadata workers and reused locally.
 * If the inventory total changes, only task indexes whose page-one count changed are rebuilt.
 * Failed/aborted builds never replace a completed manifest or expose partial cluster counts.
 */
export async function loadCollectionInventory(options:InventoryOptions):Promise<CollectionMediaEntry[]>{
  const {tasks,total,signal,request}=options,storage=options.storage||collectionInventoryStorage,scope=collectionInventoryScope(options.scope)
  const fingerprint=JSON.stringify([total,tasks.map(task=>[task.id,versionOf(task)])])
  const manifest=await storage.get('manifests',scope) as Manifest|undefined
  signal.throwIfAborted()
  const fresh=manifest?.fingerprint===fingerprint&&Date.now()-manifest.time<ttl
  const results:Array<LiveMediaItem[]>=new Array(tasks.length)
  let next=0
  async function worker(){
    while(next<tasks.length){
      signal.throwIfAborted()
      const index=next++,task=tasks[index]!,key=JSON.stringify([scope,task.id])
      const cached=await storage.get('tasks',key) as TaskIndex|undefined
      signal.throwIfAborted()
      if(fresh&&cached?.version===versionOf(task)){results[index]=cached.media;continue}
      const first=await request({taskId:task.id,pageNum:1,pageSize:500},signal)
      signal.throwIfAborted()
      // Reuse unchanged tasks after an inventory-count update, without reading all their pages.
      if(cached&&Date.now()-cached.time<ttl&&cached.version===versionOf(task)&&cached.media.length===first.total){results[index]=cached.media;continue}
      const rows=new Map(first.list.map(media=>[media.id,compact(media)]))
      let received=first.list.length,pageNum=2
      if(!received&&first.total>0)throw new Error('成果位置索引分页为空，请重试')
      while(received<first.total){
        const page=await request({taskId:task.id,pageNum:pageNum++,pageSize:500},signal)
        signal.throwIfAborted()
        if(!page.list.length||page.total!==first.total)throw new Error('成果数据正在变化，位置索引需重新读取')
        const before=rows.size
        for(const media of page.list)rows.set(media.id,compact(media))
        if(rows.size===before)throw new Error('成果位置索引分页重复，请重试')
        received+=page.list.length
      }
      if(rows.size!==first.total)throw new Error('成果位置索引数量不完整，请重试')
      results[index]=[...rows.values()]
      await storage.put('tasks',key,{version:versionOf(task),time:Date.now(),media:results[index]} satisfies TaskIndex)
    }
  }
  await Promise.all(Array.from({length:Math.min(3,tasks.length)},worker))
  signal.throwIfAborted()
  const seen=new Set<string>(),entries:CollectionMediaEntry[]=[]
  results.forEach((media,index)=>{for(const item of media){if(seen.has(item.id))continue;seen.add(item.id);entries.push({media:item,task:tasks[index]!})}})
  await storage.put('manifests',scope,{fingerprint,time:Date.now()} satisfies Manifest)
  return entries
}
