import type { Layer } from 'leaflet'

/** Works with tiled imagery, image overlays and grouped services without changing their panes. */
export function styleMapOverlay(layer:Layer,opacity:number,order:number){
  const target=layer as Layer&{setOpacity?:(value:number)=>void;setZIndex?:(value:number)=>void;eachLayer?:(fn:(child:Layer)=>void)=>void}
  target.setOpacity?.(opacity);target.setZIndex?.(order)
  target.eachLayer?.(child=>styleMapOverlay(child,opacity,order))
}
