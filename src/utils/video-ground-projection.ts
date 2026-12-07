import { inspectSrt, srtField } from './srt-inspector'
import { interpolatedTelemetryAtTime, type VideoTelemetryPoint } from './video-telemetry'

export interface ProjectionPoint extends VideoTelemetryPoint {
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
  return {...position,yaw:angle(first.yaw,next.yaw),pitch:angle(first.pitch,next.pitch),roll:angle(first.roll,next.roll)}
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
