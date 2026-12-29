import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const tileLayers = []
function TileLayer(url, options) { this.url = url; this.options = options }
const leaflet = {
  TileLayer, LayerGroup: class {}, Layer: class {}, GridLayer: function GridLayer(options) { this.options = options; this.on = () => this },
  tileLayer: (url, options) => { const layer = { url, options }; tileLayers.push(layer); return layer },
}
globalThis.window = { setTimeout, clearTimeout }
let jsonpRequests = 0
let jsonpPayload = { layers: [] }
globalThis.document = {
  createElement: () => ({ remove() {} }),
  head: { appendChild(script) {
    jsonpRequests += 1
    const url = new URL(script.src)
    assert.equal(url.searchParams.get('devAPIKey'), 'test-key')
    queueMicrotask(() => window[url.searchParams.get('callback')](jsonpPayload))
  } },
}
const source = ts.transpileModule(readFileSync('src/utils/map-service-layer.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText
const module = { exports: {} }
const internals = new Function('require', 'module', 'exports', `${source}\nreturn { localTile, fetchLocalTile, loadArcGisJson, loadArcGisMetadata, queryArcGis, servicePath, serviceParameters, CoverageAwareArcGisTileLayer };`)(id => {
  if (id === 'leaflet') return { default: leaflet }
  if (id === 'proj4') return { default: { defs() {} } }
  throw new Error(`Unexpected dependency ${id}`)
}, module, module.exports)
const api = module.exports
const root = 'https://example.test/MapServer?devAPIKey=test-key'
const response = (payload, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(payload), json: async () => payload })

// CORS 可读且 Content-Type 为 text/plain 的 JSON 不需要执行 JSONP 脚本。
globalThis.fetch = async (url, options) => {
  assert.equal(options.method, undefined)
  const parsed = new URL(url)
  assert.equal(parsed.searchParams.get('devAPIKey'), 'test-key')
  assert.equal(parsed.searchParams.get('f'), 'json')
  assert.equal(parsed.searchParams.has('callback'), false)
  return response({ layers: [] })
}
assert.deepEqual(await internals.loadArcGisMetadata(`${root}&callback=oldCallback`), { layers: [] })
assert.equal(jsonpRequests, 0)
globalThis.fetch = async () => response({ extent: { xmin: 119, ymin: 32, xmax: 120, ymax: 33 } })
assert.equal((await internals.loadArcGisMetadata(root)).extent.xmin, 119, 'ImageServer metadata uses extent instead of fullExtent')

globalThis.fetch = async () => { throw new TypeError('CORS blocked') }
assert.deepEqual(await internals.loadArcGisMetadata(root), { layers: [] })
assert.equal(jsonpRequests, 1, 'Legacy services still fall back to JSONP when fetch is blocked')
jsonpPayload = { error: { code: 499 } }
await assert.rejects(internals.loadArcGisMetadata(root), /499/)

const scriptsBefore403 = jsonpRequests
globalThis.fetch = async () => response({}, 403)
await assert.rejects(internals.loadArcGisMetadata(root), /拒绝访问.*403/)
await assert.rejects(internals.queryArcGis(root, new URLSearchParams()), /拒绝访问.*403/)
assert.equal(jsonpRequests, scriptsBefore403, 'Authorization failures must not be hidden by a second JSONP request')
globalThis.fetch = async () => response({ error: { code: 498 } })
await assert.rejects(internals.loadArcGisMetadata(root), /498/)
globalThis.fetch = async () => response({ status: 403, message: 'Forbidden' })
await assert.rejects(internals.loadArcGisMetadata(root), /403/)
globalThis.fetch = async () => ({ ok: true, text: async () => '<html>Login required</html>' })
await assert.rejects(internals.loadArcGisMetadata(root), /有效的 JSON/)
await assert.rejects(internals.loadArcGisMetadata('https://example.test/arcgis/tile/tile?devAPIKey=test-key'), /瓦片接口.*完整瓦片地址/)

const expectedQuery = 'https://example.test/MapServer/2/query?devAPIKey=test-key'
assert.equal(internals.servicePath(root, '2/query'), expectedQuery)
const combined = new URL(internals.serviceParameters(`${expectedQuery}&f=html`, new URLSearchParams({ f: 'json', where: '1=1' })))
assert.equal(combined.pathname, '/MapServer/2/query')
assert.equal(combined.searchParams.get('devAPIKey'), 'test-key')
assert.deepEqual(combined.searchParams.getAll('f'), ['json'])

// 配置中附带的鉴权参数要出现在瓦片查询中，而不是出现在 /tile 路径前。
globalThis.fetch = async () => response({ singleFusedMapCache: true, tileInfo: {
  spatialReference: { wkid: 3857 }, origin: { x: -20037508.342789244, y: 20037508.342789244 }, rows: 256, cols: 256,
  lods: Array.from({ length: 19 }, (_, level) => ({ level, resolution: 156543.03392804097 / 2 ** level })),
} })
const cached = await api.createMapServiceLayer({ id: 'cached', name: '缓存影像', serviceUrl: root, type: 'ARCGIS_MAPSERVER' })
assert(cached.layer instanceof internals.CoverageAwareArcGisTileLayer, 'Standard cached ArcGIS services use extent-aware handling')
assert.equal(cached.layer.url, 'https://example.test/MapServer/tile/{z}/{y}/{x}?devAPIKey=test-key')

globalThis.fetch = async () => { throw new Error('Template URLs must not request metadata') }
const templateService = { id: 'forwarder', name: '泰州天地图', type: 'ARCGIS_MAPSERVER', serviceUrl: 'https://example.test/arcgis/tile/tile?devAPIKey=test-key&z={z}&x={x}&y={y}' }
await api.createMapServiceLayer(templateService)
assert.equal(tileLayers.at(-1).url, templateService.serviceUrl)
assert.deepEqual(await api.expandMapServiceSublayers(templateService), [templateService])

// POST 被服务禁用时使用 GET，同时保留原 URL 的密钥。
globalThis.fetch = async (url, options) => {
  if (options.method === 'POST') return response({}, 405)
  const parsed = new URL(url)
  assert.equal(parsed.searchParams.get('devAPIKey'), 'test-key')
  assert.equal(parsed.searchParams.get('where'), '1=1')
  return response({ objectIds: [1] })
}
assert.deepEqual(await internals.queryArcGis(expectedQuery, new URLSearchParams({ where: '1=1' })), { objectIds: [1] })
const emptyVector = { id: 'empty', name: '空图层', serviceUrl: root, type: 'ARCGIS_MAPSERVER', arcGisLayerId: 2, arcGisGeometryType: 'esriGeometryPolygon' }
globalThis.fetch = async () => response({ count: 0 })
await api.probeMapService(emptyVector)
globalThis.fetch = async () => response({})
await assert.rejects(api.probeMapService(emptyVector), /有效的要素统计/)
globalThis.fetch = async () => response({}, 503)
await assert.rejects(api.probeMapService(emptyVector))
await assert.rejects(api.expandMapServiceSublayers({ ...emptyVector, arcGisLayerId: undefined }, true), /503/)
// 本地发布只允许同源 XYZ 瓦片附带授权，不能跟随重定向。
window.location={origin:'https://app.test'}
globalThis.localStorage={getItem:key=>key==='access_token'?'test-only':null}
const tilePath='/api/v1/imagery/tile/2133011164192911360'
const tileUrl=tilePath+'/12/32/48.png'
assert.ok(internals.localTile(tilePath+'/{z}/{x}/{y}.png'))
assert.ok(internals.localTile(window.location.origin+tileUrl))
const signal=new AbortController().signal
let calls=0
globalThis.fetch=async(url,options)=>{
  calls++
  assert.equal(url,tileUrl)
  assert.equal(options.signal,signal)
  assert.equal(options.mode,'same-origin')
  assert.equal(options.redirect,'error')
  assert.deepEqual(options.headers,{Authorization:'Bearer test-only'})
}
for(const url of ['https://other.test'+tileUrl,'//other.test'+tileUrl,'https://app.test:8080'+tileUrl,
  '/api/v1/imagery/page',tileUrl+'/../index.html',tileUrl+'.html'])
  assert.throws(()=>internals.fetchLocalTile(url,signal))
await internals.fetchLocalTile(tileUrl,signal)
assert.equal(calls,1)
// 老的 DOM 目录被登记为 XYZ，仅在真实 TMS 元数据也存在时自动切换。
let metadataRequests=0
leaflet.latLngBounds=()=>({isValid:()=>true})
globalThis.DOMParser=class {
  parseFromString(){
    return {
      querySelector:selector=>selector==='BoundingBox'?{getAttribute:k=>({minx:'119',miny:'32',maxx:'120',maxy:'33'})[k]}:null,
      querySelectorAll:()=>[16,20].map(z=>({getAttribute:()=>String(z)})),
    }
  }
}
globalThis.fetch=async url=>{
  metadataRequests++
  return {ok:url==='https://test.invalid/dom-tms/tilemapresource.xml',text:async()=>'<TileMap/>'}
}
const tileService=folder=>api.createMapServiceLayer({type:'XYZ_TILE',serviceUrl:'https://test.invalid/'+folder+'/{z}/{x}/{y}.png'})
assert.equal((await tileService('xyz')).layer.options.tms,false)
assert.equal(metadataRequests,0)
const dom=await tileService('dom-tms')
assert.equal(dom.layer.options.tms,true)
assert.equal(dom.layer.options.minNativeZoom,16)
assert.equal(dom.layer.options.maxNativeZoom,20)
assert.equal(metadataRequests,1)
assert.equal((await tileService('other/dom-tms')).layer.options.tms,false)
console.log('map-service-access: JSON/CORS/JSONP, auth errors, tile templates and authenticated child URLs passed')
