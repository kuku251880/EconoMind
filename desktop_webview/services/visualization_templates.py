"""Store chart configuration in a separate Preview SQLite database."""
from contextlib import closing
import json
from pathlib import Path
import re
import sqlite3

_PERIOD = re.compile(r"(?!0000)[0-9]{4}(?:-(?:Q[1-4]|0[1-9]|1[0-2]))?")


def validate(name, config):
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
        raise ValueError("模板名称需为 1–80 个字符")
    if (not isinstance(config, dict) or set(config) - {"overrides"} !=
            {"version", "selected", "filters", "kind", "layout", "compare", "legend"}
            or type(config["version"]) is not int or config["version"] != 1
            or config["kind"] not in ("line", "bar", "area", "pie") or config["layout"] not in ("grid", "stack")
            or type(config["compare"]) is not bool or type(config["legend"]) is not bool):
        raise ValueError("图表配置无效")
    overrides = config.get("overrides", {})
    if (not isinstance(overrides, dict) or len(overrides) > 100
            or any(len(key) > 4096 or kind not in ("line", "bar", "area", "pie") for key, kind in overrides.items())):
        raise ValueError("单图配置无效")
    filters = config["filters"]
    if (not isinstance(filters, dict) or set(filters) != {"start", "end", "region", "source", "frequency"}
            or any(not isinstance(value, str) or len(value) > 200 for value in filters.values())
            or filters["frequency"] not in ("", "annual", "quarterly", "monthly")
            or any(filters[key] and not _PERIOD.fullmatch(filters[key]) for key in ("start", "end"))):
        raise ValueError("筛选配置无效")
    selected = config["selected"]
    if not isinstance(selected, list) or len(selected) > 100:
        raise ValueError("指标选择无效")
    for entry in selected:
        if (not isinstance(entry, dict) or set(entry) != {"datasetId", "key"}
                or type(entry["datasetId"]) is not int or not 1 <= entry["datasetId"] <= 2_147_483_647
                or not isinstance(entry["key"], str) or not 1 <= len(entry["key"]) <= 4096):
            raise ValueError("指标引用无效")
    return name.strip()


class VisualizationTemplates:
    def __init__(self, workspace):
        path = Path(workspace)
        self._path = path.with_name(path.stem + ".visualization.sqlite3")

    def list(self):
        if not self._path.is_file():
            return []
        with closing(sqlite3.connect(self._path, timeout=10)) as db:
            table = db.execute("select 1 from sqlite_master where name='visualization_template'").fetchone()
            if not table:
                return []
            rows = db.execute("select name, config from visualization_template order by name collate nocase").fetchall()
            return [{"name": name, "config": json.loads(config)} for name, config in rows]

    def save(self, name, config):
        name = validate(name, config)
        with closing(sqlite3.connect(self._path, timeout=10)) as db, db:
            db.execute("begin immediate")
            db.execute("create table if not exists visualization_template (name text primary key, config text not null)")
            db.execute("insert into visualization_template values (?,?) on conflict(name) do update set config=excluded.config",
                       (name, json.dumps(config, ensure_ascii=False)))
        return {"name": name, "config": config}
