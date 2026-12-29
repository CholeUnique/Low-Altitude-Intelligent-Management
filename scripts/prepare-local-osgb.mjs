import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import proj4 from 'proj4'
const require=createRequire(import.meta.url)
const [input,output='public/models/fuzimiao',...selected]=process.argv.slice(2)
if(!input||!selected.length||selected.length>2)throw Error('Usage: node scripts/prepare-local-osgb.mjs <Data folder> <output> <one or two relative .osgb paths>')
const root=path.resolve(input),metadata=fs.readFileSync(path.join(root,'../metadata.xml'),'utf8')
const crs=metadata.match(/<SRS>\s*([^<]+)\s*<\/SRS>/)?.[1]?.trim(),origin=metadata.match(/<SRSOrigin>([^<]+)<\/SRSOrigin>/)?.[1]?.split(',').map(Number)
if(crs!=='EPSG:4549'||origin?.length!==3||!origin.every(Number.isFinite))throw Error('This prototype requires verified EPSG:4549 metadata and a finite XYZ SRSOrigin')
const sourceDefinition='+proj=tmerc +lat_0=0 +lon_0=120 +k=1 +x_0=500000 +y_0=0 +ellps=GRS80 +units=m +no_defs'
const parser=require('./osgb-parser-adapter.cjs').loadParser(process.env.OSGB_PARSER_DIR||'release/osgb-tools/node_modules/osg-serializer-js')
fs.mkdirSync(output,{recursive:true})
const bounds=[Infinity,Infinity,-Infinity,-Infinity,Infinity,-Infinity],models=[]
for(const relative of selected){
 const source=path.resolve(root,relative),inside=path.relative(root,source)
 if(inside.startsWith('..')||path.isAbsolute(inside)||!inside.endsWith('.osgb'))throw Error('Model must be an OSGB within the input Data directory')
 const data=parser.read(fs.readFileSync(source)),parts=[],views=[],accessors=[],meshes=[],nodes=[],images=[],textures=[],materials=[]
 let offset=0,vertices=0,triangles=0
 const local=[Infinity,Infinity,-Infinity,-Infinity,Infinity,-Infinity]
 function bytes(buffer,target){const chunk=Buffer.concat([buffer,Buffer.alloc((4-buffer.length%4)%4)]),index=views.length;parts.push(chunk);views.push({buffer:0,byteOffset:offset,byteLength:buffer.length,...(target?{target}:{})});offset+=chunk.length;return index}
 function attribute(values,size,type,target,min,max){const array=type===5125?new Uint32Array(values):new Float32Array(values),bufferView=bytes(Buffer.from(array.buffer),target),index=accessors.length;accessors.push({bufferView,componentType:type,count:values.length/size,type:size===3?'VEC3':size===2?'VEC2':'SCALAR',...(min?{min,max}:{})});return index}
 function walk(node,inherited){
  if(!node)return
  if(node.Matrix)throw Error('MatrixTransform conversion is not implemented; refusing to guess coordinates')
  const state=node.StateSet||inherited
  if(node.VertexArray){
   const xyz=node.VertexArray,uv=node.TexCoordArray?.[0]
   if(!Array.isArray(xyz)||!xyz.length||!uv||uv.length!==xyz.length||xyz.some(p=>p.length!==3||!p.every(Number.isFinite))||uv.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error('Missing/invalid mesh positions or UVs')
   const image=state?.TextureAttributeList?.map(t=>t.value.StateAttribute.Image).find(i=>i?.Data)
   if(!image||!Buffer.isBuffer(image.Data)||image.Data[0]!==255||image.Data[1]!==216)throw Error('Expected embedded JPEG texture; external/untextured meshes are not silently substituted')
   const p=[],t=[],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
   for(let i=0;i<xyz.length;i++){
    const [e,n,h]=xyz[i],scene=[e,h,-n];p.push(...scene);t.push(uv[i][0],1-uv[i][1])
    for(let k=0;k<3;k++){min[k]=Math.min(min[k],scene[k]);max[k]=Math.max(max[k],scene[k])}
    local[0]=Math.min(local[0],e+origin[0]);local[1]=Math.min(local[1],n+origin[1]);local[2]=Math.max(local[2],e+origin[0]);local[3]=Math.max(local[3],n+origin[1]);local[4]=Math.min(local[4],h+origin[2]);local[5]=Math.max(local[5],h+origin[2])
   }
   const position=attribute(p,3,5126,34962,min,max),texcoord=attribute(t,2,5126,34962),imageIndex=images.length,material=materials.length
   images.push({bufferView:bytes(image.Data),mimeType:'image/jpeg'});textures.push({source:imageIndex,sampler:0});materials.push({pbrMetallicRoughness:{baseColorTexture:{index:imageIndex},metallicFactor:0,roughnessFactor:1},doubleSided:true,extensions:{KHR_materials_unlit:{}}})
   const primitives=[]
   for(const set of node.PrimitiveSetList){if(set.value!==4||!Array.isArray(set.data)||set.data.length%3||set.data.some(i=>!Number.isInteger(i)||i<0||i>=xyz.length))throw Error('Only valid indexed TRIANGLES are supported');triangles+=set.data.length/3;primitives.push({attributes:{POSITION:position,TEXCOORD_0:texcoord},indices:attribute(set.data,1,5125,34963),mode:4,material})}
   vertices+=xyz.length;nodes.push({mesh:meshes.length});meshes.push({primitives})
  }
  for(const child of node.Children||[])walk(child,state)
 }
 walk(data)
 if(!meshes.length)throw Error(`${relative}: no textured triangle mesh`)
 const json={asset:{version:'2.0',generator:'Local OSGB v80 preview'},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,materials,textures,images,samplers:[{magFilter:9729,minFilter:9987,wrapS:33071,wrapT:33071}],accessors,bufferViews:views,buffers:[{byteLength:offset}],extensionsUsed:['KHR_materials_unlit']}
 const j=Buffer.from(JSON.stringify(json)),jsonChunk=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]),binary=Buffer.concat(parts),head=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8)
 head.writeUInt32LE(0x46546c67);head.writeUInt32LE(2,4);head.writeUInt32LE(12+8+jsonChunk.length+8+binary.length,8);jh.writeUInt32LE(jsonChunk.length);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(binary.length);bh.writeUInt32LE(0x004e4942,4)
 const name=path.basename(relative,'.osgb')+'.glb',glb=Buffer.concat([head,jh,jsonChunk,bh,binary]);fs.writeFileSync(path.join(output,name),glb)
 for(let k=0;k<6;k++)bounds[k]=[0,1,4].includes(k)?Math.min(bounds[k],local[k]):Math.max(bounds[k],local[k])
 models.push({url:name,source:relative,vertices,triangles,textures:images.length,bounds:local,bytes:glb.length});console.log(`${relative}: ${vertices} vertices, ${triangles} triangles, ${images.length} embedded textures → ${glb.length} bytes`)
}
const first=models[0].bounds,e=(first[0]+first[2])/2,n=(first[1]+first[3])/2,project=p=>proj4(sourceDefinition,'EPSG:4326',p),half=12
const manifest={version:1,kind:'textured-mesh',name:'南京夫子庙景区',sourceFormat:'OSGB v80 / textured triangles',sourceCrs:crs,sourceDefinition,origin,bounds,models,heightDatum:'metadata.xml 未注明垂直基准',center:project([(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2]),demo:{center:project([e,n]),geometry:{type:'Polygon',coordinates:[[[e-half,n-half],[e+half,n-half],[e+half,n+half],[e-half,n+half],[e-half,n-half]].map(project)]}}}
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2));console.log(JSON.stringify({center:manifest.center,bounds,models:models.length}))
