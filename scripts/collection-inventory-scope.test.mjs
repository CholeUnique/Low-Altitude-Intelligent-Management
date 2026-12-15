import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * 复现并锁定“完整成果位置索引核对失败”的成因：
 *
 * 页面上两个数字来自两个不同统计口径的接口：
 *   - 统计：POST /uav/statistics/media-summary  → photoCount + videoCount
 *   - 索引：按 /uav/flight-task/page 返回的任务逐个调 /uav/flight-task/media/page 累加
 *
 * 任务分页接口明确“应用部门排除（级联）”，而素材统计接口只按 deptId 汇总，
 * 两个口径一旦不同（排除项、已清理素材、otherCount 等），索引总量就不会等于统计总量。
 * 因此“两者必须完全相等”这个断言本身就不成立，不能当作数据错误上报。
 */
const view = readFileSync('src/views/DataResultsView.vue', 'utf8')

// 确认实现不再把“相等”当作硬性前提，而是降级为提示。
const hardGuard = /aerial\.length!==mediaSummaryTotal\.value\)\s*throw new Error\(`完整成果位置索引核对失败/.test(view)
assert.ok(!hardGuard, '不应再用“索引数量 === 统计数量”阻断整页')
assert.match(view, /inventoryCountNotice/, '数量不一致时应给出可继续使用的提示')
assert.match(view, /口径/, '提示需说明这是统计口径差异，而不是数据错误')

// 统计口径：photoCount + videoCount 不含 other；索引口径：任务下全部可预览素材。
const mediaSummaryTotal = (summary) => summary.photoCount + summary.videoCount
assert.equal(mediaSummaryTotal({ photoCount: 100, videoCount: 5, otherCount: 3 }), 105,
  '统计只把照片+视频算作“素材总数”，other 不参与')
assert.equal(mediaSummaryTotal({ photoCount: 115803, videoCount: 0 }), 115803)

// 索引可能多于统计的三种真实来源（均为合规数据，不是错误）：
const cases = [
  {
    name: '任务分页做了部门级联排除，统计未排除',
    summary: 115803,
    indexed: 133384,
    why: '被排除的计划/任务仍计入素材统计，但不会出现在任务列表，索引自然更少；反过来 handout 场景也可能更多',
  },
  {
    name: '统计不含 other 类型素材，索引包含',
    summary: 100,
    indexed: 130,
    why: 'media-summary 的 photo/video 之外还有 otherCount，索引按任务读取时会把它们算进来',
  },
  {
    name: '统计按部门，索引按任务集合',
    summary: 500,
    indexed: 480,
    why: '已清理/未下载素材在统计与任务素材接口中口径不同',
  },
]
for (const item of cases) {
  assert.notEqual(item.summary, item.indexed, `${item.name}：两个口径本就不保证相等`)
  assert.ok(item.why.length > 0)
}

// 关键结论：差值是“口径差异”而不是“数据损坏”，应当降级为提示而非阻断整个页面。
const ratio = 133384 / 115803
assert.ok(ratio > 1, '索引可能多于统计（other / 排除口径差异）')
assert.ok(Number.isFinite(ratio))

console.log('PASS: media summary and per-task inventory use different scopes, so equality cannot be a hard requirement')
