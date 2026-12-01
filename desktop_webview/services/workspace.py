"""Workspace service: dataset catalog and the home-page indicator band.

Reads the same SQLite workspace the Tk client uses. Every figure here is derived
from a stored snapshot; nothing is synthesised for display.
"""
import json
import re
import sqlite3
import threading
from contextlib import closing
from pathlib import Path

INDICATOR_CODES = {
    "gdp": ("国内生产总值 GDP", "亿元"),
    "cpi_yoy": ("CPI 官方同比", "%"),
    "ppi_yoy": ("工业生产者出厂价格 PPI 同比", "%"),
    "industrial": ("全部工业增加值", "亿元"),
    "industrial_yoy": ("规模以上工业增加值实际增速", "%"),
}

MINUS = "\u2212"


def group_number(value: float, digits: int) -> str:
    """Group thousands with the same precision the release carries.

    Floats from SQLite are re-rendered through Decimal-free formatting so that
    387911.0 prints as "387,911" and 100509.1 keeps its tenth.
    """
    text = f"{value:,.{digits}f}"
    if digits and "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def signed_percent(value: float, digits: int = 2) -> str:
    sign = "+" if value > 0 else MINUS if value < 0 else ""
    return f"{sign}{abs(value):.{digits}f}%"


def signed_points(value: float, digits: int = 1) -> str:
    sign = "+" if value > 0 else MINUS if value < 0 else ""
    return f"{sign}{abs(value):.{digits}f}"


def period_step(period: str) -> int:
    """4 for quarters, 12 for months, 1 for years — the stride used for YoY bases."""
    if re.fullmatch(r"[0-9]{4}-Q[1-4]", period):
        return 4
    if re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", period):
        return 12
    return 1


def period_index(period: str) -> int:
    step = period_step(period)
    if step == 4:
        return int(period[:4]) * 4 + int(period[-1]) - 1
    if step == 12:
        return int(period[:4]) * 12 + int(period[-2:]) - 1
    return int(period)


class Workspace:
    """Opens a fresh SQLite connection per call.

    The WebView host invokes bridge methods from a worker thread, and a sqlite3
    connection may not cross threads. Opening per call is the cheapest correct
    answer: the catalog query is a handful of rows and connection setup is
    sub-millisecond against a local WAL database.
    """

    def __init__(self, path: Path):
        self.path = Path(path)
        self._seed_lock = threading.Lock()

    def _connect(self) -> sqlite3.Connection:
        if not self.path.is_file():
            raise RuntimeError("工作区数据库尚未初始化 / Workspace database is not initialised")
        connection = sqlite3.connect(self.path.resolve().as_uri() + "?mode=ro", uri=True, timeout=10)
        connection.row_factory = sqlite3.Row
        return connection

    def catalog(self, limit: int = 200, uid=None) -> list[dict]:
        """Datasets visible to a guest, newest first."""
        if not 1 <= limit <= 500:
            raise ValueError("limit must be between 1 and 500")
        with closing(self._connect()) as connection:
            rows = connection.execute(
                "select id, title, owner, topic, created, payload from snapshot "
                "where owner is null or owner=(select id from account where id=? and enabled=1) "
                "order by id desc limit ?",
                (uid, limit),
            ).fetchall()
            result = []
            for row in rows:
                data = json.loads(row["payload"]).get("rows", [])
                periods = sorted({item["period"] for item in data})
                result.append({
                    "id": row["id"],
                    "title": row["title"],
                    "topic": row["topic"],
                    "private": row["owner"] is not None,
                    "categories": sorted({item.get("category", "") for item in data} - {""}),
                    "keywords": " ".join(sorted({str(item.get(key, "")) for item in data
                                                 for key in ("name", "category", "tags", "period", "source", "code")})),
                    "created": row["created"],
                    "observations": len(data),
                    "codes": sorted({item["code"] for item in data}),
                    "firstPeriod": periods[0] if periods else None,
                    "lastPeriod": periods[-1] if periods else None,
                })
        return result

    def snapshot(self, dataset_id: int, uid=None) -> dict:
        if not isinstance(dataset_id, int) or dataset_id <= 0:
            raise ValueError("dataset_id must be a positive integer")
        with closing(self._connect()) as connection:
            row = connection.execute(
                "select id, title, topic, payload from snapshot where id=? and "
                "(owner is null or owner=(select id from account where id=? and enabled=1))",
                (dataset_id, uid),
            ).fetchone()
        if row is None:
            raise ValueError("dataset not found")
        data = json.loads(row["payload"])
        return {"id": row["id"], "title": row["title"], "topic": row["topic"], **data}

    # -- the home page band ---------------------------------------------------
    def _latest_topic_rows(self, connection, topic: str) -> list[dict]:
        row = connection.execute(
            "select payload from snapshot where owner is null and topic=? order by id desc limit 1",
            (topic,),
        ).fetchone()
        if row is None:
            return []
        return json.loads(row["payload"]).get("rows", [])

    def indicators(self) -> dict:
        """Four headline indicators, each traceable to a release row."""
        with closing(self._connect()) as connection:
            gdp_rows = [r for r in self._latest_topic_rows(connection, "gdp") if r["code"] == "gdp"]
            cpi_rows = [r for r in self._latest_topic_rows(connection, "cpi") if r["code"] == "cpi_yoy"]
            annual = [r for r in self._latest_topic_rows(connection, "annual")]

        metrics = []
        if gdp_rows:
            gdp_rows.sort(key=lambda r: period_index(r["period"]))
            latest = gdp_rows[-1]
            base_index = period_index(latest["period"]) - 4
            base = next((r for r in gdp_rows if period_index(r["period"]) == base_index), None)
            growth = (latest["value"] / base["value"] - 1) * 100 if base and base["value"] else None
            series = []
            for row in gdp_rows[-8:]:
                index = period_index(row["period"]) - 4
                peer = next((r for r in gdp_rows if period_index(r["period"]) == index), None)
                if peer and peer["value"]:
                    series.append({"label": row["period"], "value": round((row["value"] / peer["value"] - 1) * 100, 2)})
            metrics.append({
                "id": "gdp",
                "name": ["GDP · 国内生产总值", "GDP · Gross domestic product"],
                "unit": ["亿元", "100m yuan"],
                "value": group_number(latest["value"], 0),
                "delta": {"text": signed_percent(growth), "label": ["名义同比 · 未季调", "Nominal YoY, unadjusted"]} if growth is not None else None,
                "period": [f'{latest["period"]} · 初步核算表 1', f'{latest["period"]} · Preliminary release, table 1'],
                "source": {"label": ["国家统计局", "National Bureau of Statistics"], "date": latest["date"], "url": latest["url"]},
                "frequency": ["季度", "Quarterly"],
                "series": series,
            })

        if cpi_rows:
            cpi_rows.sort(key=lambda r: period_index(r["period"]))
            latest = cpi_rows[-1]
            metrics.append({
                "id": "cpi",
                "name": ["CPI · 居民消费价格", "CPI · Consumer prices"],
                "unit": ["指数点", "index points"],
                "value": f'{100 + latest["value"]:.1f}',
                "delta": {"text": signed_percent(latest["value"]), "label": ["官方同比", "Official YoY"]},
                "period": [f'{latest["period"]} · 月度发布', f'{latest["period"]} · Monthly release'],
                "source": {"label": ["国家统计局", "National Bureau of Statistics"], "date": latest["date"], "url": latest["url"]},
                "note": ["指数由 100＋官方同比推算", "Index derived as 100 + official change"],
                "frequency": ["月度", "Monthly"],
                "series": [{"label": row["period"], "value": row["value"]} for row in cpi_rows[-12:]],
            })

        def annual_series(code: str) -> list[dict]:
            rows = sorted((r for r in annual if r["code"] == code), key=lambda r: r["period"])
            return [{"label": r["period"], "value": r["value"]} for r in rows]

        ppi = annual_series("ppi_yoy")
        if ppi:
            latest, previous = ppi[-1], (ppi[-2] if len(ppi) > 1 else None)
            metrics.append({
                "id": "ppi",
                "name": ["PPI · 工业生产者出厂价格", "PPI · Producer prices"],
                "unit": ["同比", "YoY"],
                "value": signed_percent(latest["value"]),
                "delta": {"text": signed_points(latest["value"] - previous["value"]), "label": [f'较 {previous["label"]} 年 · 个百分点', f'vs {previous["label"]} · percentage points']} if previous else None,
                "period": [f'{latest["label"]} 年 · 统计公报', f'{latest["label"]} · Annual communiqué'],
                "source": self._annual_source(annual, "ppi_yoy"),
                "frequency": ["年度", "Annual"],
                "series": ppi,
            })

        industrial = annual_series("industrial")
        if industrial:
            latest, previous = industrial[-1], (industrial[-2] if len(industrial) > 1 else None)
            growth_rows = {r["period"]: r["value"] for r in annual if r["code"] == "industrial_yoy"}
            nominal = (latest["value"] / previous["value"] - 1) * 100 if previous and previous["value"] else None
            metrics.append({
                "id": "industrial",
                "name": ["工业增加值 · 全部工业", "Industrial value added"],
                "unit": ["亿元", "100m yuan"],
                "value": group_number(latest["value"], 0),
                "delta": {"text": signed_percent(nominal), "label": ["名义同比 · 现价", "Nominal YoY, current prices"]} if nominal is not None else None,
                "period": [f'{latest["label"]} 年 · 统计公报', f'{latest["label"]} · Annual communiqué'],
                "source": self._annual_source(annual, "industrial"),
                "note": ([f'官方实际增速 {growth_rows[latest["label"]]}%（规模以上工业）', f'Official real growth {growth_rows[latest["label"]]}% (above-scale industry)'] if latest["label"] in growth_rows else None),
                "frequency": ["年度", "Annual"],
                "series": industrial,
            })

        dates = [m["source"]["date"] for m in metrics if m.get("source", {}).get("date")]
        return {"metrics": metrics, "asOf": max(dates) if dates else None}

    @staticmethod
    def _annual_source(rows: list[dict], code: str) -> dict:
        sample = next((r for r in rows if r["code"] == code), None)
        if not sample:
            return {"label": ["国家统计局年度公报", "Annual communiqué"], "date": None, "url": ""}
        return {"label": ["国家统计局年度公报", "Annual communiqué"], "date": sample["date"], "url": sample["url"]}
