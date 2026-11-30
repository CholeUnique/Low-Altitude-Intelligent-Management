from pathlib import Path
import json,re,sys
from docx import Document
from docx.shared import Inches,Pt,RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH,WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.table import WD_TABLE_ALIGNMENT,WD_CELL_VERTICAL_ALIGNMENT
from PIL import Image

ROOT=Path(__file__).resolve().parent
OUT=ROOT.parents[1]/'output'/'documents'
OUT.mkdir(parents=True,exist_ok=True)
DEST=OUT/'海陵区自然资源综合监管平台系统操作手册.docx'
lines=(ROOT/'manual-content.txt').read_text(encoding='utf-8').splitlines()
headings=[(1 if l.startswith('# ') else 2,l.lstrip('# ')) for l in lines if l.startswith('#')]
pages=json.loads((ROOT/'toc-pages.json').read_text(encoding='utf-8')) if (ROOT/'toc-pages.json').exists() else {}
doc=Document(); sec=doc.sections[0]
sec.page_width=Inches(8.5);sec.page_height=Inches(11)
sec.top_margin=Inches(.7);sec.bottom_margin=Inches(.65);sec.left_margin=Inches(.8);sec.right_margin=Inches(.8)
sec.header_distance=Inches(.28);sec.footer_distance=Inches(.28)
sec.different_first_page_header_footer=True
def font(style,size,bold=False):
    s=doc.styles[style];s.font.name='Microsoft YaHei';s.font.size=Pt(size);s.font.bold=bold;s.font.color.rgb=RGBColor(0,0,0)
    s.element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'),'Microsoft YaHei')
font('Normal',11);font('Title',28,True);font('Subtitle',15);font('Heading 1',19,True);font('Heading 2',14,True);font('Heading 3',11,True);font('Caption',9)
for border in list(doc.styles.element.iter(qn('w:pBdr'))):border.getparent().remove(border)
doc.styles['Subtitle'].font.italic=False
normal=doc.styles['Normal'].paragraph_format;normal.line_spacing=1.25;normal.space_after=Pt(6)
for s in ['Heading 1','Heading 2','Heading 3']:
    f=doc.styles[s].paragraph_format;f.space_before=Pt(13);f.space_after=Pt(8);f.keep_with_next=True
    f.keep_together=True
doc.styles['Caption'].paragraph_format.space_after=Pt(10)
doc.styles['Caption'].paragraph_format.space_before=Pt(3)
for style in ['TOC 1','TOC 2']:
    if style not in doc.styles: doc.styles.add_style(style,1)
    font(style,10.5,style=='TOC 1')
    doc.styles[style].paragraph_format.space_after=Pt(3)
    doc.styles[style].paragraph_format.line_spacing=1.1
    doc.styles[style].paragraph_format.left_indent=Inches(.15 if style=='TOC 2' else 0)

hp=sec.header.paragraphs[0];hp.text='海陵区自然资源综合监管平台  系统操作手册';hp.runs[0].font.size=Pt(8);hp.alignment=WD_ALIGN_PARAGRAPH.RIGHT
fp=sec.footer.paragraphs[0];fp.alignment=WD_ALIGN_PARAGRAPH.CENTER
r=fp.add_run('第 ');r.font.size=Pt(9)
fld=OxmlElement('w:fldSimple');fld.set(qn('w:instr'),'PAGE');fp._p.append(fld);fp.add_run(' 页')

def p(text,style=None):
    x=doc.add_paragraph(text,style);x.paragraph_format.widow_control=True;return x
def bookmark(x,name,i):
    a=OxmlElement('w:bookmarkStart');a.set(qn('w:id'),str(i));a.set(qn('w:name'),name)
    b=OxmlElement('w:bookmarkEnd');b.set(qn('w:id'),str(i));x._p.insert(0,a);x._p.append(b)
def toc_link(text,anchor,page,level):
    x=p('',f'TOC {level}');x.paragraph_format.tab_stops.add_tab_stop(Inches(6.75),WD_ALIGN_PARAGRAPH.RIGHT,1)
    a=OxmlElement('w:hyperlink');a.set(qn('w:anchor'),anchor);a.set(qn('w:history'),'1')
    r=OxmlElement('w:r');t=OxmlElement('w:t');t.text=text;r.append(t);a.append(r);x._p.append(a)
    x.add_run('\t'+str(page))

p('海陵区自然资源综合监管平台','Title').paragraph_format.space_before=Pt(95)
p('系统操作手册','Title')
p('业务操作与管理员指南','Subtitle')
p('覆盖首页 飞行作业 采集数据 智能研判 专题分析 任务办理 后台管理').paragraph_format.space_before=Pt(24)
p('编写版本  1.0\n界面依据  演示系统2026年11月28日版本\n文档日期  2026年11月28日\n适用读者  管理员 科室负责人 研判人员 现场核查与整改人员').paragraph_format.space_before=Pt(30)
p('可编辑Word文档\n正文、目录、步骤与图题可修改，界面图片为嵌入截图。').paragraph_format.space_before=Pt(35)
doc.add_page_break()
p('编写说明','Heading 1')
p('本手册采用按菜单查找、按任务学习的方式编排。各章先说明用途与入口，再给出步骤和操作反馈；复杂上传、空间分析和工作流分支分别解释参数、证据要求及常见问题。')
p('配图为指定演示站点的实际界面截图，不复制参考产品图片。参考资料用于借鉴图片编排、示例解释和操作说明方法；本平台功能以本手册描述及当前页面权限为准。')
p('数据与状态说明','Heading 2')
p('截图中的演示数量和历史测试内容不作为正式业务结论。未验证成功的能力不宣称已完成验收；展示性能力、依赖后台配置的功能和计算失败状态在对应章节说明。')
p('手册维护方式','Heading 2')
p('修改正文时保留Word标题样式，便于导航。替换截图时保持纵横比例，并同步修改图题与正文引用。本版目录为可点击的静态页码目录，重新增删内容后需要重排并更新页码；不要直接将截图中的文字作为可编辑正文。')
p('版本记录','Heading 2')
p('1.0  2026年11月28日  根据指定演示环境编制首版，整理日常业务操作、重点场景流程及排错方法。此处版本是文档版本，不代指软件发布标签。')
doc.add_page_break();p('目录','Heading 1')
for i,(level,title) in enumerate(headings):
    toc_link(title,f'h{i}',pages.get(title,'—'),level)
doc.add_page_break()

figures={};hindex=0;current_chapter=0;figlist=[];table_rows=[];step=0
def flush_table():
    global table_rows
    if not table_rows:return
    cols=len(table_rows[0]);tb=doc.add_table(rows=0,cols=cols);tb.alignment=WD_TABLE_ALIGNMENT.CENTER;tb.autofit=False
    widths=[1.65,5.2] if cols==2 else [1.25,2.65,2.95]
    for rownum,row in enumerate(table_rows):
        cells=tb.add_row().cells
        for i,text in enumerate(row):
            cells[i].width=Inches(widths[i]);cells[i].vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            x=cells[i].paragraphs[0];x.paragraph_format.space_after=Pt(4);x.paragraph_format.space_before=Pt(4);x.paragraph_format.line_spacing=1.2
            rr=x.add_run(text);rr.font.size=Pt(9.5);rr.bold=rownum==0
            pr=cells[i]._tc.get_or_add_tcPr()
            borders=OxmlElement('w:tcBorders')
            for side in ['top','left','bottom','right']:
                el=OxmlElement('w:'+side);el.set(qn('w:val'),'single');el.set(qn('w:sz'),'4');el.set(qn('w:color'),'D9D9D9');borders.append(el)
            pr.append(borders)
            if rownum==0:
                sh=OxmlElement('w:shd');sh.set(qn('w:fill'),'E8EDF1');pr.append(sh)
        trpr=tb.rows[-1]._tr.get_or_add_trPr()
        if rownum==0:trpr.append(OxmlElement('w:tblHeader'))
        ns=OxmlElement('w:cantSplit');trpr.append(ns)
    p('');table_rows=[]

for line in lines:
    if not line.strip():continue
    if not line.startswith('T '):flush_table()
    if line.startswith('# '):
        if current_chapter:doc.add_paragraph().paragraph_format.space_after=Pt(0)
        title=line[2:];current_chapter=int(title.split()[0]);step=0
        x=p(title,'Heading 1');bookmark(x,f'h{hindex}',hindex+1);hindex+=1
    elif line.startswith('## '):
        step=0;title=line[3:];x=p(title,'Heading 2');bookmark(x,f'h{hindex}',hindex+1);hindex+=1
    elif line.startswith('P '):p(line[2:])
    elif line.startswith('S '):
        step+=1;x=p(f'{step}. '+line[2:]);x.paragraph_format.left_indent=Inches(.17);x.paragraph_format.first_line_indent=Inches(-.17)
    elif line.startswith('Q '):
        title,body=line[2:].split('|',1);p(title,'Heading 3');p(body)
    elif line.startswith('T '):table_rows.append(line[2:].split('|'))
    elif line.startswith('F '):
        name,cap,width=line[2:].split('|');path=ROOT/'screens'/(name+'.jpg')
        if not path.exists():continue
        figures[current_chapter]=figures.get(current_chapter,0)+1;n=f'{current_chapter}-{figures[current_chapter]}'
        x=p('');x.alignment=WD_ALIGN_PARAGRAPH.CENTER;x.paragraph_format.keep_with_next=True;x.paragraph_format.space_after=Pt(0)
        w=min(float(width),6.85);im=Image.open(path)
        crops={'33-complete-statistics':(580,150,1270,578),'36-land-upload':(310,142,970,580),'39-location-tool':(795,275,1276,662),'40-navigation-qr':(425,112,856,610)}
        if name in crops:
            im=im.crop(crops[name]);crop_path=ROOT/'screens'/(name+'-detail.jpg');im.save(crop_path,quality=95);path=crop_path
        iw,ih=im.size
        # Limit a figure to a readable half-page height; portrait login stays narrower.
        w=min(w,4.2*iw/ih)
        x.add_run().add_picture(str(path),width=Inches(w))
        y=p(f'图 {n}  {cap}','Caption');y.alignment=WD_ALIGN_PARAGRAPH.CENTER
        figlist.append({'figure':n,'caption':cap,'source':name})
flush_table()
doc.core_properties.title='海陵区自然资源综合监管平台系统操作手册'
doc.core_properties.subject='系统业务操作与管理员指南'
doc.core_properties.author='项目文档'
doc.core_properties.keywords='用户手册 操作指南 耕地 违法用地 专题分析'
doc.save(DEST)
(ROOT/'figure-list.json').write_text(json.dumps(figlist,ensure_ascii=False,indent=2),encoding='utf-8')
(ROOT/'heading-list.json').write_text(json.dumps(headings,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'path':str(DEST),'sections':sum(l==2 for l,t in headings),'figures':len(figlist),'characters':sum(len(l[2:]) for l in lines)},ensure_ascii=False))
