# 南京夫子庙 OSGB 三维模型测试

## 当前状态与入口

用户已纠正测试数据：使用南京夫子庙景区的OSGB，不再将上一轮泰州溱湖LAS当作当前模型。入口为 `/recognition/topics?topic=ILLEGAL_LAND_EARLY_WARN&view=recognition`，在新增违法违规用地智能预警的分析管理点击“三维模型”。二维仍用原Leaflet，三维复用Three.js、OrbitControls和GLTFLoader；没有更换全平台地图引擎或增加浏览器运行依赖。

这次只加载两个明确指定的OSGB小块，不遍历全景区、不追踪PagedLOD外部子块。先本地转为自包含GLB，再由浏览器读取；不是浏览器直接解析整个OSGB目录。页面支持定位模型、定位当前图斑、俯视、鼠标旋转/平移/缩放，以及切回原二维影像。

## 数据与坐标证据

数据目录：用户提供的南京夫子庙景区Data目录。其上一级 `metadata.xml` 明确：

```xml
<SRS>EPSG:4549</SRS>
<SRSOrigin>384000.000000,3543000.000000,0.000000</SRSOrigin>
```

EPSG:4549为CGCS2000、中央经线120°的三度带高斯投影，单位米。使用项目既有相同定义，椭球GRS80、假东500000、假北0。源网格局部X/Y/Z分别作东/北/高程，先加SRSOrigin才能得到投影绝对坐标；Three坐标转换为 `[x,z,-y]`。图斑经纬度用proj4转入同一投影后减原点，原GeoJSON不被改写。

本次选块：

| 源文件（相对Data目录） | 顶点 | 三角形 | 纹理 | GLB字节 |
| --- | ---: | ---: | ---: | ---: |
| Tile_+010_+019/Tile_+010_+019_L17_00.osgb | 6790 | 4304 | 1 | 421984 |
| Tile_+011_+019/Tile_+011_+019_L17_00.osgb | 13991 | 9158 | 4 | 1660072 |

合计20,781顶点、13,462三角形、5张原始JPEG纹理，约2.08MB。范围约200×100米；中心118.783787°E、32.022102°N。绝对投影范围：东384999.9000～385200.1241、北3544899.8933～3545000.1034、高4.6417～33.4979米。

当前选的是L17预览层，不能代表全部高精细模型效果。metadata没有注明垂直基准，图斑也没有高程，因此黄色边界在模型上方显示原平面轮廓及竖向标示线；没有做精确贴地、射线地面取高或测绘控制校正。不能把数学往返误差当现场测量精度。

## 本地转换

转换工具安装在被Git忽略的临时目录，未改package.json/package-lock.json：

```powershell
npm install --prefix release/osgb-tools --no-save --package-lock=false --ignore-scripts osg-serializer-js@0.0.1
node scripts/prepare-local-osgb.mjs 'D:/DATA/倾斜/夫子庙景区倾斜/夫子庙景区/Data' public/models/fuzimiao 'Tile_+010_+019/Tile_+010_+019_L17_00.osgb' 'Tile_+011_+019/Tile_+011_+019_L17_00.osgb'
```

也可用OSGB_PARSER_DIR指定同版本解析包目录。`scripts/osgb-parser-adapter.cjs` 按OpenSceneGraph序列化顺序补LOD/PagedLOD读取，修正该npm版本readImage返回值缺失。只接受本次验证的无压缩OSGB v80、EPSG:4549元数据、带内嵌JPEG及UV的索引三角形。遇到压缩、自定义域、MatrixTransform、外部图片或非三角形等不支持内容会停止，不生成猜测坐标或无纹理替代物。

转换保留顶点与JPEG原数据，仅调整坐标轴并将OSG纹理V转为glTF约定。材质使用KHR_materials_unlit，保留航测照片颜色。所有图片内嵌GLB，不生成外部图片URL。参考：[OSGB解析包](https://github.com/eran-pinhas/osg-serializer-js)、[OpenSceneGraph PagedLOD序列化](https://github.com/openscenegraph/OpenSceneGraph/blob/master/src/osgWrappers/serializers/osg/PagedLOD.cpp)。

输出 `public/models/fuzimiao/manifest.json` 及两个GLB。清单version=1、kind=textured-mesh，包括name、sourceCrs、sourceDefinition、origin、bounds、models及heightDatum；bounds依次为minE/minN/maxE/maxN/minH/maxH，models描述文件名、字节数、顶点/三角形数。组件manifestUrl支持换清单，但本次最多两块，未开发全景区LOD调度。不同坐标系/模型版本先核实并扩展转换器，不能只改EPSG字符串。

原始OSGB/metadata只读。南京这两个小测试块现在随仓库交付：public/models/fuzimiao中的manifest.json和两个GLB共约2.08MB，已移除该目录的Git忽略规则；提交时三个文件须与代码一起提交，换分支或换电脑无需重新转换。未来全量景区数据仍应独立发布，不把整个OSGB目录纳入源码。Vite在将来明确要求打包时会将public资源带入产物。旧LAS测试资源仍为本机实验，说明见[上一轮点云测试](pointcloud-model-preview.md)。没有新建模型后端接口。

## 合并后清单缺失排查

旧版本将上述目录加入.gitignore，合并只带代码而没有资源。缺少manifest.json时，SPA服务器可能以HTTP 200返回index.html；直接response.json便报Unexpected token '<'。这是静态模型文件缺失，不是业务接口或图斑坐标异常。

当前readModelManifest检查HTTP状态、HTML回退和JSON有效性，缺资源时显示明确提示；validateModelGlb还检查GLB文件头、版本、声明长度和清单字节数。scripts/osgb-model.test.mjs已要求测试包必须存在，不再在缺文件时跳过实际资源校验。合并/部署需核对清单与它引用的两个GLB均能通过静态路径读取。

## 演示任务与实际验证

沿用用户要求在模型覆盖区创建演示任务的授权，建立 **ZRZY-20261228-002**，名称“【三维联调演示】南京夫子庙OSGB模型边界核查”，源专题对象TO-20261228-002。输入为第一块内24×24米投影正方形，中心118.783258°E、32.022097°N，明确标注联调用途，不代表实际违法认定。旧溱湖任务未修改或删除。

任务沿用现有专题对象draw、任务create、geometry/upsert及详情读回，实际目标为当前开发代理使用的已部署后端。预检当前部门与场景负责人assigneeId；本次没有改变部门、负责人或流程接口。目录内二维影像选择为空，使用已有地理底图展示，不假冒选用了南京的两期专题影像。

浏览器已实际验证：两块纹理模型显示、南京任务黄色边界显示、俯视及定位模型、范围外的溱湖任务提示、切回二维后两侧原边界保留、重新切换三维。检查时页面控制台未见错误。原始点位/纹理比对及回归命令：

```powershell
node scripts/osgb-model.test.mjs 'D:/DATA/倾斜/夫子庙景区倾斜/夫子庙景区/Data'
npm run type-check
npm run test:land-supervision
```

OSGB测试比较全部源顶点与GLB顶点的轴向、UV的V转换及内嵌JPEG逐字节一致，核对索引/分块字节数和纹理数；另覆盖经纬度有效性、24米边长数学往返、多面/洞保持、范围外检查、非法清单，以及HTTP 200 HTML回退、404、损坏JSON/GLB和资源缺失。省略数据目录参数时不读取原始OSGB，但仍必须校验仓库内三个测试资源。生产打包与部署未执行。
