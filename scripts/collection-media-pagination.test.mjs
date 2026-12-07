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
source = source.replace('</script>', 'defineExpose({ filteredMedia, scanCollectionMap, hasMoreMedia, mediaSummaryTotal, mapSummaryTotal, summaryError, error, mediaScanLoading, keyword, taskFilter, mediaTypeFilter, mapView, rememberMapView, loadTasks, previewMedia, previewTask, previewItems, previewIndex, previewSwitching, previewNotice, openMedia, switchPreview, closePreview, draftFilters, applyFilters, resetFilters });\n</script>')
const cacheApi=load(readFileSync('src/utils/collection-map-cache.ts','utf8'))
const storage=()=>{const values=new Map();return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key),key:i=>[...values.keys()][i],get length(){return values.size}}}
globalThis.localStorage=storage();globalThis.sessionStorage=storage();let scopeNumber=0
const compiled = compileScript(parse(source).descriptor, { id: 'collection-pagination-test' }).content
globalThis.window = { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} }
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await Vue.nextTick(); await new Promise(resolve => setTimeout(resolve, 5)); await Vue.nextTick() }
async function harness(records, options = {}) {
  const calls = []
  const scope=options.scope||String(++scopeNumber);localStorage.setItem('current_user',JSON.stringify({id:scope}));localStorage.setItem('access_token','test-'+scope);localStorage.setItem('active_dept_id','2')
  let hook = options.hook
  const component = load(compiled, {
    vue: Vue,
    '@/stores/user':{useUserStore:()=>({currentUser:{id:scope},activeDeptId:'2',token:'test-'+scope})},
    '@/utils/collection-map-cache':cacheApi,
    '@/components/FilterActions.vue': { default: {} },
    '@/components/collection/CollectionPhotoMap.vue':{},
    '@/utils/collection-photo-map':{captureTime:entry=>Date.parse(entry.media.capturedAt.replace(' ','T'))||0},
    '@/api/patrol': {
      getUavFlightTaskOptions: async ({ pageNum }) => {
        calls.push({ kind: 'tasks', pageNum })
        return options.taskPage ? options.taskPage(pageNum) : { list: Object.keys(records).map(task), total: Object.keys(records).length }
      },
      getUavMediaSummary: async () => {
        calls.push({ kind: 'summary' })
        if (options.summaryFailure) throw new Error('summary unavailable')
        const all=Object.values(records).flat(),videos=all.filter(row=>row.mediaType==='10'||/\.(mp4|mov)$/i.test(row.name)),photos=all.filter(row=>/\.(jpg|jpeg|png)$/i.test(row.name))
        return { photoCount: photos.length, videoCount: videos.length }
      },
      getFlightTaskMedia: async params => {
        calls.push({ kind: 'media', ...params })
        const override = hook?.(params)
        if (override) return override
        const rows = (records[params.taskId] || []).filter(row => !params.mediaType || (params.mediaType === 'VIDEO' ? row.mediaType === '10' || /\.(mp4|mov)$/i.test(row.name) : row.mediaType !== '10' && !/\.(mp4|mov)$/i.test(row.name)))
        return { list: rows.slice((params.pageNum - 1) * params.pageSize, params.pageNum * params.pageSize), total: rows.length }
      },
    },
    '@/utils/collection-media-pager': pagerApi,
    '@/api/flight-review': { flightReviewFileApiPath: path => path.replace(/^\/api/, '') },
    '@/api/client': { apiClient: { defaults: { baseURL: '/api' } }, isMockMode: () => true },
    '@/utils/video-transcode': { prepareTranscodedVideo: async () => { throw Error('Pagination tests must not submit live transcodes') } },
    '@/workspace-components/spot-identification/SharedVideoPlayer.vue': { default: {} },
    '@/workspace-components/spot-identification/PhotoLocationControl.vue': { default: {} },
  }).default
  component.render = () => null
  let vm
  const props = Vue.reactive({ embedded: true, activeTab: 'collection' })
  const app = renderer.createApp({ render: () => Vue.h(component, { ...props, ref: value => { if (value) vm = value } }) })
  app.mount({})
  await flush()
  return { vm, calls, props, setHook(value) { hook = value }, close: () => app.unmount() }
}
const mediaCalls = calls => calls.filter(call => call.kind === 'media')

// Entry is bounded; explicit load-more advances the cache, while return/tab-switch makes no request.
{
 const rows=list('A',1001);const records={A:rows,B:list('B',2)}
 const h=await harness(records,{scope:'restore-test'})
 assert.equal(h.vm.filteredMedia.length,200);assert.equal(h.vm.hasMoreMedia,true)
 assert.deepEqual(mediaCalls(h.calls).map(c=>`${c.taskId}:${c.pageNum}`),['A:1'])
 await flush();assert.equal(mediaCalls(h.calls).length,1,'No automatic full scan after first batch')
 await h.vm.scanCollectionMap();assert.equal(h.vm.filteredMedia.length,400);assert.equal(mediaCalls(h.calls).length,2)
 h.vm.rememberMapView({center:[32.5,119.9],zoom:16,site:'saved',index:1})
 h.props.activeTab='recognition';await flush();h.props.activeTab='collection';await flush();assert.equal(mediaCalls(h.calls).length,2)
 h.close()
 const restored=await harness(records,{scope:'restore-test'})
 assert.equal(mediaCalls(restored.calls).length,0,'Returning restores images without refetching metadata');assert.equal(restored.calls.filter(c=>c.kind==='tasks').length,0,'Task options are restored too');assert.equal(restored.calls.filter(c=>c.kind==='summary').length,1,'Full count refreshes independently of map loading')
 assert.equal(restored.vm.filteredMedia.length,400);assert.equal(restored.vm.mapView.zoom,16)
 await restored.vm.scanCollectionMap();assert.deepEqual(mediaCalls(restored.calls).map(c=>c.pageNum),[3],'Load more resumes after restored pages')
 await restored.vm.loadTasks(true);assert.equal(restored.vm.filteredMedia.length,200,'Only explicit refresh starts a new sample')
 restored.close()
 const other=await harness(records,{scope:'different-user'});assert(other.calls.length>0,'Another user cannot reuse this account cache');other.close()
}
// Map changes automatically request one bounded batch, without a user load-more action.
{
 const h=await harness({A:list('A',1001)})
 assert.equal(h.vm.mediaSummaryTotal,1001);assert.equal(h.vm.filteredMedia.length,200)
 h.vm.rememberMapView({center:[32.5,119.9],zoom:13})
 h.vm.rememberMapView({center:[32.5,119.9],zoom:14})
 h.vm.rememberMapView({center:[32.5,119.9],zoom:15})
 await new Promise(resolve=>setTimeout(resolve,400));await flush()
 assert.equal(h.vm.filteredMedia.length,400);assert.equal(mediaCalls(h.calls).length,2,'Rapid zoom events coalesce into one bounded request')
 h.vm.rememberMapView({center:[32.5,119.9],zoom:15,index:1})
 await new Promise(resolve=>setTimeout(resolve,400));assert.equal(mediaCalls(h.calls).length,2,'History selection is not a viewport request')
 assert.equal(h.vm.mediaSummaryTotal,1001,'Global count does not track loaded samples');h.close()
}
// Empty matches continue in bounded batches automatically until a result is found.
{
 const h=await harness({A:list('A',1),B:list('B',1),C:[{...photo('late-video'),name:'late.mp4',mediaType:'10'}]})
 h.vm.draftFilters.mediaTypeFilter='video';h.vm.applyFilters();await flush()
 assert.equal(h.vm.filteredMedia.length,0)
 await new Promise(resolve=>setTimeout(resolve,400));await flush()
 assert.equal(h.vm.filteredMedia[0].media.id,'late-video','Video filter cannot stay empty just because the first two tasks contain no video')
 h.close()
}
// Selective queries remain bounded per batch and are cancellable.
{
 const h=await harness({A:list('A',10000)})
 h.vm.draftFilters.keyword='not-found';h.vm.applyFilters();await new Promise(resolve=>setTimeout(resolve,330));await flush()
 assert.equal(h.vm.filteredMedia.length,0);assert.equal(h.vm.hasMoreMedia,true);assert(mediaCalls(h.calls).length<=3,'At most two new pages are read per user query')
 h.close()
}
// Images, videos and sidecars retain their original API filtering and preview capabilities.
{
 const h=await harness({A:[photo('one'),{...photo('movie'),name:'movie.mp4',mediaType:'10'},{...photo('sidecar'),name:'log.MRK'}]})
 h.vm.draftFilters.mediaTypeFilter='image';h.vm.applyFilters();await flush();assert.equal(mediaCalls(h.calls).at(-1).mediaType,'PHOTO');assert.deepEqual(h.vm.filteredMedia.map(e=>e.media.id),['one']);assert.equal(h.vm.mapSummaryTotal,1,'Photo filter uses authoritative photo count, excluding videos and sidecars')
 const entry=h.vm.filteredMedia[0];h.vm.openMedia(entry.media,entry.task,h.vm.filteredMedia);assert.equal(h.vm.previewMedia.id,'one');await h.vm.switchPreview(1);assert.match(h.vm.previewNotice,/最后一条/)
 h.vm.draftFilters.mediaTypeFilter='video';h.vm.applyFilters();await flush();assert.equal(h.vm.previewMedia,undefined);assert.equal(mediaCalls(h.calls).at(-1).mediaType,'VIDEO');assert.equal(h.vm.filteredMedia[0].media.id,'movie');assert.equal(h.vm.mapSummaryTotal,1,'Video filter does not reuse the combined inventory count');h.close()
}
// Switching filters while an old page is pending cannot replace the new map data.
{
 const wait=deferred();let blocked=true
 const h=await harness({A:list('A',501),B:[photo('B-only')]},{hook:({taskId,pageNum})=>taskId==='A'&&pageNum===2&&blocked?wait.promise:undefined})
 const scanning=h.vm.scanCollectionMap();await flush();assert.equal(h.vm.mediaScanLoading,true)
 h.vm.draftFilters.taskFilter='B';h.vm.applyFilters();await flush();assert.equal(h.vm.filteredMedia[0].media.id,'B-only')
 blocked=false;wait.resolve({list:[photo('late')],total:501});await scanning
 assert.equal(h.vm.filteredMedia[0].media.id,'B-only');assert.equal(h.vm.mediaScanLoading,false);h.close()
}
console.log('PASS: bounded entry/query loads, explicit continuation, zero-request restore, view/tab persistence, cache scope isolation, filters and stale-response protection')
