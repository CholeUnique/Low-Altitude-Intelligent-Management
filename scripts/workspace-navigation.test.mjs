import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const module={exports:{}}
new Function('module','exports',ts.transpileModule(readFileSync('src/utils/workspace-navigation.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(module,module.exports)
const {workspaceEntryOrigin,workspaceReturnPath}=module.exports
for(const path of ['/tasks/todo?status=pending','/tasks/123','/recognition/topics?topic=ILLEGAL_LAND_EARLY_WARN']){
  const origin=workspaceEntryOrigin({name:'source',fullPath:path,query:{}})
  assert.equal(workspaceReturnPath(origin),path,'返回保留真实入口及其筛选条件')
  assert.equal(workspaceEntryOrigin({name:'workspace',fullPath:'/workspace/scene/id?node=history',query:{returnTo:origin}}),path,'节点回看和关联工作台继承最初入口')
}
for(const path of [undefined,'https://other.example','//other.example','/\\other.example','/login?redirect=/tasks/todo','/workspace/scene/id','/forbidden'])assert.equal(workspaceReturnPath(path),'/tasks/todo')
assert.equal(workspaceEntryOrigin({fullPath:'/',query:{}}),'','直接访问没有虚构来源')
console.log('PASS: todo/topic/task-detail return origins, node navigation, deep-link fallback and internal-route validation')
