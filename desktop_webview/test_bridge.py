import logging
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from desktop_webview.bridge import Api
from desktop_webview.services.bootstrap import ensure_workspace


class BridgeTests(unittest.TestCase):
    def test_public_snapshots_and_validation(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "isolated.sqlite3"
            with patch.dict("os.environ", {"ECONOMIND_WEBVIEW_DATABASE": str(database)}):
                ensure_workspace(logging.getLogger(__name__))
                ensure_workspace(logging.getLogger(__name__))
            api = Api(database)
            entries = api.catalog(500)["data"]
            gdp = next(item for item in entries if item["topic"] == "gdp")
            snapshot = api.snapshot(gdp["id"])["data"]
            rows = [row for row in snapshot["rows"] if row["code"] == "gdp"]
            latest = max(rows, key=lambda row: row["period"])
            self.assertTrue(latest["url"].startswith("https://www.stats.gov.cn/"))
            self.assertTrue(api.indicators()["ok"])
            self.assertEqual(api.catalog(True)["error"]["code"], "invalid_argument")
            self.assertEqual(api.catalog(501)["error"]["code"], "invalid_argument")
            self.assertEqual(api.snapshot(2147483647)["error"]["code"], "not_found")
            self.assertEqual(
                {name for name in dir(api) if not name.startswith("_")},
                {"catalog", "snapshot", "indicators", "info", "window_control",
                 "visualization_templates", "save_visualization_template",
                 "account_status", "authenticate", "sign_out", "rename_account", "change_password", "research_analysis", "research_forecast", "research_local", "research_ask", "saved_items", "save_item", "restore_item", "choose_import", "preview_import", "commit_import", "edit_metadata", "export_template", "export_dataset", "export_report", "system_status", "set_update_enabled", "manage_account", "check_update"},
            )

    def test_private_snapshots_are_excluded(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "isolated.sqlite3"
            with patch.dict("os.environ", {"ECONOMIND_WEBVIEW_DATABASE": str(database)}):
                ensure_workspace(logging.getLogger(__name__))
            from .core.store import Store

            store = Store(database)
            try:
                owner = store.register("isolated@example.invalid", "test-password")
            finally:
                store.db.close()
            connection = sqlite3.connect(database)
            try:
                # Turn one seeded snapshot into an account-owned record in this fixture.
                ident = connection.execute("select max(id) from snapshot").fetchone()[0]
                connection.execute("update snapshot set owner=? where id=?", (owner, ident))
                connection.commit()
            finally:
                connection.close()
            api = Api(database)
            self.assertNotIn(ident, {entry["id"] for entry in api.catalog(500)["data"]})
            self.assertEqual(api.snapshot(ident)["error"]["code"], "not_found")

    def test_catalog_versions_query_the_same_rows_read_only(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "isolated.sqlite3"
            with patch.dict("os.environ", {"ECONOMIND_WEBVIEW_DATABASE": str(database)}):
                ensure_workspace(logging.getLogger(__name__))
            original = database.read_bytes()
            api = Api(database)
            for dataset in api.catalog(500)["data"]:
                result = api.snapshot(dataset["id"])["data"]
                self.assertEqual(len(result["rows"]), dataset["observations"])
                periods = sorted(row["period"] for row in result["rows"])
                self.assertEqual((periods[0], periods[-1]), (dataset["firstPeriod"], dataset["lastPeriod"]))
            self.assertEqual(database.read_bytes(), original)

    def test_template_persistence_and_separate_storage(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "sandbox.sqlite3"
            with patch.dict("os.environ", {"ECONOMIND_WEBVIEW_DATABASE": str(database)}):
                ensure_workspace(logging.getLogger(__name__))
            source = database.read_bytes()
            config = {"version": 1, "selected": [{"datasetId": 2, "key": "gdp"}],
                      "kind": "bar", "layout": "stack", "compare": True, "legend": False,
                      "filters": {"start": "2023", "end": "2025-Q4", "region": "", "frequency": "", "source": ""}}
            api = Api(database)
            self.assertEqual(api.visualization_templates()["data"], [])
            self.assertTrue(api.save_visualization_template("测试", config)["ok"])
            self.assertEqual(Api(database).visualization_templates()["data"], [{"name": "测试", "config": config}])
            self.assertEqual(api.save_visualization_template("invalid", dict(config, rows=[1]))["error"]["code"], "invalid_argument")
            self.assertEqual(database.read_bytes(), source)
