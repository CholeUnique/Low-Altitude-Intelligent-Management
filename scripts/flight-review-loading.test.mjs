import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

function load(source, dependencies) {
  const module = { exports: {} }
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  new Function('require', 'module', 'exports', output)(name => {
    assert(name in dependencies, `Unexpected dependency: ${name}`)
    return dependencies[name]
  }, module, module.exports)
  return module.exports
}
const calls = []
const preparations = []
const user = Vue.reactive({ activeDeptId: 'dept-a', currentUser: { role: 'ADMIN' } })
const planList = Array.from({length: 18}, (_, i) => ({id: `p${i}`, name: `Plan ${i}`, resultCount: i + 1, waylineName: '', waylineType: 'WAYPOINT', sn: 'dock', regionCode: i === 1 ? '' : '321202', regionName: i === 1 ? '' : '海陵区'}))
const recalcCalls = []
const resultCalls = []
const taskList = planList.map((plan, i) => ({id: `t${i}`, planId: plan.id, name: plan.name, type:'0', startTime:'2026-09-01T10:00:00', endTime:`2026-09-${String(28-i).padStart(2,'0')}T11:00:00`}))
let holdPage
let mixedPage
const mediaRequest = async (query, signal) => {
  calls.push({...query,signal})
  const {mediaType,pageNum,pageSize}=query
  if (mixedPage) return mixedPage(pageNum, pageSize)
  if (holdPage) { const wait=holdPage; holdPage=undefined; await wait }
  const video = mediaType === 'VIDEO'
  const total = video ? 1 : 26369
  const start=(pageNum-1)*pageSize
  return {total,pageSize,records:Array.from({length:Math.min(pageSize,total-start)},(_,i)=>({
    id:video?'2109885600509788160':String(start+i),taskId:'t0',type:mediaType,
    fileName:video?'review.mp4':'image.jpg',originalUrl:video?'':'https://test.invalid/photo.jpg',
  }))}
}
globalThis.window = { addEventListener(){}, removeEventListener(){}, clearTimeout }
const renderer = Vue.createRenderer({
  createElement:()=>({}), createText:()=>({}), createComment:()=>({}),
  insert(){}, remove(){}, setText(){}, setElementText(){}, parentNode(){}, nextSibling(){}, patchProp(){}
})
let source = readFileSync('src/workspace-components/spot-identification/FlightTaskReviewPanel.vue','utf8')
source = source.replace('</script>', 'defineExpose({ getVersion: () => loadVersion, pageRows, rows, currentPage, openDetail, closeDetail, detailError, previewMedia, previewImageUrl, detailMedia, detailPage, detailSize, detailTotal, previewOrdinal, switchDetailMedia, loadDetailPage, changeDetailType, departmentMediaSummary, resultTypeFilter, openAiRecognition, aiPlan, selectedAlgorithmId, aiUnavailable, aiAlgorithms, taskTypes, taskTypeLabel, draftFilters, applyFilters, resetFilters, detailPlanId, previewVideoUrl, previewState, markPreviewFailed });\n</script>')
const script = compileScript(parse(source).descriptor, {id:'review-lazy-test'}).content
const regionUtil = load(readFileSync('src/utils/region-path.ts','utf8'),{})
assert.equal(regionUtil.regionPaths([{code:'32',name:'江苏省',children:[{code:'3212',name:'泰州市',children:[{code:'321202',name:'海陵区'}]}]}]).get('321202'), '江苏省 / 泰州市 / 海陵区')
const component = load(script, {
  vue: Vue,'@/composables/useFillPage':{useFillPage(){}}, 'vue-router': {}, 'element-plus':{ElTooltip:{}}, '@element-plus/icons-vue':{},
  '@/components/FilterActions.vue': {},
  '@/components/RegionStepSelect.vue': {},
  '@/components/FilterDateRange.vue': {},
  '@/api/client':{isMockMode:()=>false}, '@/api/patrol':{getUavMediaSummary:async()=>({photoCount:6896,videoCount:12})},
  '@/utils/video-transcode':{prepareTranscodedVideo:async(media, signal, progress, force, options)=>{preparations.push({media,force});options.onSource(force?'transcoded':'original');return force?'http://video.test/compatible.mp4':'http://video.test/original.mp4'}},
  '@/api/metadata':{getMetadataOptions:async()=>[{code:'32',name:'江苏省',children:[{code:'3212',name:'泰州市',children:[{code:'321202',name:'海陵区'}]}]}]}, '@/utils/region-path':regionUtil,
  '@/mocks/algorithm-catalog':load(readFileSync('src/mocks/algorithm-catalog.ts','utf8'),{}),
  '@/api/flight-review':{
    getFlightReviewResultPage:async query=>{
      resultCalls.push({...query})
      let items=planList.filter(plan=>!query.keyword || plan.name.toLowerCase().includes(query.keyword.toLowerCase()))
      if (query.droneSn) items=items.filter(plan=>Number(plan.id.slice(1)) % 2 === Number(query.droneSn.slice(-1)))
      return {records:items.slice((query.pageNum-1)*query.pageSize,query.pageNum*query.pageSize).map(plan=>({...plan,mediaFileCount:plan.id==='p0'?201:1,finishTime:taskList.find(task=>task.planId===plan.id).endTime})),total:items.length,pageSize:query.pageSize}
    },
    getFlightReviewTasks:async()=>({records:taskList,total:18,pageSize:200}),
    getFlightReviewPlanMedia:mediaRequest,
    getFlightPlanDevices:async ids=>Object.fromEntries(ids.map(id=>[id,[{droneSn:`drone${Number(id.slice(1)) % 2}`,droneName:`飞机${Number(id.slice(1)) % 2}`,droneType:'M4D',gatewaySn:'dock'}]])),
    recalculateFlightPlanRegion:async (id,deptId)=>{recalcCalls.push({id,deptId})},
    getFlightReviewPlanRegion:async()=>({regionCode:'321202',regionName:'海陵区'})
  }, '@/stores/user':{useUserStore:()=>user},
  '@/components/PhotoPreviewBar.vue': {},
  './SpotUploadDialog.vue':{}, './SharedVideoPlayer.vue':{}, './PhotoLocationControl.vue':{}
}).default
component.render = ()=>null
const app = renderer.createApp(component)
const vm = app.mount({})
const flush = async()=>{ for(let i=0;i<8;i++){await new Promise(resolve=>setImmediate(resolve));await Vue.nextTick()} }
await flush()
assert.deepEqual(vm.taskTypes.slice(0, 4), ['1', '2', '3', '4'])
assert.deepEqual(['1', '2', '3', '4', '0', ''].map(vm.taskTypeLabel), ['立即执行', '定时执行', '重复执行', '一键起飞', '类型 0', '--'])
vm.draftFilters.taskTypeFilter = '2'
vm.applyFilters()
await flush()
assert.equal(resultCalls.at(-1).type, '2', 'Type filter submits the unchanged backend code')
vm.resetFilters()
await flush()
assert.equal(vm.pageRows.length, 16, 'Server provides only the current page')
assert.equal(vm.pageRows[0].fileCount, 201, 'Uses mediaFileCount, not resultCount')
assert.equal(calls.length, 0, 'No per-plan media count requests')
assert.equal(resultCalls[0].pageSize, 16)
assert.equal('waylineType' in resultCalls[0], false, '飞行结果不按航线筛选')
vm.draftFilters.planKeyword = 'Plan 1'
await flush()
assert.equal(vm.pageRows.length, 16, 'Draft filters do not query')
vm.draftFilters.regionFilter = '32'
const beforeRegionQuery = resultCalls.length
vm.applyFilters()
await flush()
assert.equal(resultCalls.length, beforeRegionQuery, 'A province cannot be submitted as an exact county match')
vm.draftFilters.regionFilter = '321202'
vm.applyFilters()
await flush()
assert.equal(resultCalls.at(-1).regionCode, '321202', 'A county is submitted as the exact region code')
vm.draftFilters.regionFilter = ''
vm.applyFilters()
await flush()
assert.equal(resultCalls.at(-1).keyword, 'Plan 1')
assert.equal(vm.pageRows.length, 9)
vm.resetFilters()
await flush()
vm.currentPage = 2
await flush()
assert.equal(resultCalls.at(-1).pageNum, 2)
assert.equal(vm.pageRows.length, 2)
vm.currentPage = 1
await flush()
await vm.openDetail(vm.pageRows[0])
await flush()
assert.equal(calls.length,1,'Opening a large plan only reads page one')
assert.equal(calls[0].planId,'p0')
assert.equal(calls[0].deptId,'dept-a')
assert.equal(calls[0].mediaType,'PHOTO')
assert.equal(calls[0].pageSize,vm.detailSize)
assert.equal(vm.detailTotal,26369)
assert.equal(vm.detailMedia.length,vm.detailSize)
await vm.loadDetailPage(200)
assert.deepEqual(calls.map(c=>c.pageNum),[1,200],'Jump skips intermediate pages')
assert.equal(vm.previewOrdinal,199*vm.detailSize+1)
vm.switchDetailMedia(-1)
await flush()
assert.equal(vm.previewOrdinal,199*vm.detailSize)
assert.equal(vm.detailPage,199)
await vm.loadDetailPage(1)
assert.equal(calls.length,3,'Previously visited page is cached')
vm.switchDetailMedia(-1)
await flush()
assert.equal(vm.previewOrdinal,26369,'Wrap to last file on partial page')
let release
holdPage=new Promise(resolve=>{release=resolve})
const pending=vm.loadDetailPage(12)
const signal=calls.at(-1).signal
vm.closeDetail()
assert(signal.aborted)
release()
await pending
assert.equal(vm.detailMedia.length,0,'Late response ignored after close')
await vm.openDetail(vm.pageRows[0])
vm.changeDetailType('VIDEO')
await flush()
assert.equal(calls.at(-1).mediaType,'VIDEO')
assert.equal(vm.previewVideoUrl,'http://video.test/original.mp4')
vm.markPreviewFailed('video'); await flush()
assert.equal(vm.previewVideoUrl,'http://video.test/compatible.mp4')
assert.deepEqual(preparations.map(call=>!!call.force),[false,true])
vm.markPreviewFailed('video'); await flush()
assert.equal(preparations.length,2,'Review player also falls back only once')
assert.equal(vm.previewState,'error')
vm.closeDetail()
const beforeMixed = calls.length
mixedPage = (page, pageSize) => ({
  total: 39, pageSize,
  records: Array.from({length: Math.min(pageSize, 39 - (page - 1) * pageSize)}, (_, i) => {
    const n = (page - 1) * pageSize + i
    const ext = n < 16 ? ['MRK','NAV','OBS','RTK'][n % 4] : 'jpeg'
    return { id: String(n), taskId: 't0', type: ext === 'jpeg' ? '1' : '0',
      fileName: 'DJI_' + n + '.' + ext, originalUrl: 'https://test.invalid/' + n }
  }),
})
await vm.openDetail(vm.pageRows[0])
await flush()
assert.equal(vm.detailError, '')
assert.equal(vm.detailMedia.length, 10)
assert.equal(vm.previewMedia.fileName, 'DJI_16.jpeg')
assert.equal(vm.previewImageUrl, 'https://test.invalid/16')
assert.equal(vm.detailTotal, 23)
assert.deepEqual(calls.slice(beforeMixed).map(c=>c.pageNum),[1,2,3])
const ids = () => vm.detailMedia.map(item=>Number(item.id))
const first = ids()
await vm.loadDetailPage(2)
assert.equal(vm.detailMedia.length,10)
const second = ids()
vm.switchDetailMedia(-1)
await flush()
assert.equal(vm.previewMedia.fileName, 'DJI_25.jpeg')
assert.equal(vm.previewOrdinal,10)
vm.switchDetailMedia(1)
await flush()
assert.equal(vm.previewMedia.fileName, 'DJI_26.jpeg')
await vm.loadDetailPage(3)
assert.deepEqual([...first,...second,...ids()],Array.from({length:23},(_,i)=>16+i))
assert.equal(calls.length, beforeMixed + 4, 'Reuses source pages')
await vm.loadDetailPage(2, 0, 7)
assert.equal(vm.previewMedia.fileName, 'DJI_23.jpeg')
vm.closeDetail()
// 连续辅助文件不能触发全量扫描。继续查找应从已检查的位置恢复。
const beforeLong = calls.length
mixedPage = (page, pageSize) => ({
  total: 26000, pageSize,
  records: Array.from({length: pageSize}, (_, i) => ({
    id: String((page - 1) * pageSize + i), taskId: 't0', type: '0',
    fileName: page <= 8 ? 'aux.MRK' : 'image.jpeg', originalUrl: 'https://test.invalid/image',
  })),
})
await vm.openDetail(vm.pageRows[0])
assert.match(vm.detailError, /继续查找/)
assert.equal(calls.length, beforeLong + 8)
await vm.loadDetailPage(1)
assert.equal(calls.at(-1).pageNum, 9)
assert.equal(vm.detailMedia.length, vm.detailSize)
assert.equal(vm.detailError, '')
vm.closeDetail()
vm.draftFilters.resultTypeFilter = 'image'
vm.applyFilters()
await flush()
assert.equal(resultCalls.at(-1).mediaType, 'photo')
user.activeDeptId = 'dept-b'
await flush()
assert.equal(resultCalls.at(-1).deptId, 'dept-b')
assert.equal(vm.detailMedia.length, 0, 'Changing department clears preview data')
app.unmount()
console.log('Flight review server pagination and preview tests passed')


