import csv
from collections import OrderedDict
from statistics import fmean
from xml.sax.saxutils import escape
from .datahub import FIELDS


def fmt(v):
    return "—" if v is None else f"{v:,.4f}".rstrip("0").rstrip(".")


def summary(groups):
    lines=[]
    for title,rows in groups.items():
        values=[r["value"] for r in rows]
        latest=rows[-1]
        lines += [title, f"{rows[0]['period']} 至 {latest['period']}  ·  {len(rows)} 期  ·  {latest['region']}",
                  f"末值 {fmt(values[-1])} {latest['unit']}   最低 {fmt(min(values))}   最高 {fmt(max(values))}   均值 {fmt(fmean(values))}",
                  f"末期同比 {fmt(latest['yoy'])}%   环比 {fmt(latest['pop'])}%".replace("—%","—"),
                  latest["method"],""]
    return "\n".join(lines)


def export_csv(path, groups):
    with open(path,"w",encoding="utf-8-sig",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=FIELDS+["yoy","pop"],extrasaction="ignore")
        writer.writeheader()
        for rows in groups.values():
            writer.writerows(rows)


def excel(path,groups,notes):
    from openpyxl import Workbook
    from openpyxl.cell import WriteOnlyCell
    from openpyxl.chart import LineChart,Reference
    book=Workbook()
    def add_values(sheet,values):
        cells=[]
        for value in values:
            cell=WriteOnlyCell(sheet,value=value)
            if isinstance(value,str):
                cell.data_type="s"
            cells.append(cell)
        sheet.append(cells)
    cover=book.active
    cover.title="摘要"
    for number,line in enumerate((summary(groups)+"\n"+notes).splitlines(),1):
        cover.cell(number,1,line).data_type="s"
    cover.column_dimensions["A"].width=90
    for i,(title,rows) in enumerate(groups.items(),1):
        sheet=book.create_sheet(f"序列{i}")
        fields=["period","value","yoy","pop"]+[k for k in FIELDS if k not in ("period","value")]
        sheet.append(fields)
        for r in rows:
            add_values(sheet,[r.get(k) for k in fields])
        sheet.freeze_panes="B2"
        sheet.auto_filter.ref=sheet.dimensions
        chart=LineChart()
        chart.title=title[:100]
        chart.y_axis.title=rows[0]["unit"]
        chart.add_data(Reference(sheet,min_col=2,min_row=1,max_row=sheet.max_row),titles_from_data=True)
        chart.set_categories(Reference(sheet,min_col=1,min_row=2,max_row=sheet.max_row))
        sheet.add_chart(chart,"R2")
        for col,width in (("A",16),("F",35),("I",30),("J",72),("L",65)):
            sheet.column_dimensions[col].width=width
    observations=book.create_sheet("Observations")
    observations.append(FIELDS)
    for rows in groups.values():
        for row in rows:
            add_values(observations,[row.get(k) for k in FIELDS])
    observations.freeze_panes="A2"
    book.save(path)


def pdf(path,groups,notes):
    from reportlab.lib import colors
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.cidfonts import UnicodeCIDFont
    from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,LongTable,TableStyle
    from reportlab.graphics.shapes import Drawing,Line,String,Circle
    from pathlib import Path
    import os
    from reportlab.pdfbase.ttfonts import TTFont
    chinese=Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"/"simsun.ttc"
    if chinese.is_file():
        pdfmetrics.registerFont(TTFont("DesktopCJK",str(chinese),subfontIndex=0))
        font="DesktopCJK"
    else:
        pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
        font="STSong-Light"
    style=ParagraphStyle("cn",fontName=font,fontSize=10,leading=16,wordWrap="CJK")
    head=ParagraphStyle("title",parent=style,fontSize=19,leading=26,spaceAfter=12)
    def p(t,st=style):
        return Paragraph(escape(str(t)),st)
    story=[p("EconoMind 经济研究报告",head)]
    for title,rows in groups.items():
        story.append(p(title,head))
        story.extend(p(line) for line in summary({title:rows}).splitlines()[1:] if line)
        drawing=Drawing(455,93)
        vals=[r["value"] for r in rows]
        lo,hi=min(vals),max(vals)
        def point(i):
            return (8+425*i/max(1,len(vals)-1),20+60*(vals[i]-lo)/(hi-lo or 1))
        for i in range(1,len(vals)):
            from .metrics import period_key
            if period_key(rows[i]["period"])[1]==period_key(rows[i-1]["period"])[1]+1:
                drawing.add(Line(*point(i-1),*point(i),strokeColor=colors.HexColor("#007c78")))
        drawing.add(Circle(*point(len(vals)-1),2,fillColor=colors.teal))
        drawing.add(String(8,4,rows[0]["period"]))
        drawing.add(String(398,4,rows[-1]["period"]))
        story.append(drawing)
        sources=OrderedDict()
        table=[["期次","观测值","同比 %","环比 %","来源"]]
        for r in rows:
            key=(r["source"],r["url"],r["date"],r["method"])
            idx=sources.setdefault(key,len(sources)+1)
            table.append([r["period"],fmt(r["value"]),fmt(r["yoy"]),fmt(r["pop"]),str(idx)])
        t=LongTable(table,repeatRows=1,colWidths=[75,103,80,80,50],hAlign="LEFT")
        t.setStyle(TableStyle([("FONTNAME",(0,0),(-1,-1),font),("BACKGROUND",(0,0),(-1,0),colors.HexColor("#dceeed")),
                               ("LINEBELOW",(0,0),(-1,-1),0.3,colors.lightgrey)]))
        story.append(t)
        for (source,url,date,method),idx in sources.items():
            story.append(p(f"[{idx}] {source} {date} {url} {method}"))
        story.append(Spacer(1,14))
    if notes:
        story.append(p("AI 研究笔记",head))
        story.extend(p(line) for line in notes.splitlines() if line)
    SimpleDocTemplate(str(path),title="EconoMind",leftMargin=44,rightMargin=44).build(story)
