import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

// 仅扫描源码和明确列出的配置；不读取 .env、运行缓存或依赖源码。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const walk = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(item =>
  item.isDirectory() ? walk(`${dir}/${item.name}`) : [`${dir}/${item.name}`])
const files = walk('src').filter(file => /\.(ts|vue|scss|css)$/.test(file)).sort()
const sources = files.map(file => {
  const original = read(file)
  const source = file.endsWith('.vue') ? [...original.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n') : original
  return { file, original, source, ast: ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS) }
})
const compact = value => value.replace(/\s+/g, ' ').trim()
const code = value => `\`${compact(value).replace(/\|/g, '&#124;').replace(/`/g, '&#96;')}\``
const link = (file, label = file) => `[${label}](../${file})`
const apiSources = sources.filter(s => s.file.startsWith('src/api/'))
const apiRows = []
const importers = (file, symbol) => {
  const matches = []
  for (const src of sources) {
    if (src.file === file) continue
    for (const statement of src.ast.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue
      const spec = statement.moduleSpecifier.text
      const resolved = spec.startsWith('@/') ? `src/${spec.slice(2)}` : spec.startsWith('.') ? path.posix.normalize(`${path.posix.dirname(src.file)}/${spec}`) : ''
      if (resolved !== file.replace(/\.ts$/, '')) continue
      const bindings = statement.importClause?.namedBindings
      if (bindings && ts.isNamespaceImport(bindings)) matches.push(`${src.file}（命名空间引用，未证明此符号被调用）`)
      else if (bindings && ts.isNamedImports(bindings) && bindings.elements.some(e => (e.propertyName || e.name).text === symbol)) matches.push(src.file)
    }
  }
  return [...new Set(matches)]
}
const requests = new Set(['apiClient.get','apiClient.post','apiClient.put','apiClient.patch','apiClient.delete','spatialPost','fetch'])
for (const src of sources.filter(s => /\.(ts|vue)$/.test(s.file))) {
  const constants = new Map()
  const units = []
  for (const stmt of src.ast.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.body && stmt.name) units.push({ node: stmt, name: stmt.name.text, exported: stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) })
    if (ts.isVariableStatement(stmt)) for (const dec of stmt.declarationList.declarations) {
      if (dec.initializer && ts.isStringLiteral(dec.initializer)) constants.set(dec.name.getText(src.ast), dec.initializer.text)
      if (dec.initializer && (ts.isArrowFunction(dec.initializer) || ts.isFunctionExpression(dec.initializer))) units.push({ node: dec.initializer, name: dec.name.getText(src.ast), exported: stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) })
    }
  }
  const formatEndpoint = node => {
    if (!node) return '无地址参数'
    if (ts.isStringLiteral(node)) return node.text
    if (ts.isIdentifier(node) && constants.has(node.text)) return constants.get(node.text)
    let value = node.getText(src.ast)
    for (const [key, literal] of constants) value = value.replaceAll('${' + key + '}', literal)
    return value
  }
  const rows = []
  for (const unit of units) {
    const visit = node => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(src.ast)
        // read 是 business-statistics.ts 内明确代理 apiClient.post 的局部函数。
        if (requests.has(callee) || (src.file.endsWith('business-statistics.ts') && callee === 'read')) {
          const method = callee === 'fetch' ? 'FETCH（选项见源码）' : callee.startsWith('apiClient.') ? callee.split('.')[1].toUpperCase() : 'POST'
          rows.push({ unit, method, endpoint: formatEndpoint(node.arguments[0]), payload: node.arguments[1]?.getText(src.ast) || '无', response: node.typeArguments?.at(-1)?.getText(src.ast) || unit.node.type?.getText(src.ast) || '未显式声明，见响应转换', options: node.arguments[2]?.getText(src.ast) || '' })
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(unit.node.body)
  }
  if (!rows.length) continue
  apiRows.push(`## ${path.basename(src.file, '.ts')}\n\n源码：${link(src.file)}。仅为静态请求点；导入证据不是调用成功证据。\n\n| 请求函数/封装 | 方法与地址表达式 | 参数来源（函数签名） | 请求体/选项表达式 | 响应类型线索 | 直接导入方/状态 |\n| --- | --- | --- | --- | --- | --- |`)
  for (const row of rows) {
    const { unit } = row
    const users = unit.exported ? importers(src.file, unit.name) : []
    const uses = users.length ? users.map(file => file.includes('（') ? code(file) : link(file)).join('<br>') : unit.exported ? '未发现直接命名导入；需检查别名、封装与运行分支' : '内部函数；在同文件追踪上层导出'
    apiRows.push(`| ${code(unit.name)}${unit.exported ? '' : '（内部）'} | ${code(row.method)} ${code(row.endpoint)} | ${code(unit.node.parameters.map(p => p.getText(src.ast)).join(', ') || '无')} | ${code(row.payload)}${row.options ? '<br>选项 ' + code(row.options) : ''} | ${code(row.response)} | ${uses} |`)
  }
  apiRows.push('')
}
const check = process.argv.includes('--check')
function write(file, content) {
  if (check) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) {
      console.error(`${path.basename(file)} 已过期，请运行 refresh-index.mjs`)
      process.exitCode = 1
    }
  } else fs.writeFileSync(file, content)
}
const pkg = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))
const dependencyRows = []
for (const [name, range] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
  const usage = sources.filter(src => new RegExp(`(?:from\\s*|import\\s*\\(?|require\\s*\\()\\s*['\"]${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:['\"/])`).test(src.original)).map(s => s.file)
  const configUsage = ['vite.config.ts','tsconfig.app.json','tsconfig.node.json','package.json'].filter(file => read(file).includes(name))
  dependencyRows.push(`| ${code(name)} | ${code(range)} | ${code(lock.packages?.[`node_modules/${name}`]?.version || '锁文件未找到')} | ${usage.length ? usage.slice(0,4).map(f => link(f)).join('<br>') + (usage.length > 4 ? `<br>另 ${usage.length - 4} 处源码导入命中` : '') : '未检出直接源码导入；类型/构建工具另见配置'} | ${configUsage.map(f => link(f)).join('、')} |`)
}
const counts = ['views','api','stores','composables','workspace/config','workspace-components','components','utils','workers'].map(dir => `| ${code(`src/${dir}/`)} | ${files.filter(f => f.startsWith(`src/${dir}/`)).length} |`).join('\n')
const scriptRows = Object.entries(pkg.scripts).map(([key,value]) => `| ${code(`npm run ${key}`)} | ${code(value)} |`).join('\n')
write(path.join(root,'project-knowledge/api-reference.md'), `# 源码请求点索引\n\n由 [refresh-index.mjs](scripts/refresh-index.mjs) 从当前工作区生成；手工解读在 [接口总览](api-catalog.md) 和模块文档。\n\n范围：扫描 src 下 TS/Vue 顶层函数与函数变量中的 apiClient、spatialPost、fetch 请求点（含嵌套回调），覆盖 API 目录和可识别的外部媒体/GIS请求；顶层非函数初始化或其他别名客户端可能遗漏。business-statistics 的 read 包装单列。函数签名保留前端类型，不构成后端 schema。GET第二参数是Axios配置，POST第二/第三参数分别是请求体/配置，fetch第二参数为RequestInit；表中保留原表达式以供核查。动态变量、返回转换、Mock 条件和 catch 仍需核对源码。未展示无直接传输请求的聚合函数及全部跨层调用；地址中的模板表达式不是实际 URL。默认 apiClient 地址前缀为 /api；fetch 和外部 URL 不适用该前缀。HTTP 错误默认透传，全局业务/401 处理见接口总览；此表不能证明每个页面异常分支已审计。\n\n${apiRows.join('\n')}\n`)
write(path.join(root,'project-knowledge/source-inventory.md'), `# 源码静态索引\n\n由 [refresh-index.mjs](scripts/refresh-index.mjs) 生成，不读取环境值，不执行项目业务。人工语义覆盖见 [README](README.md)。\n\n## 扫描范围\n\n共 ${files.length} 个 src 下 ts/vue/scss/css 文件，API 目录 ${apiSources.length} 个 TS 文件；辅助索引不表示全部逐行阅读。\n\n| 范围 | 扫描文件数 |\n| --- | --- |\n${counts}\n\n## 直接依赖：声明与解析版本\n\npackage.json 为声明范围，package-lock.json 为根安装位置解析版本；可再生成，升级后须同时更新技术栈解释。只检测静态文本导入，未命中不代表未通过类型、插件或传递依赖使用。package.json 命中只证明声明/脚本，不证明业务使用。选型历史未记录。\n\n| 依赖 | 声明范围 | 根解析版本 | src 导入证据（最多四项） | 配置/声明命中 |\n| --- | --- | --- | --- | --- |\n${dependencyRows.join('\n')}\n\n## npm 命令原文\n\n发现命令不代表本次已执行。只在用户明确要求时运行 build。smoke:api 需要外部凭据，可能调用生成分享码等服务端操作，运行前阅读脚本。\n\n| 命令 | package.json 脚本 |\n| --- | --- |\n${scriptRows}\n\n## API 文件覆盖\n\n请求点见 [api-reference](api-reference.md)；无直接请求点的聚合/辅助文件也列于此。\n\n${apiSources.map(s => `- ${link(s.file)}`).join('\n')}\n`)
console.log(`${check ? '已核对' : '已生成'} api-reference.md 与 source-inventory.md；扫描 ${files.length} 个源码文件、${apiSources.length} 个 API 文件。`)
