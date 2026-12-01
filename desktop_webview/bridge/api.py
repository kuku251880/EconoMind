"""Bridge methods exposed to the React client.

Design rules, in order of importance:

1. No arbitrary dispatch. Every method has a fixed signature and limited scope.
2. No paths, no commands, no expressions ever cross this boundary.
3. Every argument is validated before it reaches the services.
4. Results are JSON-ready and wrapped as {"ok": true, "data": ...} so the frontend
   has one error shape regardless of transport.

pywebview inspects inspect.getfullargspec(func).args and exposes each method under
its Python name. Anything internal must therefore be underscore-prefixed.
"""
from __future__ import annotations

import ctypes
from ctypes import wintypes
import logging

from .. import VERSION
from ..runtime import detection
from ..services.workspace import Workspace
from ..services.desktop_features import DesktopFeatures
from ..services.visualization_templates import VisualizationTemplates

log = logging.getLogger("economind.webview.bridge")


class BridgeError(Exception):
    """A failure that is safe to describe to the page."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def _ok(data):
    return {"ok": True, "data": data}


def _fail(code: str, message: str):
    return {"ok": False, "error": {"code": code, "message": message}}


def _positive_int(value, name: str, maximum: int = 2_147_483_647) -> int:
    """Accept an int or a numeric string from JS and reject everything else.

    JavaScript numbers can arrive as floats, so an integral float is accepted.
    Booleans are rejected explicitly: in Python True is an int and would pass.
    """
    if isinstance(value, bool):
        raise BridgeError("invalid_argument", f"{name} must be an integer")
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value.strip())
    if not isinstance(value, int):
        raise BridgeError("invalid_argument", f"{name} must be an integer")
    if not 1 <= value <= maximum:
        raise BridgeError("invalid_argument", f"{name} must be between 1 and {maximum}")
    return value


class Api:
    """Whitelisted bridge surface. Construct with the resolved workspace path."""

    def __init__(self, database_path):
        self._window = None
        self._features = DesktopFeatures(database_path)
        self._workspace = Workspace(database_path)
        self._templates = VisualizationTemplates(database_path)
        self._facts = detection.report()

    def window_control(self, action):
        """Operate only the current Preview window."""
        window = self._window
        if window is None or action not in ("minimize", "toggle-maximize", "close"):
            return _fail("invalid_argument", "Unsupported window action")
        if action == "minimize":
            window.minimize()
        elif action == "close":
            window.destroy()
        else:
            is_zoomed = ctypes.windll.user32.IsZoomed
            is_zoomed.argtypes = [wintypes.HWND]
            if is_zoomed(window.native.Handle.ToInt64()):
                window.restore()
            else:
                window.maximize()
        return _ok(None)

    # -- metadata -----------------------------------------------------------
    def info(self):
        """Host facts the UI may show; never includes secrets or file paths."""
        try:
            return _ok({
                "version": VERSION,
                "python": self._facts["python"],
                "webview2": self._facts["webview2_runtime"],
                "renderer": "edgechromium",
            })
        except Exception as error:
            log.exception("info failed")
            return _fail("internal", str(error))

    # -- data ---------------------------------------------------------------
    def catalog(self, limit):
        """Dataset list. limit must be an integer between 1 and 500."""
        try:
            count = _positive_int(limit, "limit", maximum=500)
            return _ok(self._workspace.catalog(count, self._features._uid))
        except BridgeError as error:
            return _fail(error.code, error.message)
        except Exception:
            log.exception("catalog failed")
            return _fail("internal", "无法读取数据集目录 / Unable to read the dataset catalog")

    def indicators(self):
        """The four headline indicators on the home page."""
        try:
            return _ok(self._workspace.indicators())
        except Exception:
            log.exception("indicators failed")
            return _fail("internal", "无法读取指标 / Unable to read indicators")

    def visualization_templates(self):
        try:
            return _ok(self._templates.list())
        except Exception:
            log.exception("visualization template list failed")
            return _fail("internal", "无法读取图表模板 / Unable to read chart templates")

    def save_visualization_template(self, name, config):
        try:
            from ..services.visualization_templates import validate

            validate(name, config)
            for entry in config["selected"]:
                self._workspace.snapshot(entry["datasetId"])
            return _ok(self._templates.save(name, config))
        except ValueError as error:
            return _fail("invalid_argument", str(error))
        except Exception:
            log.exception("visualization template save failed")
            return _fail("internal", "无法保存图表模板 / Unable to save chart template")

    def snapshot(self, dataset_id):
        """One dataset's observations, including per-row provenance."""
        try:
            ident = _positive_int(dataset_id, "dataset_id")
            return _ok(self._workspace.snapshot(ident, self._features._uid))
        except BridgeError as error:
            return _fail(error.code, error.message)
        except ValueError as error:
            return _fail("not_found", str(error))
        except Exception:
            log.exception("snapshot failed")
            return _fail("internal", "无法读取数据集 / Unable to read the dataset")

    def _feature(self, operation, *args):
        try:
            return _ok(operation(*args))
        except ValueError as error:
            return _fail("invalid_argument", str(error))
        except Exception:
            log.exception("%s failed", operation.__name__)
            return _fail("internal", "操作失败，详情见本机日志 / Operation failed. See the local log.")

    def account_status(self):
        return self._feature(self._features.status)

    def authenticate(self, email, password, register):
        return self._feature(self._features.authenticate, email, password, register)

    def sign_out(self):
        return self._feature(self._features.sign_out)

    def rename_account(self, name):
        return self._feature(self._features.rename, name)

    def change_password(self, current, new):
        return self._feature(self._features.password, current, new)

    def research_analysis(self, plan):
        return self._feature(self._features.analysis, plan)

    def research_forecast(self, plan):
        return self._feature(self._features.forecast, plan)

    def research_local(self, plan, question, english):
        return self._feature(self._features.local_query, plan, question, english)

    def research_ask(self, plan, question):
        return self._feature(self._features.ask, plan, question)

    def saved_items(self):
        return self._feature(self._features.library)

    def save_item(self, kind, title, plan, notes, chart):
        return self._feature(self._features.save, kind, title, plan, notes, chart)

    def restore_item(self, ident):
        return self._feature(self._features.restore, ident)

    def choose_import(self):
        return self._feature(self._features.choose_import, self._window)

    def preview_import(self, token, values):
        return self._feature(self._features.preview_import, token, values)

    def commit_import(self, token):
        return self._feature(self._features.commit_import, token)

    def edit_metadata(self, ident, category, tags):
        return self._feature(self._features.metadata, ident, category, tags)

    def export_template(self):
        return self._feature(self._features.export_template, self._window)

    def export_dataset(self, ident):
        return self._feature(self._features.export_dataset, self._window, ident)

    def export_report(self, ext, plan, notes):
        return self._feature(self._features.export_report, self._window, ext, plan, notes)

    def system_status(self):
        return self._feature(self._features.admin)

    def set_update_enabled(self, topic, enabled):
        return self._feature(self._features.update_enabled, topic, enabled)

    def manage_account(self, ident, field):
        return self._feature(self._features.manage, ident, field)

    def check_update(self, topic):
        return self._feature(self._features.check, topic)
