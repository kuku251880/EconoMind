"""Host-side workflows shared with the Tk workspace, with no Tk dependency."""
from __future__ import annotations

import csv
import json
import logging
import os
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from tempfile import NamedTemporaryFile

from ..runtime import paths

log = logging.getLogger(__name__)


def text(value, maximum, *, required=False):
    if not isinstance(value, str) or len(value) > maximum or (required and not value.strip()):
        raise ValueError(f"请输入有效内容（最多 {maximum} 个字符） / Enter valid text (up to {maximum} characters).")
    return value


def positive(value):
    if type(value) is not int or not 1 <= value <= 2_147_483_647:
        raise ValueError("版本或记录编号无效 / Invalid record ID.")
    return value


def checked_plan(plan):
    from ..core.metrics import period_key

    if not isinstance(plan, dict) or set(plan) != {"series", "start", "end"}:
        raise ValueError("研究范围无效 / Invalid research scope.")
    start, end = (text(plan[key], 7) for key in ("start", "end"))
    for bound in (start, end):
        if bound:
            period_key(bound)
    refs = plan["series"]
    if not isinstance(refs, list) or not 1 <= len(refs) <= 6:
        raise ValueError("请选择 1–6 个序列 / Select 1–6 series.")
    seen = set()
    for ref in refs:
        if not isinstance(ref, list) or len(ref) != 2:
            raise ValueError("序列无效 / Invalid series.")
        ident, key = ref
        positive(ident)
        if (not isinstance(key, list) or len(key) != 4 or type(key[3]) is not int
                or key[3] not in (1, 4, 12)):
            raise ValueError("序列无效 / Invalid series.")
        for part in key[:3]:
            text(part, 1024)
        pair = (ident, tuple(key))
        if pair in seen:
            raise ValueError("研究范围含重复序列 / Duplicate series.")
        seen.add(pair)
    return plan


class DesktopFeatures:
    def __init__(self, database):
        self._path = database
        self._session_lock = threading.RLock()
        self._update_lock = threading.Lock()
        self._export_lock = threading.Lock()
        self._research_lock = threading.Lock()
        self._uid = None
        self._epoch = 0
        self._import = None
        self._import_generation = 0
        self._dialogue = None
        self._stop = threading.Event()

    @contextmanager
    def _open_store(self):
        from ..core.store import Store

        store = Store(self._path)
        try:
            yield store
        finally:
            store.db.close()

    def _config(self):
        from ..core.services import config

        path = paths.config_path()
        if path.is_file():
            return config(path)
        if os.environ.get("ECONOMIND_CONFIG"):
            return config(path)
        return {"hours": 24, "model": "deepseek-flash", "key_file": path.parent / ".env.deepseek.dpapi"}

    def identity(self, db):
        uid = self._uid
        user = db.user(uid) if uid is not None else None
        return dict(user) if user is not None else None

    def _switch(self, uid):
        self._uid = uid
        self._epoch += 1
        self._import = None
        self._dialogue = None

    def status(self):
        with self._session_lock, self._open_store() as db:
            return self.identity(db)

    def authenticate(self, email, password, register):
        email, password = text(email, 254, required=True), text(password, 512, required=True)
        if type(register) is not bool:
            raise ValueError("登录操作无效 / Invalid sign-in action.")
        with self._session_lock, self._open_store() as db:
            uid = db.register(email, password) if register else db.login(email, password)
            self._switch(uid)
            return self.identity(db)

    def sign_out(self):
        with self._session_lock:
            self._switch(None)

    def rename(self, name):
        name = text(name, 80, required=True).strip()
        with self._session_lock, self._open_store() as db:
            user = db.require(self._uid)
            with db.db:
                db.db.execute("update account set name=? where id=?", (name, user["id"]))
            return self.identity(db)

    def password(self, current, new):
        with self._session_lock, self._open_store() as db:
            db.change_password(self._uid, text(current, 512), text(new, 512))
            self._switch(None)

    def _groups(self, db, plan, *, public=False):
        from ..core.services import groups_for

        plan = checked_plan(plan)
        groups = {}
        for ref in plan["series"]:
            one = groups_for(db, None if public else self._uid, dict(plan, series=[ref]))
            rows = next(iter(one.values()))
            title = f"{rows[0]['name']} · {ref[1][1]} · {ref[1][2]} · {ref[1][3]} 期/年 · {ref[1][0]} · v{ref[0]}"
            groups[title] = rows
        return groups

    def analysis(self, plan):
        from ..core.reports import summary

        with self._session_lock, self._open_store() as db:
            groups = self._groups(db, plan)
            return {"summary": summary(groups), "series": [
                {"title": title, "datasetId": ref[0], "rows": rows}
                for ref, (title, rows) in zip(plan["series"], groups.items(), strict=True)
            ]}

    def forecast(self, plan):
        from ..core.metrics import forecast

        with self._session_lock, self._open_store() as db:
            groups = self._groups(db, plan)
            return [forecast(rows) for rows in groups.values()]

    def local_query(self, plan, question, english):
        from ..core.reports import fmt, summary

        query = text(question, 4000, required=True).strip().casefold()
        if type(english) is not bool:
            raise ValueError("Invalid language.")
        with self._session_lock, self._open_store() as db:
            groups = self._groups(db, plan)
            lines = []
            for title, rows in groups.items():
                if any(term in query for term in ("最高", "最大", "峰", "max", "highest")):
                    row = max(rows, key=lambda item: item["value"])
                elif any(term in query for term in ("最低", "最小", "min", "lowest")):
                    row = min(rows, key=lambda item: item["value"])
                elif any(term in query for term in ("最新", "末期", "latest", "同比", "环比", "growth", "变化", "趋势", "trend")):
                    row = rows[-1]
                    lines.append(summary({title: rows}))
                else:
                    return ("Local queries support highest, lowest, latest and trend."
                            if english else "本地查询支持最高、最低、最新与趋势。")
                lines.append(f"{row['name']} · {row['period']} · {fmt(row['value'])} {row['unit']} · {row['source']} {row['url']}")
            return "\n".join(lines)

    def ask(self, plan, question):
        from ..core.services import ask_public

        question = text(question, 4000, required=True).strip()
        if not self._research_lock.acquire(blocking=False):
            raise ValueError("已有 DeepSeek 请求正在运行 / A DeepSeek request is already running.")
        try:
            with self._session_lock:
                epoch = self._epoch
                key = json.dumps(checked_plan(plan), sort_keys=True)
                previous = self._dialogue
                history = previous[1][:] if previous and previous[0] == key else []
            with self._open_store() as db:
                answer = ask_public(db, self._config(), plan, question, history)
            with self._session_lock:
                if epoch != self._epoch:
                    raise ValueError("账号已切换 / The account changed.")
                self._dialogue = (key, [*history[-2:], question, answer])
                return answer
        finally:
            self._research_lock.release()

    def library(self):
        with self._session_lock, self._open_store() as db:
            return [{key: row[key] for key in ("id", "kind", "title", "created")}
                    for row in db.library(self._uid)]

    def save(self, kind, title, plan, notes, chart):
        from .visualization_templates import validate

        if kind not in ("方案", "收藏", "仪表盘", "报告"):
            raise ValueError("保存类型无效 / Invalid saved item type.")
        title = text(title, 120, required=True).strip()
        with self._session_lock, self._open_store() as db:
            db.require(self._uid)
            if chart is not None:
                if kind != "仪表盘":
                    raise ValueError("此项目不支持图表配置 / Unsupported chart configuration.")
                validate(title[:80], chart)
                for series in chart["selected"]:
                    db.snapshot(self._uid, series["datasetId"])
            if plan is not None or chart is None:
                self._groups(db, plan)
            return db.save(self._uid, kind, title, {"plan": plan, "chart": chart,
                          "notes": text(notes, 200000) if kind == "报告" else ""})

    def restore(self, ident):
        with self._session_lock, self._open_store() as db:
            row = next((row for row in db.library(self._uid) if row["id"] == positive(ident)), None)
            if not row:
                raise ValueError("找不到已保存项目 / Saved item not found.")
            data = json.loads(row["payload"])
            plan = data.get("plan")
            legacy_display = {"mode": plan.get("mode", "line"), "charts": plan.get("charts", {})} if plan else None
            if plan is not None:
                plan = {key: plan[key] for key in ("series", "start", "end")}
                self._groups(db, plan)
            return {"kind": row["kind"], "plan": plan, "notes": data.get("notes", ""),
                    "chart": data.get("chart"), "legacyDisplay": legacy_display}

    @staticmethod
    def _file_dialog(window, mode, **options):
        if window is None:
            raise ValueError("桌面窗口尚未就绪 / The desktop window is not ready.")
        host = window.native
        if host is None or not host.InvokeRequired:
            return window.create_file_dialog(mode, **options)
        from System import Action

        selected = []
        host.Invoke(Action(lambda: selected.append(window.create_file_dialog(mode, **options))))
        return selected[0] if selected else None

    def choose_import(self, window):
        from webview import FileDialog

        with self._session_lock, self._open_store() as db:
            db.require(self._uid)
            epoch = self._epoch
        chosen = self._file_dialog(window, FileDialog.OPEN, file_types=("CSV and Excel (*.csv;*.xlsx;*.xls)",))
        if not chosen:
            return None
        path = Path(chosen[0])
        with self._session_lock:
            self._check_epoch(epoch)
            token = secrets.token_urlsafe()
            self._import = (token, path, None)
            return {"token": token, "title": path.stem}

    def _check_epoch(self, epoch):
        if epoch != self._epoch:
            raise ValueError("账号已切换 / The account changed.")

    def preview_import(self, token, values):
        from ..core.datahub import clean, read_file

        with self._session_lock, self._open_store() as db:
            db.require(self._uid)
            if not self._import or token != self._import[0]:
                raise ValueError("请重新选择文件 / Choose the file again.")
            epoch, path = self._epoch, self._import[1]
            self._import_generation += 1
            generation = self._import_generation
            self._import = (token, path, None)
        fields = {"title", "source", "region", "unit", "method", "category", "tags"}
        if not isinstance(values, dict) or values.keys() != fields:
            raise ValueError("导入字段无效 / Invalid import fields.")
        defaults = {key: text(value, 512).strip() for key, value in values.items()}
        title = text(defaults.pop("title"), 120, required=True)
        data = clean(read_file(path), defaults)
        with self._session_lock:
            self._check_epoch(epoch)
            if not self._import or self._import[0] != token or generation != self._import_generation:
                raise ValueError("请重新选择文件 / Choose the file again.")
            self._import = (token, path, (title, data))
        return {"title": title, "observations": len(data["rows"]), "quality": data["quality"]}

    def commit_import(self, token):
        with self._session_lock, self._open_store() as db:
            uid = db.require(self._uid)["id"]
            if not self._import or token != self._import[0] or self._import[2] is None:
                raise ValueError("请先校验文件 / Validate the file first.")
            title, data = self._import[2]
            ident, changed = db.publish(uid, "file:" + title, title, data)
            self._import = None
            if changed:
                db.log("import", f"observations={len(data['rows'])}, quality={data['quality']}")
            return ident

    def metadata(self, ident, category, tags):
        category, tags = text(category, 120).strip(), text(tags, 512).strip()
        with self._session_lock, self._open_store() as db:
            uid = db.require(self._uid)["id"]
            entry = next((row for row in db.catalog(uid) if row["id"] == positive(ident) and row["owner"] == uid), None)
            if not entry:
                raise ValueError("只能编辑自己的导入版本 / Edit only your own imported versions.")
            data = db.snapshot(uid, ident)
            for row in data["rows"]:
                row["category"] = category or row["category"]
                row["tags"] = tags
            return db.publish(uid, entry["topic"], entry["title"], data)[0]

    def _export(self, window, ext, name, write, epoch):
        from webview import FileDialog

        chosen = self._file_dialog(window, FileDialog.SAVE, save_filename=f"{name}.{ext}",
                                           file_types=(f"{ext.upper()} (*.{ext})",))
        if not chosen:
            return False
        output = Path(chosen[0] if isinstance(chosen, (tuple, list)) else chosen)
        if not output.suffix:
            output = output.with_suffix("." + ext)
        if output.suffix.casefold() != "." + ext:
            raise ValueError(f"Please choose a .{ext} file.")
        with NamedTemporaryFile(dir=output.parent, suffix="." + ext, delete=False) as file:
            temp = Path(file.name)
        try:
            with self._export_lock:
                write(temp)
            with self._session_lock:
                self._check_epoch(epoch)
                output_guard = output.resolve()
                workspace = Path(self._path).resolve()
                if str(output_guard).casefold().startswith(str(workspace).casefold()):
                    raise ValueError("请选择工作区数据库以外的文件 / Choose a file outside the workspace database.")
                temp.replace(output)
        finally:
            temp.unlink(missing_ok=True)
        return True

    def export_template(self, window):
        from ..core.datahub import FIELDS

        def write(path):
            with path.open("w", encoding="utf-8-sig", newline="") as output:
                writer = csv.writer(output)
                writer.writerow(FIELDS)
                writer.writerow(["sales", "示例销售额", "2025-Q1", 100, "万元", "模拟地区", "教学样例",
                                 "", "", "当季名义金额", "行业", "教学", "level"])
        return self._export(window, "csv", "EconoMind-template", write, self._epoch)

    def export_dataset(self, window, ident):
        from ..core.reports import export_csv

        with self._session_lock, self._open_store() as db:
            epoch = self._epoch
            rows = db.snapshot(self._uid, positive(ident))["rows"]
        return self._export(window, "csv", f"EconoMind-v{ident}", lambda path: export_csv(path, {"data": rows}), epoch)

    def export_report(self, window, ext, plan, notes):
        from ..core.reports import excel, export_csv, pdf

        if ext not in ("pdf", "xlsx", "csv"):
            raise ValueError("导出格式无效 / Invalid export format.")
        notes = text(notes, 200000)
        with self._session_lock, self._open_store() as db:
            epoch = self._epoch
            groups = self._groups(db, plan)

        def write(path):
            if ext == "csv":
                export_csv(path, groups)
            else:
                {"pdf": pdf, "xlsx": excel}[ext](path, groups, notes)
        return self._export(window, ext, "EconoMind-report", write, epoch)

    def admin(self):
        from ..core.datahub import TOPICS

        with self._session_lock, self._open_store() as db:
            db.require(self._uid, True)
            return {
                "sqlite": sqlite3.sqlite_version,
                "integrity": db.db.execute("pragma quick_check").fetchone()[0],
                "privateVersions": db.db.execute("select count(*) from snapshot where owner is not null").fetchone()[0],
                "hours": self._config()["hours"],
                "topics": [{"key": key, "title": title, "enabled": db.setting("enabled:" + key, "1") == "1",
                            "checked": float(db.setting("checked:" + key, "0"))}
                           for key, (_, title) in TOPICS.items()],
                "accounts": [dict(row) for row in db.db.execute("select id,email,admin,enabled from account order by id")],
                "events": [dict(row) for row in db.db.execute("select time,kind,detail from event order by id desc limit 100")],
            }

    def update_enabled(self, topic, enabled):
        from ..core.datahub import TOPICS

        if not isinstance(topic, str) or topic not in TOPICS or type(enabled) is not bool:
            raise ValueError("更新设置无效 / Invalid update setting.")
        with self._session_lock, self._open_store() as db:
            db.require(self._uid, True)
            db.configure("enabled:" + topic, str(int(enabled)))

    def manage(self, ident, field):
        with self._session_lock, self._open_store() as db:
            db.manage(self._uid, positive(ident), field)

    def check(self, topic):
        from ..core.datahub import TOPICS

        if not isinstance(topic, str) or topic not in TOPICS:
            raise ValueError("官方专题无效 / Invalid official topic.")
        with self._session_lock, self._open_store() as db:
            db.require(self._uid, True)
        return self._refresh(topic)

    def _refresh(self, topic):
        from ..core.services import update_topic

        if not self._update_lock.acquire(blocking=False):
            raise ValueError("已有官方更新检查正在运行 / An update check is already running.")
        try:
            with self._open_store() as db:
                try:
                    result = update_topic(db, topic)
                    db.configure("checked:" + topic, str(time.time()))
                    db.log("update", result)
                    return result
                except Exception:
                    db.configure("retry:" + topic, str(time.time()))
                    db.log("update_error", f"{topic} · 官方来源暂时无法读取 / Official source unavailable")
                    raise
        finally:
            self._update_lock.release()

    def start_updates(self):
        threading.Thread(target=self._schedule, name="economind-nbs", daemon=True).start()

    def stop_updates(self):
        self._stop.set()

    def _schedule(self):
        from backend.publication_calendar import publication_window
        from ..core.datahub import TOPICS

        delay = 6
        while not self._stop.wait(delay):
            delay = 60
            try:
                hours = self._config()["hours"]
                if not hours or self._update_lock.locked():
                    continue
                with self._open_store() as db:
                    for topic in TOPICS:
                        if db.setting("enabled:" + topic, "1") != "1":
                            continue
                        last = float(db.setting("checked:" + topic, "0"))
                        retry = float(db.setting("retry:" + topic, "0"))
                        release, _ = publication_window(topic, datetime.now(UTC))
                        if time.time() - retry >= 1800 and (last < release.timestamp() or time.time() - last >= hours * 3600):
                            self._refresh(topic)
                            break
            except Exception:
                log.warning("Scheduled official data check failed", exc_info=True)
