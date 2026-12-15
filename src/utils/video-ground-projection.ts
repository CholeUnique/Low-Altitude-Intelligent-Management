import { inspectSrt, srtField } from './srt-inspector'
import { interpolatedTelemetryAtTime, type VideoTelemetryPoint } from './video-telemetry'

export interface ProjectionPoint extends VideoTelemetryPoint {
  aircraftYaw?: number
  yaw?: number
  pitch?: number
  roll?: number
  horizontalFov?: number
  equivalentFocalMm?: number
  digitalZoom?: number
}
export interface ProjectionCalibration {
  horizontalFov?: number
  /** Explicit flat-ground approximation: takeoff point height above the chosen ground plane. */
  takeoffHeight?: number
  flatGround: boolean
  scale?:number
  yawOffset?:number
  eastOffset?:number
  northOffset?:number
}
export function parseProjectionSrt(text: string): ProjectionPoint[] {
  const number = (record: Parameters<typeof srtField>[0], aliases: string) => {
    const value = srtField(record, aliases)
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s*(?:deg|°|m))?$/i.test(value) ? Number.parseFloat(value) : undefined
  }
  return inspectSrt(text).records.filter(record => record.point).map(record => ({ ...record.point!,
    // Camera orientation must not be substituted with aircraft attitude or course.
    yaw: number(record, 'gb_yaw|gimbal_yaw|camera_yaw'),
    aircraftYaw: number(record, 'drone_yaw|aircraft_yaw'),
    pitch: number(record, 'gb_pitch|gimbal_pitch|camera_pitch'),
    roll: number(record, 'gb_roll|gimbal_roll|camera_roll'),
    horizontalFov: number(record, 'hfov|h_fov|horizontal_fov'),
    // DJI decimal FrameCnt subtitles encode equivalent focal length in mm.
    // Do not interpret older integer-scaled focal_len formats (e.g. 240) as mm.
    equivalentFocalMm:number(record,'focal_len_35mm|equivalent_focal_length')??(/\bFrameCnt\s*:/i.test(record.text)&&/^\d+\.\d+$/.test(srtField(record,'focal_len'))&&number(record,'focal_len')!>0&&number(record,'focal_len')!<=200?number(record,'focal_len'):undefined),
    digitalZoom:number(record,'dzoom_ratio|digital_zoom_ratio'),
  })).sort((a,b) => a.start-b.start)
}
/** Approximate horizontal FOV on a 36 mm full-frame width; video crop may differ. */
export function projectionHorizontalFov(point:ProjectionPoint|undefined,calibration:ProjectionCalibration):number|undefined{
  if(calibration.horizontalFov!==undefined)return calibration.horizontalFov
  if(point?.horizontalFov!==undefined)return point.horizontalFov
  const focal=point?.equivalentFocalMm,zoom=point?.digitalZoom??1
  if(focal===undefined||!Number.isFinite(focal)||focal<=0||!Number.isFinite(zoom)||zoom<=0)return
  return 2*Math.atan(36/(2*focal*zoom))*180/Math.PI
}
export function projectionAtTime(points: ProjectionPoint[], time: number): ProjectionPoint | undefined {
  const position = interpolatedTelemetryAtTime(points, time) as ProjectionPoint | undefined
  if (!position) return
  // Locate the containing cue, never interpolate attitude across a GPS gap/jump.
  let low=0, high=points.length-1, index=-1
  while(low<=high){const mid=(low+high)>>>1;if(points[mid]!.start<=time){index=mid;low=mid+1}else high=mid-1}
  const first=points[index], next=points[index+1]
  if(!first || !next || position===first) return position
  const ratio=Math.max(0,Math.min(1,(time-first.start)/(next.start-first.start)))
  const angle=(a?:number,b?:number)=>a===undefined||b===undefined?a:a+(((b-a+540)%360)-180)*ratio
  return {...position,yaw:angle(first.yaw,next.yaw),aircraftYaw:angle(first.aircraftYaw,next.aircraftYaw),pitch:angle(first.pitch,next.pitch),roll:angle(first.roll,next.roll)}
}
/** Aircraft heading is independent of the gimbal. Without it, depict the GPS course.
 * A short symmetric window suppresses sub-metre GPS quantization; never bridge gaps.
 */
export function projectionFlightHeading(points:ProjectionPoint[],time:number):number|undefined{
  const current=projectionAtTime(points,time)
  if(!current)return
  if(current.aircraftYaw!==undefined&&Number.isFinite(current.aircraftYaw))return current.aircraftYaw
  return projectionCourseHeading(points,time)
}
/** Ground-track direction, independent of aircraft nose and camera yaw. */
export function projectionCourseHeading(points:ProjectionPoint[],time:number):number|undefined{
  if(!projectionAtTime(points,time))return
  const start=Math.max(points[0]!.start,time-.5),end=Math.min(points[points.length-1]!.end-1e-6,time+.5)
  const before=projectionAtTime(points,start),after=projectionAtTime(points,end)
  if(!before||!after||end<=start)return
  // Inspect only the nearby cues, rather than scanning a whole flight every frame.
  let low=0,high=points.length-1,index=0
  while(low<=high){const middle=(low+high)>>>1;if(points[middle]!.start<=start){index=middle;low=middle+1}else high=middle-1}
  for(let i=index;i+1<points.length&&points[i+1]!.start<=end;i++){
    const a=points[i]!,b=points[i+1]!,elapsed=b.start-a.start
    if(elapsed<=0||elapsed>2||b.start-a.end>.05)return
    if(Math.hypot((b.longitude-a.longitude)*Math.cos(a.latitude*Math.PI/180),b.latitude-a.latitude)*111320/elapsed>100)return
  }
  const radians=Math.PI/180,lat1=before.latitude*radians,lat2=after.latitude*radians,delta=(after.longitude-before.longitude)*radians
  const distance=Math.hypot(delta*Math.cos((lat1+lat2)/2),lat2-lat1)*6371000
  if(distance<.35||distance/(end-start)>100)return
  return Math.atan2(Math.sin(delta)*Math.cos(lat2),Math.cos(lat1)*Math.sin(lat2)-Math.sin(lat1)*Math.cos(lat2)*Math.cos(delta))/radians
}
/** Calibrate a fixed nose/view offset on steady flight. During playback both the
 * footprint and model then use the exact same current-frame yaw, without a second
 * GPS-course smoother postponing or anticipating a visible turn.
 */
export function projectionModelHeadingOffset(points:ProjectionPoint[]):number{
  if(points.length<2)return 0
  const offsets:number[]=[],angle=(value:number)=>((value+540)%360)-180
  for(let t=points[0]!.start+.5;t<points[points.length-1]!.end-.5;t+=.5){
    const point=projectionAtTime(points,t),before=projectionAtTime(points,t-.5),after=projectionAtTime(points,t+.5)
    if(point?.yaw===undefined||before?.yaw===undefined||after?.yaw===undefined||(point.pitch??0)>-75)continue
    if(Math.abs(angle(after.yaw-before.yaw))>3)continue
    const speed=Math.hypot((after.longitude-before.longitude)*Math.cos(point.latitude*Math.PI/180),after.latitude-before.latitude)*111320
    if(point.aircraftYaw===undefined&&speed<2)continue
    const heading=projectionFlightHeading(points,t),previousHeading=projectionFlightHeading(points,t-.25),nextHeading=projectionFlightHeading(points,t+.25)
    if(heading===undefined||previousHeading===undefined||nextHeading===undefined||Math.abs(angle(nextHeading-previousHeading))>5)continue
    offsets.push(angle(heading-point.yaw))
    if(offsets.length===8)break
  }
  if(!offsets.length)return 0
  const radians=Math.PI/180
  return Math.atan2(offsets.reduce((sum,value)=>sum+Math.sin(value*radians),0),offsets.reduce((sum,value)=>sum+Math.cos(value*radians),0))/radians
}
export function projectionMissing(point: ProjectionPoint | undefined, calibration: ProjectionCalibration): string[] {
  if(!point)return ['当前时刻的有效 GPS']
  const missing:string[]=[]
  if(point.yaw===undefined)missing.push('云台偏航角')
  if(point.pitch===undefined)missing.push('云台俯仰角')
  if(point.roll===undefined)missing.push('云台横滚角')
  const fov=projectionHorizontalFov(point,calibration)
  if(fov===undefined||!Number.isFinite(fov)||fov<=1||fov>=170)missing.push('相机水平视场角（1°～170°）')
  if(!calibration.flatGround)missing.push('地面高程／平地近似确认')
  if(point.relativeAltitude===undefined||!Number.isFinite(calibration.takeoffHeight??0)||point.relativeAltitude+(calibration.takeoffHeight??0)<=0)missing.push('有效离地高度')
  if(!Number.isFinite(calibration.scale??1)||(calibration.scale??1)<.25||(calibration.scale??1)>3||![calibration.yawOffset??0,calibration.eastOffset??0,calibration.northOffset??0].every(Number.isFinite))missing.push('有效的贴合校准参数')
  return missing
}
/** Camera rays intersect a user-confirmed horizontal ground plane; not orthorectification. */
export function videoGroundCorners(point: ProjectionPoint | undefined, aspect: number, calibration: ProjectionCalibration): Array<[number,number]> | undefined {
  if(projectionMissing(point,calibration).length||!point||!Number.isFinite(aspect)||aspect<=0)return
  const radians=Math.PI/180, yaw=(point.yaw!+(calibration.yawOffset??0))*radians,pitch=point.pitch!*radians,roll=point.roll!*radians
  const height=point.relativeAltitude!+(calibration.takeoffHeight??0)
  if(height>10000||Math.abs(point.latitude)>85||point.pitch! < -90||point.pitch! > 90)return
  const forward=[Math.sin(yaw)*Math.cos(pitch),Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)]
  const right=[Math.cos(yaw),-Math.sin(yaw),0],up=[-Math.sin(yaw)*Math.sin(pitch),-Math.cos(yaw)*Math.sin(pitch),Math.cos(pitch)]
  const horizontal=Math.tan(projectionHorizontalFov(point,calibration)!*radians/2),vertical=horizontal/aspect
  const corners:Array<[number,number]>=[]
  for(const [x,y] of [[-1,1],[1,1],[1,-1],[-1,-1]]){
    // DJI camera attitude uses NED / ZYX. Positive roll rotates image-right
    // toward camera-down; camera image-up is the negative body Z axis.
    const ray=forward.map((v,i)=>v+x!*horizontal*(right[i]!*Math.cos(roll)-up[i]!*Math.sin(roll))+y!*vertical*(up[i]!*Math.cos(roll)+right[i]!*Math.sin(roll)))
    if(ray[2]!>=-.02)return // A ray above/near the horizon has no stable ground intersection.
    const scale=-height/ray[2]!*(calibration.scale??1),east=ray[0]!*scale+(calibration.eastOffset??0),north=ray[1]!*scale+(calibration.northOffset??0)
    if(Math.hypot(east,north)>50000)return
    const longitude=point.longitude+east/(6378137*Math.cos(point.latitude*radians))/radians,latitude=point.latitude+north/6378137/radians
    if(Math.abs(longitude)>180||Math.abs(latitude)>85)return
    corners.push([longitude,latitude])
  }
  return corners
}
/** Flight-aligned rectangular display, not an oblique camera's physical footprint.
 * Validate the actual camera first so horizon/invalid telemetry never gets stamped
 * onto the ground. Heading is also used by the model in the same presented frame.
 */
export function videoRouteCorners(point:ProjectionPoint|undefined,aspect:number,calibration:ProjectionCalibration,heading:number|undefined):Array<[number,number]>|undefined{
  if(heading===undefined||!Number.isFinite(heading)||!videoGroundCorners(point,aspect,calibration))return
  return videoGroundCorners({...point!,yaw:heading,pitch:-90,roll:0},aspect,{...calibration,yawOffset:0})
}
export function videoTrackSegments(points: ProjectionPoint[]): Array<Array<[number,number]>> {
  const segments:Array<Array<[number,number]>>=[]
  let previous:ProjectionPoint|undefined
  for(const point of points){
    const elapsed=previous?point.start-previous.start:0
    const distance=previous?Math.hypot((point.longitude-previous.longitude)*Math.cos(point.latitude*Math.PI/180),point.latitude-previous.latitude)*111320:0
    if(!previous||elapsed<=0||elapsed>2||point.start-previous.end>.05||distance/elapsed>100)segments.push([])
    segments[segments.length-1]!.push([point.latitude,point.longitude]);previous=point
  }
  return segments.filter(segment=>segment.length>1)
}
