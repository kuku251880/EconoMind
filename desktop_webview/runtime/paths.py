"""Filesystem boundaries for the WebView host.

Two directories must never be confused:

* **Resources** ship inside the package (or inside the PyInstaller onefile archive).
  They are read-only and recreated on every launch, so nothing writable belongs there.
* **User data** lives under %LOCALAPPDATA% and survives upgrades. The SQLite
  workspace, configuration, logs and generated reports all go there.

PyInstaller unpacks resources into a temporary directory that Windows deletes when
the process exits; writing the database there would silently lose user data.
"""
import os
import sys
from pathlib import Path

APP_NAME = "EconoMind"
DESKTOP_FOLDER = "Desktop"


def frozen() -> bool:
    return bool(getattr(sys, "frozen", False))


def resource_root() -> Path:
    """Directory that holds bundled read-only assets."""
    if frozen():
        return Path(getattr(sys, "_MEIPASS"))
    return Path(__file__).resolve().parents[2]


def _resource(*parts: str) -> Path:
    return resource_root().joinpath(*parts)


def assets_dir() -> Path:
    """Built React bundle (index.html + assets/).

    The desktop build writes frontend/dist-desktop; the packaging step copies it
    to desktop_webview/assets so the archive layout is self-describing. A source
    checkout may have either, so both are accepted.
    """
    candidates = [_resource("desktop_webview", "assets"), _resource("frontend", "dist-desktop")]
    for candidate in candidates:
        if (candidate / "index.html").is_file():
            return candidate
    return candidates[0]


def data_snapshot_dir() -> Path:
    return _resource("desktop_webview", "core", "snapshots")


def seed_data_dir() -> Path:
    return _resource("frontend", "src", "catalog")


def user_data_dir() -> Path:
    """Writable, per-user directory. Created on demand."""
    base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    folder = Path(base) / APP_NAME / DESKTOP_FOLDER
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def database_path() -> Path:
    """Keep the existing WebView workspace when upgrading to the formal release."""
    override = os.environ.get("ECONOMIND_WEBVIEW_DATABASE")
    if override:
        return Path(override)
    return user_data_dir() / "workspace-webview.sqlite3"


def log_path() -> Path:
    return user_data_dir() / "webview-host.log"


def config_path() -> Path:
    """Read the INI beside the installed executable or use an explicit override."""
    override = os.environ.get("ECONOMIND_CONFIG")
    if override:
        return Path(override)
    directory = Path(sys.executable).parent if frozen() else resource_root()
    return directory / "EconoMind.ini"
