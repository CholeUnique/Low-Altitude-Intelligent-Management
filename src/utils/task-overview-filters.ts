import type { BusinessStatisticsQuery, BusinessTrendItem } from '@/api/business-statistics'
import type { GovernanceTask } from '@/api/governance-task'

export interface TaskOverviewFilters { deptId:string; sceneCode:string; range:string[] }
export function overviewStatisticsQuery(filters:TaskOverviewFilters):BusinessStatisticsQuery {
  if(!filters.deptId)throw new Error('请选择统计部门。')
  const [start,end]=filters.range
  const validDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(`${value}T00:00:00Z`))&&new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value
  if(filters.range.length&&(!start||!end||!validDate(start)||!validDate(end)||start>end))throw new Error('请选择有效的起止日期。')
  return {deptId:filters.deptId,...(filters.sceneCode?{sceneCode:filters.sceneCode}:{}),...(start&&end?{startTime:`${start}T00:00:00`,endTime:`${end}T23:59:59`}:{}),days:7}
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
