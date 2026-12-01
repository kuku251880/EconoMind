import configparser
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from backend import nbs
from .datahub import TOPICS, official, series_key
from .metrics import analysis


def config(path):
    conf = configparser.ConfigParser(interpolation=None)
    if not conf.read(path,encoding="utf-8-sig"):
        raise ValueError(f"缺少配置文件 {path}")
    def local(section,key):
        p = Path(os.path.expandvars(conf.get(section,key))).expanduser()
        return p if p.is_absolute() else path.parent / p
    hours=conf.getint("desktop","update_hours")
    if not 0<=hours<=720:
        raise ValueError("update_hours 应为 0–720。")
    return dict(database=local("desktop","database"),language=conf.get("desktop","language"),
                hours=hours,model=conf.get("ai","model"),key_file=local("ai","key_file"))


def api_key(path):
    key=os.environ.get("DEEPSEEK_API_KEY","").strip()
    if key:
        return key
    if not path.is_file():
        raise ValueError("请配置 DEEPSEEK_API_KEY 或当前 Windows 用户的 DPAPI 文件。")
    class Blob(ctypes.Structure):
        _fields_=[("size",wintypes.DWORD),("ptr",ctypes.POINTER(ctypes.c_ubyte))]
    raw=bytes.fromhex(path.read_text(encoding="ascii").strip())
    buf=(ctypes.c_ubyte*len(raw)).from_buffer_copy(raw)
    out=Blob()
    decrypt=ctypes.windll.crypt32.CryptUnprotectData
    decrypt.argtypes=[ctypes.POINTER(Blob),ctypes.c_void_p,ctypes.c_void_p,ctypes.c_void_p,
                      ctypes.c_void_p,wintypes.DWORD,ctypes.POINTER(Blob)]
    decrypt.restype=wintypes.BOOL
    if not decrypt(ctypes.byref(Blob(len(buf),buf)),None,None,None,None,1,ctypes.byref(out)):
        raise ValueError("当前 Windows 用户无法解密此密钥。")
    try:
        return ctypes.string_at(out.ptr,out.size).decode("utf-16-le")
    finally:
        ctypes.memset(out.ptr,0,out.size)
        ctypes.windll.kernel32.LocalFree(out.ptr)


def groups_for(store,uid,plan):
    groups={}
    for ident,key in plan["series"]:
        data=store.snapshot(uid,ident)
        rows=sorted((r for r in data["rows"] if series_key(r)==tuple(key)),key=lambda r:r["period"])
        if not rows:
            raise ValueError("已选序列不存在。")
        selected=analysis(rows,plan["start"],plan["end"])
        if not selected:
            raise ValueError(f"{rows[0]['name']} 在所选范围内没有观测值。")
        title=f"{rows[0]['name']} · {key[1]} · {key[2]} · {key[0]}期/年 · v{ident}"
        groups[title]=selected
    if not groups:
        raise ValueError("请先在经济分析中选择指标。")
    return groups


def ask_public(store, conf, plan, question, history):
    # Re-read through public-only authorization; private rows and saved private notes never enter the request.
    groups=groups_for(store,None,plan)
    if not question.strip():
        raise ValueError("请填写研究问题。")
    evidence={}
    for rows in groups.values():
        for r in rows:
            evidence[f"S{len(evidence)+1}"]={k:r.get(k) for k in ("name","period","value","unit","source","url","method","yoy","pop")}
    if len(evidence)>220:
        raise ValueError("请将范围缩小至 220 条观测以内。")
    messages=[{"role":"system","content":"你是经济研究助手。只能依据本次 evidence，经济概念可作一般性解释。资料不足以判断原因时明确说明。仅返回 JSON 对象，paragraphs 为数组，每项含 text 和 refs（本次 S 编号列表）。正文只写定性描述，不写阿拉伯数字；程序附上精确数值和来源。每段至少引用一个来源。"},
              {"role":"user","content":json.dumps({"question":question,"public_dialogue":history[-4:],"evidence":evidence},ensure_ascii=False)}]
    req=Request("https://api.deepseek.com/chat/completions",
                data=json.dumps({"model":conf["model"],"messages":messages,"response_format":{"type":"json_object"},
                                 "max_tokens":2400,"stream":False}).encode(),
                headers={"Content-Type":"application/json","Authorization":"Bearer "+api_key(conf["key_file"])})
    try:
        with urlopen(req,timeout=75) as res:
            content=json.load(res)["choices"][0]["message"]["content"]
    except HTTPError as exc:
        raise ValueError(f"DeepSeek HTTP {exc.code}，请检查模型、密钥或余额。") from exc
    parts=json.loads(content)["paragraphs"]
    if not isinstance(parts,list) or not 1<=len(parts)<=12:
        raise ValueError("模型未给出可核验的段落。")
    result=[]
    for p in parts:
        body=p["text"].strip()
        ids=p["refs"]
        if not body or any(ch.isdecimal() for ch in body) or not isinstance(ids,list) or not ids or any(k not in evidence for k in ids):
            raise ValueError("模型未遵循引用或数值约束，请重试。")
        result.append(body)
        for k in dict.fromkeys(ids):
            r=evidence[k]
            result.append(f"[{k}] {r['name']} · {r['period']} · {r['value']:g} {r['unit']} · {r['source']} {r['url']}")
    return "\n".join(result)


def update_topic(store, topic):
    latest=next(r for r in store.catalog(None) if r["topic"]==topic)
    existing=store.snapshot(None,latest["id"])["releases"]
    with ThreadPoolExecutor(max_workers=3) as pool:
        try:
            releases=nbs.refresh_from(topic,existing,lambda urls:list(pool.map(nbs.fetch,urls)))
        except nbs.BrowserRequired:
            releases=nbs.refresh_from(topic,existing,lambda urls:list(pool.map(edge_read,urls)))
    ident,changed=store.publish(None,topic,TOPICS[topic][1],official(topic,releases))
    return f"{topic} · {releases[-1]['period']} · v{ident} · "+("已更新" if changed else "已是当前版本")


def edge_read(url):
    paths=[Path(os.environ.get(k,"."))/"Microsoft/Edge/Application/msedge.exe" for k in ("ProgramFiles(x86)","ProgramFiles")]
    edge=next((p for p in paths if p.is_file()),None)
    if not edge:
        raise ValueError("国家统计局本次访问需要本机 Microsoft Edge。")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        result=subprocess.run([str(edge),"--headless","--disable-gpu","--no-first-run","--disable-extensions",
                              "--user-data-dir="+profile,"--virtual-time-budget=9000","--dump-dom",url],
                              capture_output=True,timeout=50,creationflags=subprocess.CREATE_NO_WINDOW)
    html=result.stdout.decode("utf-8",errors="replace")
    if result.returncode or len(html)>3_000_000 or "国家统计局" not in html:
        raise ValueError("官方页面暂时无法读取。")
    return html
