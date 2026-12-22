import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
import {renderToString} from '@vue/server-renderer'

const source=readFileSync('src/components/land-supervision/LandShpUploadDialog.vue','utf8').replace('</script>','defineExpose({dataset,submit,datasetImported,error,uncertain,deleteCandidate,removeDataset,busy});\n</script>')
const imports=[],events=[];let saved=[],fail=false
const deleted=[];let deleteFail=false
class ApiBusinessError extends Error{}
const deps={vue:Vue,'@/components/TopicImageFields.vue':{},'@/components/StatusConfirmDialog.vue':{default:Vue.defineComponent({props:['open'],emits:['cancel','confirm'],render:()=>null})},'@element-plus/icons-vue':{Upload:Vue.defineComponent({render:()=>null})},'@/stores/user':{useUserStore:()=>({currentUser:{id:'user'},activeDeptId:'2'})},'@/api/client':{ApiBusinessError},'@/api/land-shp-upload':{
  savedLandDatasets:async()=>({records:saved}),
  deleteLandDataset:async id=>{deleted.push(id);if(deleteFail)throw new Error('数据集删除失败')},
  importLandDataset:async(...args)=>{imports.push(args);if(fail)throw new ApiBusinessError('导入失败');saved=[{id:'10',topicCode:'FOREST_LAW_ENFORCE',datasetName:'范围',featureCount:1,hasTopicObjects:true}];return 1},
  verifyLandDatasetPlacement:async()=>{},
},'@/utils/geometry-location':{geometryLocation:()=>undefined},'@/utils/topic-upload':{},'@/utils/land-shp-coordinate':{},'@/components/TaskLocationPreview.vue':{},'@/types/land-supervision':{LAND_WARNING_SCENE:'ILLEGAL_LAND_EARLY_WARN'}}
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(compileScript(parse(source).descriptor,{id:'shp-dialog',inlineTemplate:true}).content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,name);return deps[name]},module,module.exports)
let state;const scope=Vue.effectScope()
const render=scope.run(()=>module.exports.default.setup(Vue.reactive({open:true,sceneCode:'FOREST_LAW_ENFORCE',purpose:'SCOPE'}),{expose:value=>state=value,emit:(...args)=>events.push(args)}))
async function html(){const context={};await renderToString(Vue.h({render}),context);return context.teleports?.body||''}
try{
  state.dataset.value={id:'10',datasetName:'范围',featureCount:1,hasTopicObjects:true}
  let output=await html()
  assert(output.includes('完成'));assert(!output.includes('导入当前专题'),'Imported topic objects without convertTime must not expose a dead import button')
  await state.submit();assert.equal(imports.length,0,'Do not import an existing topic object again')
  state.dataset.value={id:'10',datasetName:'范围',featureCount:1};state.error.value=''
  output=await html();assert(output.includes('type="submit"'));assert(output.includes('导入当前专题'))
  fail=true;await state.submit();assert.equal(state.uncertain.value,false,'Business failure allows retrying import, without reuploading')
  fail=false;await state.submit()
  assert.equal(imports.length,2);assert.equal(imports[1][2],'10');assert.equal(imports[1][4],'SCOPE')
  assert.equal(state.datasetImported.value,true);assert.equal(state.dataset.value.convertTime,undefined,'Do not invent a backend conversion timestamp')
  output=await html();assert(output.includes('完成'));assert(!output.includes('导入当前专题'))
  assert(events.some(e=>e[0]==='imported'&&e[1]===1),'Successful import refreshes the parent map/list')
  await state.submit();assert.equal(imports.length,2)
  state.dataset.value={id:'20',featureCount:1,importStateUnknown:true}
  await state.submit();assert.match(state.error.value,/状态尚未确认/);assert.equal(imports.length,2)
  // 删除数据集：先选中待删除项，确认后才调用删除接口；成功/失败都会收起确认状态，失败原因继续展示在上传窗口中。
  state.deleteCandidate.value={id:'10',datasetName:'范围',featureCount:1}
  assert.equal(deleted.length,0,'仅选中删除候选不应调用删除接口')
  await state.removeDataset();assert.deepEqual(deleted,['10']);assert.equal(state.deleteCandidate.value,undefined,'删除成功后关闭确认框');assert.equal(state.busy.value,false)
  deleteFail=true;state.deleteCandidate.value={id:'20',datasetName:'待删数据集',featureCount:1}
  await state.removeDataset();assert.match(state.error.value,/数据集删除失败/);assert.equal(state.deleteCandidate.value,undefined,'删除失败后关闭确认框');assert.equal(state.busy.value,false)
}finally{scope.stop()}
console.log('PASS: upload-dialog import/done exclusivity, no-convertTime success, explicit status, retry and duplicate prevention')
