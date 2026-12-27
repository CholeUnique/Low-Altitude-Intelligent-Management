import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(file,deps) {
  const exports={}
  const {outputText}=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  new Function('exports','require',outputText)(exports,id=>deps[id])
  return exports
}
const view=readFileSync('src/views/DataResultsView.vue','utf8')
assert.doesNotMatch(view,/prepareInventory|getFlightTaskMedia|scanCollectionMap|readUntil\(/)
const adapter=load('src/adapters/dasFly.ts',{'@/utils/uav-component-capabilities':{}})
const mediaId='2133011164192911360',taskId='2133011164192911361'
const signal=new AbortController().signal
const api=load('src/api/collection-media.ts',{
  '@/adapters/dasFly':adapter,
  './client':{apiClient:{post:async(path,query,config)=>{
    assert.equal(config.signal,signal)
    if(path==='/v1/uav/media/map/clusters'){
      assert.equal(query.zoom,14)
      return {totalCount:170000,visibleCount:20,unlocatedCount:15,clusters:[{clusterId:'500_1_2',count:20}]}
    }
    assert.equal(path,'/v1/uav/media/page')
    assert.equal(query.clusterId,'500_1_2')
    if(query.mediaType==='PHOTO')return {records:[],total:0}
    assert.equal(query.mediaType,'VIDEO')
    return {records:[{taskId,mediaId,taskName:'航测',fileName:'video.mov',video:true,localFileUrl:'/api/v1/uav/media/file/'+mediaId,transcodeFileUrl:'/converted',localThumbnailUrl:'/thumb'}],total:20}
  }}}
})
const result=await api.getMediaClusters({zoom:14,minLongitude:119,maxLongitude:120,minLatitude:32,maxLatitude:33},signal)
assert.equal(result.totalCount,170000)
assert.equal(result.visibleCount,20)
const {entries,total}=await api.getCollectionMediaPage({clusterId:result.clusters[0].clusterId,pageNum:1,pageSize:1},signal)
assert.equal(total,20)
assert.equal(entries[0].task.id,taskId)
assert.equal(entries[0].media.id,mediaId)
assert.equal(entries[0].media.mediaType,'10')
assert.equal(entries[0].media.localThumbnailUrl,'/thumb')
assert.equal(entries[0].media.transcodeFileUrl,'/converted')

const ordered=Array.from({length:2007},(_,i)=>({
  id:String(9123456789012345678n-BigInt(i)),shootTime:'2026-12-01T00:00:00',
  fileName:i%7===0?i+'.mp4':i+'.jpg',video:i%7===0,
}))
const reads=[]
const pages=load('src/api/collection-media.ts',{
  '@/adapters/dasFly':adapter,
  './client':{apiClient:{post:async(path,query)=>{
    assert(['PHOTO','VIDEO'].includes(query.mediaType))
    reads.push(query)
    const list=ordered.filter(row=>row.video===(query.mediaType==='VIDEO'))
    const start=(query.pageNum-1)*query.pageSize
    return {total:list.length,records:list.slice(start,start+query.pageSize)}
  }}}
})
const cache=new Map()
for(const pageNum of [1,2,99,101,5]){
  const previous=reads.length
  const page=await pages.getCollectionMediaPage({pageNum,pageSize:20},signal,cache)
  assert.equal(page.total,ordered.length)
  assert.deepEqual(page.entries.map(row=>row.media.id),ordered.slice((pageNum-1)*20,pageNum*20).map(row=>row.id))
  assert(cache.size<=10)
  if(pageNum===1)assert.equal(reads.length,2)
  if(pageNum===2)assert(reads.length-previous<=2)
  assert(reads.length-previous<20,'跳页不能从头遍历所有记录')
}
