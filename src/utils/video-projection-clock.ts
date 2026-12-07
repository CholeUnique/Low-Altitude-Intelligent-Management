export const PROJECTION_FPS=10
/** VOD may start at a nonzero media timestamp (MP4 edit lists). SRT cues are
 * relative to the start of the recording, not that container offset.
 */
export function projectionMediaOrigin(video:HTMLVideoElement):number|undefined{
  try{const start=video.seekable?.length?video.seekable.start(0):undefined;return start!==undefined&&Number.isFinite(start)&&start>=0?start:undefined}catch{return}
}

/** Capture the frame presented by the decoder, not an independently advancing
 * playback clock. A single callback commits pixels and pose together.
 */
export function bindProjectionFrameClock(video:HTMLVideoElement,capture:(mediaTime:number)=>void,invalidate:()=>void,fps=PROJECTION_FPS){
  let disposed=false,videoFrame:number|undefined,animation:number|undefined
  let lastWall=-Infinity,lastCaptured=-Infinity,lastPresented:number|undefined,force=true
  const decoded=typeof video.requestVideoFrameCallback==='function'
  function commit(now:number,mediaTime:number){
    if(disposed||video.seeking||video.readyState<2||!Number.isFinite(mediaTime))return
    lastPresented=mediaTime
    if(force||video.paused||mediaTime<lastCaptured||now-lastWall>=1000/fps-.5){
      capture(mediaTime);lastWall=now;lastCaptured=mediaTime;force=false
    }
  }
  function schedule(){
    if(disposed)return
    if(decoded){
      if(videoFrame===undefined)videoFrame=video.requestVideoFrameCallback((now,metadata)=>{videoFrame=undefined;lastPresented=metadata.mediaTime;commit(now,metadata.mediaTime);schedule()})
    }else if(animation===undefined&&!video.paused&&!video.ended){
      animation=requestAnimationFrame(now=>{animation=undefined;commit(now,video.currentTime);schedule()})
    }
  }
  function refresh(){
    force=true
    if(!decoded&&!video.seeking&&video.readyState>=2)commit(performance.now(),video.currentTime)
    schedule()
  }
  function pause(){
    if(animation!==undefined){cancelAnimationFrame(animation);animation=undefined}
    force=true
    if(decoded&&lastPresented!==undefined&&!video.seeking)commit(performance.now(),lastPresented)
    else if(!decoded)refresh()
    schedule()
  }
  function seeking(){force=true;lastPresented=undefined;invalidate();schedule()}
  function seeked(){
    force=true
    // A paused seek may present its sole target frame before `seeked`, while
    // seeking was still true. No further rVFC need arrive until playback resumes.
    // `seeked` + HAVE_CURRENT_DATA means drawImage now contains that decoded
    // target, never the old frame captured during `seeking`.
    if(video.paused&&!video.seeking&&video.readyState>=2){
      const target=lastPresented!==undefined&&Math.abs(lastPresented-video.currentTime)<.1?lastPresented:video.currentTime
      commit(performance.now(),target)
    }
    refresh()
  }
  const events={play:refresh,playing:refresh,pause,ended:pause,seeking,seeked,loadeddata:refresh,loadedmetadata:refresh,ratechange:refresh,emptied:seeking}
  for(const [event,handler] of Object.entries(events))video.addEventListener(event,handler)
  refresh()
  return ()=>{
    disposed=true
    if(videoFrame!==undefined)video.cancelVideoFrameCallback(videoFrame)
    if(animation!==undefined)cancelAnimationFrame(animation)
    for(const [event,handler] of Object.entries(events))video.removeEventListener(event,handler)
  }
}
