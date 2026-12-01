"""Isolated migration regression checks using the original SQLite and file formats."""
import csv
import json
import logging
import os
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from desktop_webview.bridge import Api
from desktop_webview.services.bootstrap import ensure_workspace


class DesktopFeatureTests(unittest.TestCase):
    def setUp(self):
        scratch = self.enterContext(tempfile.TemporaryDirectory())
        self.folder = Path(scratch)
        self.database = self.folder / "isolated.sqlite3"
        with patch.dict(os.environ, {"ECONOMIND_WEBVIEW_DATABASE": str(self.database)}):
            ensure_workspace(logging.getLogger(__name__))
        self.api = Api(self.database)
        self.api._window = Mock(native=None)
        self.gdp = next(item for item in self.ok(self.api.catalog(500)) if item["topic"] == "gdp")
        self.plan = {"series": [[self.gdp["id"], ["gdp", "中国", "亿元", 4]]], "start": "", "end": ""}

    def ok(self, result):
        self.assertTrue(result["ok"], result)
        return result["data"]

    def failed(self, result):
        self.assertFalse(result["ok"], result)
        return result["error"]

    def account(self, name, register=True, password="example-password"):
        return self.ok(self.api.authenticate(f"{name}@example.invalid", password, register))

    def new_input(self, path, rows):
        if path.suffix == ".csv":
            with path.open("w", encoding="utf-8-sig", newline="") as file:
                csv.writer(file).writerows(rows)
        elif path.suffix == ".xls":
            # BIFF2 worksheet with legacy LABEL and NUMBER cells.
            def record(kind, content=b""):
                return struct.pack("<HH", kind, len(content)) + content

            cells = [record(0x0009, struct.pack("<HH", 0, 0x0010))]
            for i, row in enumerate(rows):
                for j, value in enumerate(row):
                    head = struct.pack("<HH3s", i, j, bytes(3))
                    if isinstance(value, str):
                        raw = value.encode("ascii")
                        cells.append(record(4, head + bytes([len(raw)]) + raw))
                    elif value is not None:
                        cells.append(record(3, head + struct.pack("<d", value)))
            path.write_bytes(b"".join([*cells, record(0x000A)]))
        else:
            from openpyxl import Workbook

            book = Workbook()
            for row in rows:
                book.active.append(row)
            book.save(path)
            book.close()

    def import_preview(self, path, *, title="Private sample"):
        self.api._window.create_file_dialog.return_value = (str(path),)
        chosen = self.ok(self.api.choose_import())
        token = chosen["token"]
        fields = {"title": title, "source": "QA", "region": "Isolated", "unit": "USD",
                  "method": "Nominal", "category": "QA category", "tags": "test-tag"}
        return token, self.api.preview_import(token, fields)

    def test_accounts_roles_password_and_library_isolation(self):
        self.failed(self.api.system_status())
        self.assertEqual(self.account("first")["admin"], 1)
        self.assertEqual(self.ok(self.api.rename_account("Economist"))["name"], "Economist")
        ident = self.ok(self.api.save_item("报告", "GDP report", self.plan, "Archived note", None))
        self.assertEqual(self.ok(self.api.restore_item(ident))["notes"], "Archived note")
        self.ok(self.api.sign_out())
        member = self.account("member")
        self.assertEqual(member["admin"], 0)
        self.assertEqual(self.ok(self.api.saved_items()), [])
        self.failed(self.api.restore_item(ident))
        self.failed(self.api.set_update_enabled("gdp", False))
        self.ok(self.api.change_password("example-password", "new-test-password"))
        self.assertIsNone(self.ok(self.api.account_status()))
        self.failed(self.api.authenticate("member@example.invalid", "example-password", False))
        self.account("member", False, "new-test-password")
        self.ok(self.api.sign_out())
        self.account("first", False)
        self.ok(self.api.manage_account(member["id"], "enabled"))
        self.assertEqual(self.ok(self.api.system_status())["integrity"], "ok")
        self.ok(self.api.sign_out())
        self.failed(self.api.authenticate("member@example.invalid", "new-test-password", False))

    def test_import_preview_commit_original_formats_and_private_dashboard(self):
        self.account("owner")
        rows = [["code", "period", "value"], ["sales", "2025-Q1", 1], ["sales", "2025-Q1", 1],
                ["sales", "2025-Q2", None], ["sales", "2025-Q3", 2]]
        for ext in ("csv", "xlsx", "xls"):
            path = self.folder / f"example.{ext}"
            self.new_input(path, rows)
            token, result = self.import_preview(path, title=ext)
            preview = self.ok(result)
            self.assertEqual(preview["quality"], {"duplicate": 1, "missing": 1, "gaps": 1})
            self.assertFalse(any(entry["title"] == ext for entry in self.ok(self.api.catalog(500))))
            ident = self.ok(self.api.commit_import(token))
            self.failed(self.api.commit_import(token))
            self.assertEqual(self.ok(self.api.snapshot(ident))["rows"][0]["tags"], "test-tag")
        edited = self.ok(self.api.edit_metadata(ident, "Changed", "updated-tag"))
        self.assertNotEqual(ident, edited)
        self.assertEqual(self.ok(self.api.snapshot(edited))["rows"][0]["category"], "Changed")
        self.assertEqual(self.ok(self.api.snapshot(ident))["rows"][0]["category"], "QA category")

        plan = {"series": [[edited, ["sales", "Isolated", "USD", 4]]], "start": "", "end": ""}
        result = self.ok(self.api.research_analysis(plan))
        self.assertEqual([row["period"] for row in result["series"][0]["rows"]], ["2025-Q1", "2025-Q3"])
        self.assertIn("2025-Q3", self.ok(self.api.research_local(plan, "highest", True)))
        with patch("desktop_webview.core.services.urlopen") as network:
            self.failed(self.api.research_ask(plan, "private result"))
            network.assert_not_called()
        config = {"version": 1, "selected": [{"datasetId": edited, "key": "sales"}], "kind": "bar",
                  "layout": "grid", "compare": True, "legend": False, "overrides": {"test": "area"},
                  "filters": {"start": "", "end": "", "region": "", "source": "", "frequency": ""}}
        self.failed(self.api.save_visualization_template("private", config))
        saved = self.ok(self.api.save_item("仪表盘", "Private dashboard", None, "", config))
        self.assertEqual(self.ok(self.api.restore_item(saved))["chart"], config)

        self.ok(self.api.sign_out())
        self.account("other")
        self.failed(self.api.snapshot(edited))
        self.failed(self.api.research_analysis(plan))
        self.failed(self.api.restore_item(saved))
        self.failed(self.api.edit_metadata(edited, "No", "No"))

    def test_invalid_import_cannot_commit_previous_preview(self):
        self.account("owner")
        path = self.folder / "changing.csv"
        self.new_input(path, [["code", "period", "value"], ["sales", "2025-Q1", 1]])
        token, result = self.import_preview(path)
        self.ok(result)
        self.new_input(path, [["code", "period", "value"], ["sales", "not a period", 1]])
        fields = {"title": "Broken", "source": "QA", "region": "Isolated", "unit": "USD",
                  "method": "Nominal", "category": "QA", "tags": ""}
        self.failed(self.api.preview_import(token, fields))
        self.failed(self.api.commit_import(token))

    def test_original_analysis_forecast_exports_and_legacy_item(self):
        self.account("owner")
        self.plan["start"] = "2024-Q1"
        analysis = self.ok(self.api.research_analysis(self.plan))
        rows = analysis["series"][0]["rows"]
        self.assertEqual(rows[0]["period"], "2024-Q1")
        self.assertIsNotNone(rows[0]["yoy"])  # Base is before the selected range.
        points, errors, next_period, prediction = self.ok(self.api.research_forecast(self.plan))[0]
        self.assertEqual(next_period, "2026-Q4")
        self.assertEqual(len(points), len(rows) - 4)
        self.assertTrue(all(error[0] is not None for error in errors))
        self.assertIsNotNone(prediction)
        self.failed(self.api.research_forecast(dict(self.plan, start="2024-01")))
        for ext, header in (("csv", b"\xef\xbb\xbf"), ("xlsx", b"PK"), ("pdf", b"%PDF")):
            output = self.folder / f"export.{ext}"
            self.api._window.create_file_dialog.return_value = str(output)
            self.assertTrue(self.ok(self.api.export_report(ext, self.plan, "Citable report notes")))
            self.assertTrue(output.read_bytes().startswith(header))
        with self.api._features._open_store() as store:
            original = store.save(self.api._features._uid, "仪表盘", "Tk dashboard",
                                  {"plan": dict(self.plan, mode="area", charts={}), "notes": ""})
        restored = self.ok(self.api.restore_item(original))
        self.assertEqual(restored["plan"], self.plan)
        self.assertEqual(restored["legacyDisplay"]["mode"], "area")

    def test_deepseek_history_only_public_and_verified_return(self):
        calls = []
        def respond(request, **_):
            body = json.loads(request.data)
            calls.append(json.loads(body["messages"][1]["content"]))
            response = Mock()
            response.__enter__ = Mock(return_value=response)
            response.__exit__ = Mock(return_value=None)
            response.read.return_value = json.dumps({"choices": [{"message": {"content": json.dumps({
                "paragraphs": [{"text": "观察到变化", "refs": ["S1"]}],
            })}}]})
            return response
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "isolated-test-secret"}), patch("desktop_webview.core.services.urlopen", side_effect=respond):
            self.assertIn("[S1]", self.ok(self.api.research_ask(self.plan, "First public question")))
            self.ok(self.api.research_ask(self.plan, "Second public question"))
        self.assertFalse(calls[0]["public_dialogue"])
        self.assertIn("First public question", calls[1]["public_dialogue"])
        self.assertIn("S1", calls[1]["evidence"])
        self.assertNotIn("isolated-test-secret", str(calls))

    def test_updates_reuse_validation_and_record_error(self):
        self.account("admin")
        self.ok(self.api.set_update_enabled("gdp", False))
        with patch("desktop_webview.core.services.update_topic", return_value="GDP test release"):
            self.assertEqual(self.ok(self.api.check_update("gdp")), "GDP test release")
        with patch("desktop_webview.core.services.update_topic", side_effect=ValueError("NBS delayed")):
            self.failed(self.api.check_update("gdp"))
        status = self.ok(self.api.system_status())
        topic = next(item for item in status["topics"] if item["key"] == "gdp")
        self.assertFalse(topic["enabled"])
        self.assertGreater(topic["checked"], 0)
        self.assertTrue({"update", "update_error"} <= {item["kind"] for item in status["events"]})

    def test_scheduled_check_respects_disabled_sources_and_backoff(self):
        from .core.datahub import TOPICS

        self.account("admin")
        features = self.api._features
        topics = list(TOPICS)
        self.ok(self.api.set_update_enabled(topics[0], False))
        with features._open_store() as db:
            import time

            db.configure("retry:" + topics[1], str(time.time()))
        with (patch.object(features._stop, "wait", side_effect=[False, True]) as wait,
              patch.object(features, "_config", return_value={"hours": 24}),
              patch.object(features, "_refresh") as check):
            features._schedule()
        check.assert_called_once_with(topics[2])
        self.assertEqual([call.args[0] for call in wait.call_args_list], [6, 60])
