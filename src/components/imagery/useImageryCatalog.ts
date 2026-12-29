import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { View, Hide, Picture, UploadFilled } from '@element-plus/icons-vue'
import { imageryApi, type Job } from '@/api/imagery'
import { availableFiles, publicationFlags, updateHistory, type PublicationEntry } from '@/utils/imagery-catalog'

export function useImageryCatalog(key:string,deptId?:string|number){
  const storageKey=key+':history'
  const history=shallowRef<PublicationEntry[]>([])
  const storageError=ref(false)
  function read(){
    try{
      const data=JSON.parse(localStorage.getItem(storageKey)||'[]')
      if(Array.isArray(data))history.value=data.filter(x=>x?.jobId!=null&&Array.isArray(x.sourceIds))
    }catch{storageError.value=true}
  }
  function write(items:PublicationEntry[]){
    history.value=items
    try{localStorage.setItem(storageKey,JSON.stringify(items))}catch{storageError.value=true}
  }
  function remember(job:Job,name:string,ids?:string[]){
    write(updateHistory(history.value,job,name,ids))
  }
  function deleted(id:string|number){
    write(history.value.map(item=>String(item.imageryId)===String(id)?{...item,deleted:true}:item))
  }
  function sync(event:StorageEvent){if(event.key===storageKey)read()}
  read()
  const flags=computed(()=>publicationFlags(history.value))
  const files=shallowRef<Set<string>>()
  const available=computed(()=>{
    if(!files.value)return undefined
    let count=0
    for(const id of files.value)if(!flags.value.has(id))count++
    return count
  })
  const counting=ref(false),all=ref<number>(),visible=ref<number>()
  const metrics=computed(()=>[
    {title:'影像总数',icon:Picture,value:all.value,unit:'幅'},
    {title:'展示中',icon:View,value:visible.value,unit:'幅',color:'is-green'},
    {title:'已隐藏',icon:Hide,value:all.value==null||visible.value==null||visible.value>all.value?undefined:all.value-visible.value,unit:'幅',color:'is-blue'},
    {title:'可发布建模成果',icon:UploadFilled,value:available.value,unit:'份',color:'is-orange',
      tip:'服务器可用 DOM 文件，扣除本机记录中已发布及发布中的文件。跨设备记录可能缺失。'},
  ])
  let stats:AbortController|undefined,sources:AbortController|undefined
  async function refreshCounts(){
    stats?.abort()
    const {signal}=stats=new AbortController()
    const count=async(status?:1)=>{
      const {total}=await imageryApi.page({deptId,status,pageNum:1,pageSize:1},signal)
      return Number.isFinite(Number(total))?Number(total):undefined
    }
    const values=await Promise.all([count().catch(()=>undefined),count(1).catch(()=>undefined)])
    if(!signal.aborted)[all.value,visible.value]=values
  }
  function refreshStats(){
    void refreshCounts()
    sources?.abort()
    const {signal}=sources=new AbortController()
    counting.value=true
    void availableFiles(imageryApi.sources,signal).then(ids=>{if(!signal.aborted)files.value=ids})
      .catch(()=>{if(!signal.aborted)files.value=undefined})
      .finally(()=>{if(!signal.aborted)counting.value=false})
  }
  onMounted(()=>{refreshStats();window.addEventListener('storage',sync)})
  onBeforeUnmount(()=>{stats?.abort();sources?.abort();window.removeEventListener('storage',sync)})
  return {history,remember,deleted,storageError,flags,available,metrics,counting,refreshCounts,refreshStats}
}
