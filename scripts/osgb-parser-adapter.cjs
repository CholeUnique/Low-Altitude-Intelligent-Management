// Limited adapter for the supplied uncompressed OSGB v80 files. Does not follow PagedLOD links.
// Serializer order follows OpenSceneGraph 3.6.5 src/osgWrappers/serializers/osg/{LOD,PagedLOD}.cpp.
const path=require('node:path');
exports.loadParser=function(directory){
 const base=path.resolve(directory,'Source'),osg=require(base),Wrapper=require(base+'/Serializer/ObjectWrapper'),Manager=require(base+'/Serializer/ObjectWrapperManager'),User=require(base+'/Serializer/UserSerializer'),Value=require(base+'/Serializer/PropByValSerializer'),Group=require(base+'/OsgTypes/Group');
 const Stream=require(base+'/Input/InputStream');
 if(!Stream.prototype.localImageReturnFixed){
  const readImage=Stream.prototype.readImage;
  Stream.prototype.readImage=function(...args){const r=this.inputOperator;if(r.version!==80)throw Error('Only OSGB v80 has been verified');const id=r._buffer.readUInt32LE(r._position);readImage.apply(this,args);return this._identifierMap[id]};
  Stream.prototype.localImageReturnFixed=true;
 }
 const count=r=>{const n=r.readUInt();if(n>1000000)throw Error('OSGB list exceeds preview limit');return n};
 const lod=new Wrapper('osg::LOD',['osg::Object','osg::Node','osg::Group','osg::LOD'],Group);
 lod.addSerializer(new Value('Int','CenterMode',0));
 lod.addSerializer(new User('UserCenter',(s,n)=>{n.Center=[s.inputOperator.readDouble(),s.inputOperator.readDouble(),s.inputOperator.readDouble()];n.Radius=s.inputOperator.readDouble()}));
 lod.addSerializer(new Value('Int','RangeMode',0));
 lod.addSerializer(new User('RangeList',(s,n)=>{const r=s.inputOperator,k=count(r);n.Ranges=[];s.readBeginBracket();for(let i=0;i<k;i++)n.Ranges.push([r.readFloat(),r.readFloat()]);s.readEndBracket()}));Manager.addWrapper(lod);
 const paged=new Wrapper('osg::PagedLOD',['osg::Object','osg::Node','osg::LOD','osg::PagedLOD'],Group);
 paged.addSerializer(new User('DatabasePath',(s,n)=>{n.DatabasePath=s.inputOperator.readBool()?s.inputOperator.readString():''}));
 paged.addSerializer(new Value('UInt','NumChildrenThatCannotBeExpired',0));paged.addSerializer(new Value('Bool','DisableExternalChildrenPaging',false));
 paged.addSerializer(new User('RangeDataList',(s,n)=>{const r=s.inputOperator,k=count(r);n.FileNames=[];s.readBeginBracket();for(let i=0;i<k;i++)n.FileNames.push(r.readString());s.readEndBracket();const priorities=count(r);s.readBeginBracket();for(let i=0;i<priorities;i++){r.readFloat();r.readFloat()}s.readEndBracket()}));
 paged.addSerializer(new User('Children',(s,n)=>{const k=count(s.inputOperator);if(k){s.readBeginBracket();for(let i=0;i<k;i++)n.Children.push(s.readObject());s.readEndBracket()}}));Manager.addWrapper(paged);
 return {read(buffer){if(buffer.length<25||buffer.readUInt32LE(0)!==0x6c910ea1||buffer.readUInt32LE(4)!==0x1afb4545||buffer.readUInt32LE(12)!==80||buffer.readUInt32LE(16)!==0||buffer.subarray(20,25).toString('hex')!=='0100000030')throw Error('Expected uncompressed OSGB v80 without custom domains');return osg.readBuffer(buffer)}};
};
