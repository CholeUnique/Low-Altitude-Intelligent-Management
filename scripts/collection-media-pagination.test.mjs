import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

function load(source, dependencies = {}) {
  const module = { exports: {} }
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  new Function('require', 'module', 'exports', output)(name => {
    assert(name in dependencies, `Unexpected dependency: ${name}`)
    return dependencies[name]
  }, module, module.exports)
  return module.exports
}
const pagerApi = load(readFileSync('src/utils/collection-media-pager.ts', 'utf8'))
const task = id => ({ id, name: `任务${id}`, deviceName: `设备${id}`, waylineName: '', createTime: '2026-10-26 12:00' })
const photo = id => ({ id, name: `${id}.jpg`, thumbnail: `/${id}.jpg`, originalUrl: `/${id}.jpg`, capturedAt: '2026-10-26 12:00' })
const list = (prefix, count) => Array.from({ length: count }, (_, index) => photo(`${prefix}-${index}`))
const first = task('A'), second = task('B'), third = task('C')
const all = { task: () => true, media: () => true }
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }

// Backend type filters are applied before pagination and cached independently.
{
  const calls = []
  const pager = pagerApi.createCollectionMediaPager([first], async params => {
    calls.push(params)
    return { list: [photo(params.mediaType || 'all')], total: 1 }
  })
  await pager.readUntil(1, all)
  await pager.readUntil(1, { ...all, mediaType: 'VIDEO', droneSn: 'drone-1' })
  await pager.readUntil(1, { ...all, mediaType: 'PHOTO', droneSn: 'drone-1' })
  await pager.readUntil(1, { ...all, mediaType: 'VIDEO', droneSn: 'drone-1' })
  assert.deepEqual(calls.map(call => call.mediaType), [undefined, 'VIDEO', 'PHOTO'])
  assert.equal(pager.taskMedia('A', 'drone-1', 'VIDEO')[0].id, 'VIDEO')
  assert.equal(pager.taskMedia('A', 'drone-1', 'PHOTO')[0].id, 'PHOTO')
}

// Device filters reach the media API and use a separate cache from unfiltered results.
{
  const calls = []
  const pager = pagerApi.createCollectionMediaPager([first], async params => {
    calls.push(params)
    return { list: [photo(params.droneSn || 'all')], total: 1 }
  })
  await pager.readUntil(1, all)
  const filtered = await pager.readUntil(1, { ...all, droneSn: 'drone-1' })
  assert.equal(filtered.entries[0].media.id, 'drone-1')
  assert.equal(calls[1].droneSn, 'drone-1')
  assert.equal(pager.taskMedia('A', 'drone-1')[0].id, 'drone-1')
  assert.equal(pager.taskMedia('A')[0].id, 'all')
}

// A short task fills the first screen from B, with fixed backend page sizes and cached overflow.
{
  const calls = []
  const records = { A: list('A', 15), B: list('B', 90), C: list('C', 20) }
  const pager = pagerApi.createCollectionMediaPager([first, second, third], async params => {
    calls.push(params)
    const data = records[params.taskId]
    return { list: data.slice((params.pageNum - 1) * params.pageSize, params.pageNum * params.pageSize), total: data.length }
  })
  let result = await pager.readUntil(40, all)
  assert.deepEqual(calls.map(call => `${call.taskId}:${call.pageNum}`), ['A:1', 'B:1'])
  assert.equal(result.entries.slice(0, 40).length, 40)
  assert.equal(result.entries[14].media.id, 'A-14')
  assert.equal(result.entries[15].media.id, 'B-0')
  assert.equal(result.entries[39].media.id, 'B-24')
  result = await pager.readUntil(80, all)
  assert.equal(result.entries[79].media.id, 'B-64')
  const count = calls.length
  await pager.readUntil(40, all)
  assert.equal(calls.length, count, 'Back navigation reuses cached records')
  result = await pager.readUntil(500, all)
  assert.equal(result.hasMore, false)
  assert.equal(result.entries.length, 125)
  assert.equal(new Set(result.entries.map(entry => entry.media.id)).size, 125)
  assert(calls.every(call => call.pageSize === 40), 'Page-size changes in UI cannot shift backend offsets')
}

// Concurrent readers share one request; errors never advance the failed page.
{
  const pending = deferred(), calls = []
  const pager = pagerApi.createCollectionMediaPager([first], async params => {
    calls.push(params.pageNum)
    if (calls.length === 1) return pending.promise
    return { list: [photo('retry')], total: 1 }
  })
  const a = pager.readUntil(1, all), b = pager.readUntil(1, all)
  pending.reject(new Error('network'))
  await assert.rejects(a, /network/)
  await assert.rejects(b, /network/)
  assert.deepEqual(calls, [1])
  assert.equal((await pager.readUntil(1, all)).entries[0].media.id, 'retry')
  assert.deepEqual(calls, [1, 1])
}

let source = readFileSync('src/views/DataResultsView.vue', 'utf8')
source = source.replace('</script>', 'defineExpose({ filteredMedia, pageTotal, currentPage, pageError, loadPage, summaryError, clusterData, updateViewport, selectScope, openMedia, previewMedia, previewPosition, switchPreview, closePreview, draftFilters, applyFilters, resetFilters });\n</script>')
const compiled = compileScript(parse(source).descriptor, { id: 'collection-pagination-test' }).content
globalThis.window = { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} }
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await Vue.nextTick(); await new Promise(resolve => setTimeout(resolve, 5)); await Vue.nextTick() }
const calls=[], maps=[], summaries=[], user=Vue.reactive({activeDeptId:'2',token:'token'})
let pending, nextError, missingFiles
const component = load(compiled, {
    vue:Vue,
    '@/utils/collection-map-cache':load(readFileSync('src/utils/collection-map-cache.ts','utf8')),
    '@/stores/user':{useUserStore:()=>user},
    '@/components/FilterActions.vue':{},
    '@/components/collection/CollectionPhotoMap.vue':{},
    '@/api/patrol':{
      getUavFlightTaskOptions:async()=>({list:[first],total:1}),
      getUavMediaSummary:async(dept,filter)=>{summaries.push(filter);return {totalCount:170000,taskCount:188,deviceCount:1}},
    },
    '@/api/collection-media':{
      getMediaClusters:async(query,signal)=>{maps.push({query,signal});return {visibleCount:100,clusters:[]}},
      getCollectionMediaPage:async(query,signal)=>{
        calls.push({query,signal})
        if(pending)return pending.promise
        if(nextError){nextError=false;throw Error('page failed')}
        if (missingFiles) {
          const start = (query.pageNum - 1) * query.pageSize
          return {total:missingFiles.length, entries:missingFiles.slice(start,start+query.pageSize).map(name=>({media:{...photo(name),name},task:first}))}
        }
        const total=query.hasLocation===false?2:query.clusterId?21:170000
        const start=(query.pageNum-1)*query.pageSize
        return {total,entries:Array.from({length:Math.min(total-start,query.pageSize)},(_,i)=>({media:photo(String(start+i)),task:first}))}
      }
    },
    '@/utils/collection-media-pager': pagerApi,
    '@/api/flight-review': { flightReviewFileApiPath: path => path.replace(/^\/api/, '') },
    '@/api/client': { apiClient: { defaults: { baseURL: '/api' } }, isMockMode: () => true },
    '@/utils/video-transcode': { prepareTranscodedVideo: async () => { throw Error('Pagination tests must not submit live transcodes') } },
    '@/workspace-components/spot-identification/SharedVideoPlayer.vue': { default: {} },
    '@/components/PhotoPreviewBar.vue': {},
    '@/workspace-components/spot-identification/PhotoLocationControl.vue': { default: {} },
  }).default
  component.render = () => null
  let vm
  const props = Vue.reactive({ embedded: true })
  const app = renderer.createApp({ render: () => Vue.h(component, { ...props, ref: value => { if (value) vm = value } }) })
  app.mount({})
  await flush()
assert.equal(calls.length,1)
assert.equal(calls[0].query.deptId,'2')
assert.equal(calls[0].query.previewableOnly,true)
assert.equal(vm.pageTotal,170000)
assert.equal(vm.filteredMedia.length,20)
const bounds={minLongitude:119.8,maxLongitude:120,minLatitude:32.4,maxLatitude:32.6,zoom:14}
vm.updateViewport(bounds)
vm.updateViewport({...bounds,zoom:16})
await new Promise(r=>setTimeout(r,240))
assert.equal(maps.length,1)
assert.equal(maps[0].query.zoom,16)
vm.updateViewport({...bounds,zoom:16})
await new Promise(r=>setTimeout(r,210))
assert.equal(maps.length,1,'Repeated viewport reuses cached clusters')
assert.equal(calls.length,1,'Map moves cannot page through media')
assert.equal(summaries.length,2,'Map moves do not refresh the global or missing-photo summary')
assert(summaries.some(filter=>filter.mediaType==='PHOTO' && filter.hasLocation===false))
missingFiles = ['a.MRK','b.rtk','c.obs','d.nav','e.SRT','f.mp4',...Array.from({length:22},(_,i)=>i+'.JPEG')]
for (const scope of ['', '500_1_2']) {
  vm.selectScope(scope);await flush()
  assert.equal(vm.pageTotal,23)
  assert.equal(vm.filteredMedia.length,20)
  assert.equal(vm.filteredMedia[0].media.name,'f.mp4')
  assert.equal(vm.filteredMedia[1].media.name,'0.JPEG')
}
vm.selectScope('missing');await flush()
assert.equal(calls.at(-1).query.mediaType,'PHOTO')
assert.equal(vm.pageTotal,22)
assert.equal(vm.filteredMedia.length,20)
assert.equal(vm.filteredMedia[0].media.name,'0.JPEG')
await vm.loadPage(2)
assert.deepEqual(vm.filteredMedia.map(item=>item.media.name),['20.JPEG','21.JPEG'])
await vm.loadPage(1)
assert.equal(vm.filteredMedia.at(-1).media.name,'19.JPEG')
missingFiles=['video.mp4']
vm.draftFilters.mediaTypeFilter='video'
vm.applyFilters();await flush()
vm.selectScope('missing');await flush()
assert.equal(calls.at(-1).query.mediaType,'VIDEO')
assert.equal(vm.filteredMedia[0].media.name,'video.mp4')
missingFiles=undefined
Object.assign(vm.draftFilters,{keyword:' test ',taskFilter:'123',deviceFilter:'sn',timeFilter:'7',mediaTypeFilter:'image'})
vm.applyFilters();await flush()
for(const filter of [summaries.at(-1),maps.at(-1).query,calls.at(-1).query]){
  assert.equal(filter.keyword,'test')
  assert.equal(filter.mediaType,'PHOTO')
  assert.equal(filter.taskId,'123')
  assert.equal(filter.droneSn,'sn')
  assert.equal(filter.startTime,summaries.at(-1).startTime)
}
vm.selectScope('500_28970_11316');await flush()
assert.equal(calls.at(-1).query.clusterId,'500_28970_11316')
assert.equal(calls.at(-1).query.zoom,undefined)
assert.equal(vm.pageTotal,21)
vm.openMedia(vm.filteredMedia[19].media,first,vm.filteredMedia)
nextError=true
await vm.switchPreview(1)
assert.equal(vm.currentPage,1)
assert.equal(vm.previewMedia.id,'19')
await vm.switchPreview(1)
assert.equal(vm.currentPage,2)
assert.equal(vm.previewPosition,21)
assert.equal(vm.previewMedia.id,'20')
const beforeEnd=calls.length
await vm.switchPreview(1)
assert.equal(calls.length,beforeEnd,'No extra media request beyond the final row')
assert.equal(vm.filteredMedia.length,1)
await vm.switchPreview(-1)
assert.equal(vm.previewMedia.id,'19')
assert.equal(calls.at(-1).query.clusterId,'500_28970_11316')
vm.closePreview()
vm.selectScope('500_1_3');await flush()
const beforeReturn = calls.length
vm.selectScope('500_28970_11316');await flush()
await vm.loadPage(2)
assert.equal(calls.length,beforeReturn,'Returning to a recent grid reuses both record pages')
assert.equal(vm.filteredMedia[0].media.id,'20')
vm.selectScope('500_1_3');await flush()
pending=deferred()
const stale=vm.loadPage(2)
const previous=calls.at(-1)
assert.equal(previous.query.pageNum,2)
assert.equal(previous.signal.aborted,false)
const late=pending;pending=undefined
vm.selectScope('missing')
late.resolve({entries:[],total:999});await stale;await flush()
assert(previous.signal.aborted)
assert.equal(calls.at(-1).query.hasLocation,false)
assert.equal(calls.at(-1).query.clusterId,undefined)
assert.equal(vm.pageTotal,2)
user.activeDeptId='5';await flush()
assert.equal(calls.at(-1).query.deptId,'5')
assert.equal(calls.at(-1).query.taskId,undefined)
app.unmount()
console.log('PASS: bounded collection paging, filtered grid selection, cancellation and cross-page preview')
