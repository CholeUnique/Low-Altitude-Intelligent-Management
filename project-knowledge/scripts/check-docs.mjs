import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const walk = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`])
const documents = [...walk('project-knowledge').filter(f => f.endsWith('.md')), 'AGENTS.md', 'README.md', 'docs/project-handover.md', '.cursor/rules/project-knowledge.mdc', '.agents/skills/project-context/SKILL.md', '.agents/skills/project-development/SKILL.md']
const errors = []
let links = 0, paths = 0, symbols = 0
const anchor = value => value.toLowerCase().replace(/<[^>]*>/g, '').replace(/[`*_]/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')
const headings = text => {
  const seen = new Map(), ids = new Set()
  for (const line of text.split(/\r?\n/)) {
    const match = /^#{1,6}\s+(.+)$/.exec(line)
    if (!match) continue
    const base = anchor(match[1]), count = seen.get(base) || 0
    ids.add(count ? `${base}-${count}` : base); seen.set(base,count + 1)
  }
  return ids
}
const sourceFiles = [...walk('src'), ...walk('scripts'), ...walk('project-knowledge/scripts')]
const basenames = new Set(sourceFiles.map(f => path.posix.basename(f)))
for (const file of documents) {
  if (!fs.existsSync(path.join(root,file))) { errors.push(`${file}: 文件缺失`); continue }
  const text = read(file)
  for (const match of text.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
    const target = match[1].replace(/^<|>$/g, '')
    if (/^(?:https?:|mailto:)/.test(target)) continue // 不请求外部资料或保护接口。
    const [name, fragment] = target.split('#')
    const resolved = name ? path.resolve(root,path.dirname(file),decodeURIComponent(name)) : path.join(root,file)
    if (!fs.existsSync(resolved)) errors.push(`${file}: 无效链接 ${target}`)
    else if (fragment && /\.(md|mdc)$/.test(resolved) && !headings(fs.readFileSync(resolved,'utf8')).has(decodeURIComponent(fragment))) errors.push(`${file}: 无效锚点 ${target}`)
    links++
  }
  // 检查内联代码中的明确文件路径；目录/通配符/示意变量不在此项断言。
  for (const match of text.matchAll(/`([^`\n]+)`/g)) {
    const value = match[1]
    for (const reference of value.matchAll(/\b((?:src|docs|scripts|project-knowledge)\/[\w./-]+\.(?:vue|ts|mjs|md|scss|json|css))\b/g)) {
      if (!fs.existsSync(path.join(root,reference[1]))) errors.push(`${file}: 无效源码路径 ${reference[1]}`)
      paths++
    }
    if (/^[A-Za-z][\w-]*\.(?:vue|ts|mjs)$/.test(value) && !basenames.has(value) && !['vite.config.ts','tsconfig.app.json'].includes(value)) errors.push(`${file}: 未发现源码文件名 ${value}`)
  }
}
const index = read('project-knowledge/README.md')
for (const file of walk('project-knowledge/modules').filter(f => f.endsWith('.md'))) if (!index.includes(`modules/${path.basename(file)}`)) errors.push(`README未索引模块: ${file}`)
const inventory = read('project-knowledge/source-inventory.md')
for (const file of walk('src/api').filter(f => f.endsWith('.ts'))) if (!inventory.includes(`(${`../${file}`})`)) errors.push(`API文件未索引: ${file}`)

const routeText = read('src/router/index.ts'), routeDoc = read('project-knowledge/routes-and-navigation.md').replaceAll('\\|','|')
const routeAst = ts.createSourceFile('router.ts',routeText,ts.ScriptTarget.Latest,true)
let routeCount=0
const routeVisitor = node => {
  if (ts.isPropertyAssignment(node) && node.name.getText(routeAst) === 'path' && ts.isStringLiteral(node.initializer)) {
    routeCount++
    if (!routeDoc.includes(`\`${node.initializer.text}\``)) errors.push(`未记录静态路由: ${node.initializer.text}`)
  }
  ts.forEachChild(node,routeVisitor)
}
routeVisitor(routeAst)

let currentApiSource = ''
for (const line of read('project-knowledge/api-reference.md').split(/\r?\n/)) {
  const source = /源码：\[([^\]]+)\]/.exec(line)
  if (source) currentApiSource = read(source[1])
  const row = /^\| `([\w]+)`(?:（内部）)? \|/.exec(line)
  if (row) { if (!new RegExp(`\\b${row[1]}\\b`).test(currentApiSource)) errors.push(`请求函数符号失效: ${row[1]}`); symbols++ }
}
for (const name of ['project-context','project-development']) {
  const text = read(`.agents/skills/${name}/SKILL.md`)
  const frontmatter = /^---\r?\nname: ([\w-]+)\r?\ndescription: ([^\r\n]+)\r?\n---/.exec(text)
  if (!frontmatter || frontmatter[1] !== name || !frontmatter[2].trim()) errors.push(`Skill基础frontmatter无效: ${name}`)
  if (!read('AGENTS.md').includes(`.agents/skills/${name}/SKILL.md`)) errors.push(`根规则未引用Skill: ${name}`)
}
try { execFileSync(process.execPath,['project-knowledge/scripts/refresh-index.mjs','--check'],{cwd:root,stdio:'pipe'}) }
catch (error) { errors.push(`生成索引已过期或生成器错误: ${error.stdout?.toString() || error.message}`) }
if (errors.length) { console.error(errors.join('\n')); process.exitCode=1 }
else console.log(`文档静态检查通过：${documents.length} 份文档、${links} 个本地链接、${paths} 个显式源码路径、${routeCount} 条路由声明、${symbols} 条请求符号；模块/API覆盖和Skill引用完整。未验证外部链接、业务语义、现网契约或AI实际阅读。`)
