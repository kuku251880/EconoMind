import math
import re
from statistics import fmean


def period_key(period):
    match = re.fullmatch(r"([1-9]\d{3})(?:-(?:Q([1-4])|(0[1-9]|1[0-2])))?", period)
    if not match:
        raise ValueError("期次格式须为 YYYY、YYYY-Q1 或 YYYY-MM。")
    year, quarter, month = match.groups()
    step = 4 if quarter else 12 if month else 1
    return step, int(year)*step + int(quarter or month or 1)-1


def label(step, number):
    year, part = divmod(number, step)
    return str(year) + (f"-Q{part+1}" if step==4 else f"-{part+1:02d}" if step==12 else "")


def analysis(rows, start="", end=""):
    if start and end and start > end:
        raise ValueError("开始期次晚于结束期次。")
    freq = period_key(rows[0]["period"])[0]
    for bound in (start,end):
        if bound and period_key(bound)[0] != freq:
            raise ValueError("筛选期次与指标频率不一致。")
    values = {period_key(r["period"])[1]:r["value"] for r in rows}
    out = []
    for row in rows:
        p = row["period"]
        if (start and p<start) or (end and p>end):
            continue
        ix = period_key(p)[1]
        def rate(lag):
            base = values.get(ix-lag)
            if base in (None,0) or row["kind"] != "level":
                return None
            return (row["value"]/base-1)*100
        out.append(dict(row,yoy=rate(freq),pop=rate(1) if freq>1 else None))
    return out


def forecast(rows):
    values = {period_key(r["period"])[1]:r["value"] for r in rows}
    if not values:
        raise ValueError("请选择包含观测值的时间范围。")
    freq = period_key(rows[0]["period"])[0]
    def fit(t):
        if any(i not in values for i in range(t-4,t)):
            return None
        sample = [values[i] for i in range(t-4,t)]
        slope = sum((i-1.5)*v for i,v in enumerate(sample))/5
        return sample[-1], fmean(sample)+2.5*slope
    points = []
    for t, actual in sorted(values.items()):
        pair = fit(t)
        if pair:
            points.append((label(freq,t),actual,*pair))
    metrics = []
    for col in (2,3):
        errors = [abs(p[1]-p[col]) for p in points]
        metrics.append((fmean(errors),math.sqrt(fmean(v*v for v in errors))) if errors else (None,None))
    t = max(values)+1
    return points,metrics,label(freq,t),fit(t)
