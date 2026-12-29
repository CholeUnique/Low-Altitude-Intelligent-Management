/** 建模成果的 tile.json 是 TMS 目录描述，和地图服务直接提供的 XYZ 模板不同。 */
export function isDomDescriptor(url:string){
  return /\/dom-tms\/tile\.json$/i.test(url.split(/[?#]/)[0]!)
}

export class DomPreviewError extends Error {}

interface DomDescriptor {
  tileMap?:{
    SRS?:string
    uri?:string
    minZoom?:number
    maxZoom?:number
    boundingBox?:Record<string,string|number>
    tileFormat?:{width?:string|number;height?:string|number}
  }
}

export function parseDomDescriptor(url:string,data:DomDescriptor){
  const map=data?.tileMap
  const uri=map?.uri?.replace(/^\.\//,'')
  if(!map||!uri||!/^\{z\}\/\{x\}\/\{-?y\}\.(png|jpe?g|webp)$/i.test(uri)
    || map.SRS?.toUpperCase()!=='EPSG:3857'||Number(map.tileFormat?.width)!==256||Number(map.tileFormat?.height)!==256)
    throw new DomPreviewError('来源瓦片格式不受支持，请检查 tile.json 配置')
  const min=Number(map.minZoom),max=Number(map.maxZoom)
  const box=map.boundingBox
  // 这类 DOM 的 SRS 描述瓦片投影，boundingBox 实际为经纬度。
  const w=Number(box?.minx),s=Number(box?.miny),e=Number(box?.maxx),n=Number(box?.maxy)
  if(!(w>=-180&&w<e&&e<=180&&s>=-90&&s<n&&n<=90)
    ||!Number.isInteger(min)||!Number.isInteger(max)||min<0||min>max||max>24)
    throw new DomPreviewError('来源瓦片范围或层级无效')
  // COS 签名只属于描述文件，不能拼接到瓦片地址。只允许同目录模板。
  const base=new URL('./',url)
  if(!['https:','http:'].includes(base.protocol)||base.username||base.password)throw new DomPreviewError('来源地址无效')
  return {
    template:base.href+uri.toLowerCase().replace('{-y}','{y}'),tms:uri.includes('{-y}'),
    minNativeZoom:min,maxNativeZoom:max,bounds:[[s,w],[n,e]] as [[number,number],[number,number]],
  }
}

export async function loadDomDescriptor(url:string,signal:AbortSignal){
  const address=new URL(url,window.location.href)
  const read=(target:URL)=>fetch(target.href,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  let response=await read(address)
  // 已公开的 DAS DOM 目录有时随来源记录保存了过期的 COS 临时签名。
  // 仅当该服务明确报告签名过期时重新读取公开描述，不向瓦片请求转发签名。
  if(response.status===403 && address.search && address.protocol==='https:' &&
    address.hostname==='das-fly-online-1301434080.cos.ap-guangzhou.myqcloud.com' &&
    /^\/assets\/\d+\/\d+\/dom-tms\/tile\.json$/i.test(address.pathname) &&
    /Request has expired|ExpiredToken/i.test(await response.text())){
    address.search=''
    response=await read(address)
  }
  if(!response.ok)throw new DomPreviewError('来源描述文件读取失败（HTTP '+response.status+'），请刷新来源或检查访问权限')
  return parseDomDescriptor(address.href,await response.json())
}
