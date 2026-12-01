/** Resize a comparison row while retaining room for the form below it. */
export function beginPanelResize(event:PointerEvent, panel:HTMLElement|undefined):()=>void {
  if(!panel||event.button!==0||!panel.parentElement)return ()=>{}
  event.preventDefault()
  const parent=panel.parentElement,style=getComputedStyle(parent),initial=panel.getBoundingClientRect().height,startY=event.clientY
  const rows=style.display==='grid'?style.gridTemplateRows.split(' ').map(Number.parseFloat):[]
  const gap=Number.parseFloat(style.rowGap)||0
  let row=0,offset=panel.getBoundingClientRect().top-parent.getBoundingClientRect().top-(Number.parseFloat(style.paddingTop)||0)
  while(row<rows.length-1&&offset>(rows[row]||0)+gap/2){offset-=(rows[row]||0)+gap;row++}
  const grid=rows.length>1&&rows.every(Number.isFinite)&&row<rows.length-1
  const lower=grid?rows[row+1]!:Math.max(160,parent.clientHeight-initial-gap)
  const maximum=Math.max(220,Math.min(initial+lower-140,window.innerHeight*.82))
  function apply(height:number){
    const value=Math.round(Math.max(220,Math.min(maximum,height)))
    if(grid){const next=[...rows];next[row]=value;next[row+1]=rows[row+1]!-(value-rows[row]!);parent.style.gridTemplateRows=next.map(size=>`${size}px`).join(' ')}
    else{
      Object.assign(panel!.style,{height:`${value}px`,minHeight:`${value}px`,flex:`0 0 ${value}px`})
      if(style.display==='flex')for(const sibling of Array.from(parent.children)){
        if(sibling!==panel&&sibling instanceof HTMLElement&&sibling.matches('.land-node-card,.ng-form-panel,.ng-form'))Object.assign(sibling.style,{flex:'1 1 140px',minHeight:'140px',overflow:'auto'})
      }
    }
  }
  function move(e:PointerEvent){if(e.pointerId===event.pointerId)apply(initial+e.clientY-startY)}
  function stop(){window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop)}
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',stop,{once:true});window.addEventListener('pointercancel',stop,{once:true})
  return stop
}
