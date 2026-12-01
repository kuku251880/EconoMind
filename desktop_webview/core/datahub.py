import csv
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile

from ..runtime.paths import data_snapshot_dir, seed_data_dir
from .metrics import period_key

CATALOG = seed_data_dir()
TOPICS = {"gdp":("china-national-accounts","中国 GDP 与产业增加值"),"retail":("china-online-retail","网上零售与数字消费"),
          "cpi":("china-monthly-cpi","月度 CPI 与核心 CPI")}
FIELDS = "code,name,period,value,unit,region,source,url,date,method,category,tags,kind".split(",")
META = {
    "gdp":("国内生产总值 GDP","亿元","宏观"), "primary":("第一产业增加值","亿元","产业"),
    "secondary":("第二产业增加值","亿元","产业"), "tertiary":("第三产业增加值","亿元","产业"),
    "info_services":("信息传输、软件和信息技术服务业增加值","亿元","产业"),
    "cpi":("居民消费价格指数 CPI","指数点","价格"),
    "ppi_yoy":("工业生产者出厂价格 PPI 同比","%","价格"), "unemployment":("城镇调查失业率全年平均","%","就业"),
    "employment":("年末全国就业人员","万人","就业"), "investment":("固定资产投资（不含农户）","亿元","投资"),
    "industrial":("全部工业增加值","亿元","工业"), "steel":("粗钢产量","万吨","工业"),
    "software":("软件业务收入","亿元","行业"), "software_yoy":("软件业务收入官方同比","%","行业"),
    "industrial_yoy":("规模以上工业增加值官方实际增速","%","工业"),
}
for prefix, title in (("cpi","CPI"),("core","核心 CPI")):
    for suffix, caption in (("index","指数（上年同月＝100）"),("yoy","官方同比"),("mom","官方环比")):
        META[prefix+"_"+suffix] = (title+" "+caption,"指数点" if suffix=="index" else "%","价格")
for code, title in (("retail","社会消费品零售总额"),("online","实物商品网上零售额"),("online_share","实物网零占社零比重")):
    for suffix, cap in (("qtr","当季"),("ytd","累计")):
        META[code+"_"+suffix] = (title+"（"+cap+"）","%" if "share" in code else "亿元","消费")


for part in ("primary","secondary","tertiary","info_services"):
    META[part+"_share"]=(META[part][0]+"占 GDP 比重","%","产业")

SEARCH_TAGS={"价格":"prices inflation","就业":"employment labour","产业":"industry sector","宏观":"macroeconomy","消费":"retail consumption","投资":"investment","行业":"industry","工业":"industrial manufacturing"}

def obs(code, period, value, source, method, url="", date="", region="中国", tags=""):
    name,unit,cat = META[code]
    tags=" ".join(filter(None,(tags,SEARCH_TAGS.get(cat,""),"software IT services" if code.startswith(("info_services","software")) else "")))
    kind = "level"
    if unit=="%" or code.endswith(("_index","_ytd")):
        kind = "reported"
    return dict(zip(FIELDS,(code,name,period,float(value),unit,region,source,url,date,method,cat,tags,kind)))


def official(topic, releases):
    rows = []
    prev = None
    for r in releases:
        p = r["period"]
        if topic=="gdp":
            vals = {k:r[k] for k in ("gdp","primary","secondary","tertiary","info_services")}
            method = "全国初步核算表1，当季现价金额；按原值计算名义增速，未季调。"
        elif topic=="cpi":
            vals = {k:r[k] for k in ("cpi_yoy","cpi_mom","core_yoy","core_mom")}
            vals.update(cpi_index=100+float(r["cpi_yoy"]),core_index=100+float(r["core_yoy"]))
            method = "同比、环比为官方涨跌幅；上年同月＝100的指数由100＋官方同比推算。"
        else:
            if not p.endswith("Q1") and (not prev or period_key(p)[1] != period_key(prev["period"])[1]+1):
                raise ValueError("累计差分缺少上季。")
            base = {} if p.endswith("Q1") else prev
            online = r["online_ytd"]-base.get("online_ytd",0)
            retail = r["retail_ytd"]-base.get("retail_ytd",0)
            if not 0 <= online <= retail or retail<=0:
                raise ValueError("网零累计差分不一致。")
            vals = {k:r[k] for k in ("online_ytd","retail_ytd","online_share_ytd")}
            vals.update(online_qtr=online,retail_qtr=retail,online_share_qtr=round(100*online/retail,2))
            method = "累计金额为年初至季末，当季金额按同年累计差分，当季占比按金额推算。累计占比：" + ("按金额推算" if r.get("share_kind")=="calculated" else "官方公布")
        rows.extend(obs(k,p,v,"国家统计局",method,r["url"],r["date"]) for k,v in vals.items())
        if topic=="gdp":
            for part in ("primary","secondary","tertiary","info_services"):
                share=100*float(r[part])/float(r["gdp"])
                rows.append(obs(part+"_share",p,share,"国家统计局","同季同表产业增加值 ÷ GDP × 100，由初步核算现价金额推算。",r["url"],r["date"]))
        prev = r
    return {"rows":rows,"releases":releases}


def seed(store):
    for topic,(file,title) in TOPICS.items():
        raw = json.loads((CATALOG/(file+".json")).read_text(encoding="utf-8-sig"))
        store.publish(None,topic,title,official(topic,raw))
        latest=data_snapshot_dir() / (topic + ".json")
        releases=json.loads(latest.read_text(encoding="utf-8"))
        store.publish(None,topic,title,official(topic,releases))
    manufacturing=json.loads((data_snapshot_dir() / "manufacturing.json").read_text(encoding="utf-8"))
    store.publish(None,"manufacturing","中国制造业 · World Bank WDI 2015–2025",manufacturing)
    annual = []
    source_urls = ["https://www.stats.gov.cn/zwfwck/sjfb/202502/t20250228_1958817.html",
                   "https://www.stats.gov.cn/sj/zxfb/202602/t20260228_1962662.html"]
    figures = {"ppi_yoy":(-2.2,-2.6),"unemployment":(5.1,5.2),"employment":(73439,72504),
               "investment":(514374,485186),"industrial":(405442,416826),"industrial_yoy":(5.8,5.9),
               "steel":(100509.1,96081.2),"software":(137276,154831),"software_yoy":(10.0,13.2)}
    for code, values in figures.items():
        for i,val in enumerate(values):
            year = 2024+i
            annual.append(obs(code,str(year),val,"国家统计局年度统计公报",
                              "各年度首次发布值。按原值计算的变化可能受基数修订影响，官方增速按可比口径。",
                              source_urls[i],f"{year+1}-02-28"))
    store.publish(None,"annual","全国年度统计公报 · 价格、就业、工业、投资与软件",{"rows":annual})
    for file,title in (("sample-quarterly","GDP 与 CPI 教学样例"),("sample-forecast","季度预测教学样例")):
        with (CATALOG/(file+".csv")).open(encoding="utf-8-sig") as f:
            rows = [obs(r["code"],r["period"],r["value"],"EconoMind 合成教学样例","仅用于教学","",region="模拟地区",tags="synthetic") for r in csv.DictReader(f)]
        store.publish(None,file,title,{"rows":rows})


def series_key(row):
    return row["code"],row["region"],row["unit"],period_key(row["period"])[0]


def read_file(path):
    path = Path(path)
    if path.stat().st_size>20_000_000:
        raise ValueError("文件超过 20 MB。")
    if path.suffix.lower()==".csv":
        for enc in ("utf-8-sig","gb18030"):
            try:
                with path.open(encoding=enc,newline="") as f:
                    return list(csv.reader(f))
            except UnicodeDecodeError:
                if enc=="gb18030":
                    raise
    if path.suffix.lower()==".xlsx":
        from openpyxl import load_workbook
        with ZipFile(path) as z:
            if sum(x.file_size for x in z.infolist()) > 80_000_000:
                raise ValueError("Excel 解压后超过 80 MB。")
        book=load_workbook(path,read_only=True,data_only=True)
        try:
            sheet = book["Observations"] if "Observations" in book.sheetnames else book.active
            if (sheet.max_row or 0)>100001 or (sheet.max_column or 0)>100:
                raise ValueError("工作表超过 10 万行或 100 列。")
            return list(sheet.values)
        finally:
            book.close()
    if path.suffix.lower()==".xls":
        import xlrd
        book=xlrd.open_workbook(path,on_demand=True)
        try:
            sheet=book.sheet_by_index(0)
            return [sheet.row_values(i) for i in range(sheet.nrows)]
        finally:
            book.release_resources()
    raise ValueError("支持 CSV、XLSX 和 XLS 文件。")


def clean(table, defaults):
    if not table or len(table)>100001:
        raise ValueError("请选择包含表头且最多 10 万行的数据文件。")
    headers = [str(v or "").strip().lower() for v in table[0]]
    if len(set(headers))!=len(headers) or not {"code","period","value"}<=set(headers):
        raise ValueError("需要唯一表头，至少包含 code,period,value。")
    seen, signatures, counts = {}, {}, Counter()
    for line, values in enumerate(table[1:],2):
        r = {k:str(v).strip() if v is not None else "" for k,v in zip(headers,values)}
        if not any(r.values()):
            continue
        try:
            code,p = r["code"],r["period"].removesuffix(".0")
            if not code or not r.get("value"):
                counts["missing"]+=1
                continue
            period_key(p)
            val = float(r["value"].replace(",",""))
            if not math.isfinite(val) or abs(val)>1e20:
                raise ValueError("数值须为有限值。")
            name,unit,cat = META.get(code,(code,"","自定义"))
            row = {k:r.get(k) or defaults.get(k,"") for k in FIELDS}
            row.update(code=code,period=p,value=val,name=r.get("name") or name,
                       unit=row["unit"] or unit,category=row["category"] or cat)
            row["kind"] = row["kind"] or ("reported" if row["unit"]=="%" or code.endswith(("_index","_ytd")) else "level")
            if row["kind"] not in ("level","reported") or not all(row[k] for k in ("source","unit","region","method")):
                raise ValueError("请补全单位、地区、来源和口径，kind 须为 level 或 reported。")
            if row["url"] and urlsplit(row["url"]).scheme not in ("https","http"):
                raise ValueError("原表链接需要 HTTP(S)。")
            key = series_key(row)
            sig = (row["name"],row["kind"],row["source"])
            if signatures.setdefault(key,sig)!=sig:
                raise ValueError("同一序列存在不一致的来源或指标定义。")
            key = (*key,p)
            if key in seen:
                if seen[key]!=row:
                    raise ValueError("同一期次数据冲突，请修正后重新导入。")
                counts["duplicate"]+=1
            seen[key]=row
        except (KeyError,ValueError) as e:
            raise ValueError(f"第 {line} 行：{e}") from e
    if not seen:
        raise ValueError("没有有效观测值。")
    rows=sorted(seen.values(),key=lambda r:(series_key(r),r["period"]))
    groups=defaultdict(list)
    for r in rows:
        groups[series_key(r)].append(period_key(r["period"])[1])
    counts["gaps"]=sum(max(v)-min(v)+1-len(v) for v in groups.values())
    return {"rows":rows,"quality":dict(counts)}
