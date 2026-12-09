import type { BusinessStatisticsQuery, BusinessTrendItem, BusinessStatisticsResults, BusinessDashboardStatistics } from '@/api/business-statistics'
import type { GovernanceTask } from '@/api/governance-task'

export interface TaskOverviewFilters { deptId:string; sceneCode?:string; sceneCodes?:string[]; range:string[] }
export function overviewStatisticsQuery(filters:TaskOverviewFilters):BusinessStatisticsQuery {
  if(!filters.deptId)throw new Error('请选择统计部门。')
  const [start,end]=filters.range
  const validDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(`${value}T00:00:00Z`))&&new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value
  if(filters.range.length&&(!start||!end||!validDate(start)||!validDate(end)||start>end))throw new Error('请选择有效的起止日期。')
  return {deptId:filters.deptId,...(filters.sceneCode?{sceneCode:filters.sceneCode}:{}),...(start&&end?{startTime:`${start}T00:00:00`,endTime:`${end}T23:59:59`}:{}),days:7}
}

/** The API accepts one scene per request; never send an undocumented comma-separated scene code. */
export function overviewStatisticsQueries(filters:TaskOverviewFilters):BusinessStatisticsQuery[] {
  const base=overviewStatisticsQuery(filters)
  const codes=[...new Set((filters.sceneCodes || (filters.sceneCode?[filters.sceneCode]:[])).filter(Boolean))]
  return codes.length?codes.map(sceneCode=>({...base,sceneCode})):[base]
}

export function overviewPresetRange(months:number, now=new Date()):string[] {
  const end=new Date(now.getFullYear(),now.getMonth(),now.getDate())
  const start=new Date(end);start.setDate(1);start.setMonth(start.getMonth()-months)
  start.setDate(Math.min(end.getDate(),new Date(start.getFullYear(),start.getMonth()+1,0).getDate()))
  const date=(value:Date)=>`${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`
  return [date(start),date(end)]
}

/** Each selected scene is disjoint. A failed slice invalidates that metric rather than displaying a partial total. */
export function mergeOverviewStatistics(groups:BusinessStatisticsResults[]):Partial<BusinessDashboardStatistics> {
  const result:Partial<BusinessDashboardStatistics>={}
  if(groups.every(group=>group.taskSummary.status==='fulfilled')) {
    const values=groups.map(group=>(group.taskSummary as PromiseFulfilledResult<BusinessDashboardStatistics['taskSummary']>).value)
    const total:BusinessDashboardStatistics['taskSummary']={total:0,pending:0,executing:0,pendingVerify:0,failed:0,canceled:0,finished:0}
    for(const value of values)for(const key of Object.keys(total) as Array<keyof typeof total>)total[key]+=Number(value[key]||0)
    result.taskSummary=total
  }
  if(groups.every(group=>group.sceneStats.status==='fulfilled')) {
    const scenes=new Map<string,BusinessDashboardStatistics['sceneStats'][number]>()
    groups.forEach(group=>{if(group.sceneStats.status==='fulfilled')group.sceneStats.value.forEach(scene=>scenes.set(scene.sceneCode,scene))})
    result.sceneStats=[...scenes.values()]
  }
  if(groups.every(group=>group.trend.status==='fulfilled')) {
    const dates=new Map<string,BusinessTrendItem>()
    groups.forEach(group=>{if(group.trend.status==='fulfilled')group.trend.value.items.forEach(item=>{const total=dates.get(item.date)||{date:item.date,taskCount:0,abnormalCount:0};total.taskCount+=item.taskCount;total.abnormalCount+=item.abnormalCount;dates.set(item.date,total)})})
    result.trend={days:7,items:[...dates.values()].sort((a,b)=>a.date.localeCompare(b.date))}
  }
  return result
}

/** Statistics and task-page both filter planStartTime, not createTime. Custom
 * periods are drawn from their complete task result; never relabel the API's
 * fixed "last N days" series as an arbitrary historical period. */
export function overviewTrend(tasks:GovernanceTask[],items:BusinessTrendItem[],range:string[]):Array<{date:string;taskCount:number;abnormalCount?:number}>{
  const [start,end]=range
  if(!start||!end){
    const counts=new Map<string,number>()
    for(const task of tasks){const date=task.createTime?.slice(0,10);if(date)counts.set(date,(counts.get(date)||0)+1)}
    return items.map(item=>({...item,taskCount:counts.get(item.date.slice(0,10))||0}))
  }
  const first=new Date(`${start}T00:00:00Z`),last=new Date(`${end}T00:00:00Z`)
  if(!Number.isFinite(first.getTime())||!Number.isFinite(last.getTime())||first>last)return []
  const monthly=(last.getTime()-first.getTime())/86400000>=90
  const counts=new Map<string,number>()
  for(const task of tasks){const date=task.planStartTime?.slice(0,10);if(!date||date<start||date>end)continue;const key=monthly?date.slice(0,7):date;counts.set(key,(counts.get(key)||0)+1)}
  const result:Array<{date:string;taskCount:number}>=[]
  if(monthly)first.setUTCDate(1)
  for(const date=new Date(first);date<=last;monthly?date.setUTCMonth(date.getUTCMonth()+1):date.setUTCDate(date.getUTCDate()+1)){
    const key=date.toISOString().slice(0,monthly?7:10);result.push({date:key,taskCount:counts.get(key)||0})
  }
  return result
}
