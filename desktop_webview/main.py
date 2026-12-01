"""EconoMind desktop host: a real Win32 window rendering the React client.

Boot order matters and is deliberate:

1. Resolve paths and start the log, because everything after this point may fail
   on a machine we cannot inspect.
2. Check for the WebView2 runtime *before* creating a window. Without this check
   Windows silently falls back to the legacy MSHTML control and the user sees a
   blank window with no explanation.
3. Prepare the writable workspace. Seeding happens on first run only.
4. Create the window pointed at the built React bundle. No dev server, no
   FastAPI process, no browser: the assets ship inside the package.

Run directly for development:  python -m desktop_webview.main
"""
from __future__ import annotations
import argparse
import ctypes
from ctypes import wintypes
import os
import sys
import traceback
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    __package__ = "desktop_webview"

from desktop_webview import VERSION
from desktop_webview.bridge import Api
from desktop_webview.runtime import detection, paths
from desktop_webview.runtime.logging_setup import configure as configure_logging
from desktop_webview.services.bootstrap import ensure_workspace

log = configure_logging()

WINDOW_TITLE = "EconoMind"
DEFAULT_SIZE = (1440, 900)
MIN_SIZE = (960, 600)


def hide_caption(window):
    # Keep the Windows sizing border, taskbar behavior, and native work-area maximization.
    hwnd = window.native.Handle.ToInt64()
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
    user32.GetWindowLongW.restype = ctypes.c_long
    user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
    user32.SetWindowLongW.restype = ctypes.c_long
    user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, *([ctypes.c_int] * 4), wintypes.UINT]
    style = user32.GetWindowLongW(hwnd, -16)
    user32.SetWindowLongW(hwnd, -16, style & ~0x00C00000)
    user32.SetWindowPos(hwnd, None, 0, 0, 0, 0, 0x37)


def fatal(title: str, message: str) -> None:
    """Report a startup failure without a Tk or webview window.

    A frozen windowed build has no console, so a message box is the only channel
    the user will actually see. Logging still gets the full detail.
    """
    log.error("%s: %s", title, message)
    try:
        ctypes.windll.user32.MessageBoxW(None, message, title, 0x10)
    except Exception:
        pass


def parse_args(argv=None):
    parser = argparse.ArgumentParser(prog="EconoMind WebView", add_help=True)
    parser.add_argument("--debug", action="store_true", help="open devtools and enable web inspector")
    parser.add_argument("--database", type=Path, default=None, help="override the workspace database path")
    parser.add_argument("--check", action="store_true", help="print a runtime report and exit")
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)

    if args.check:
        import json
        print(json.dumps(detection.report(), indent=2))
        return 0

    log.info("EconoMind WebView host %s starting (frozen=%s)", VERSION, paths.frozen())

    try:
        facts = detection.require_runtime()
    except RuntimeError as error:
        fatal("EconoMind 无法启动", str(error))
        return 2
    log.info("WebView2 runtime %s", facts["webview2_runtime"])

    bundle = paths.assets_dir()
    index = bundle / "index.html"
    if not index.is_file():
        fatal(
            "EconoMind 无法启动",
            "前端资源缺失，未找到 index.html。\n\n请先运行桌面构建：\n"
            "  npm --prefix frontend run build:desktop\n\n"
            f"期望位置：{index}",
        )
        return 3
    log.info("serving React bundle from %s", bundle)

    if args.database is not None:
        os.environ["ECONOMIND_WEBVIEW_DATABASE"] = str(args.database)
    try:
        database = ensure_workspace(log)
    except Exception:
        log.error("workspace initialisation failed\n%s", traceback.format_exc())
        fatal("EconoMind 无法启动", "工作区数据库初始化失败，详情见日志：\n" + str(paths.log_path()))
        return 4
    log.info("workspace database %s", database)

    try:
        import webview
    except ImportError:
        fatal("EconoMind 无法启动", "缺少 pywebview。请在项目虚拟环境中安装依赖。")
        return 5

    api = Api(database)
    window = webview.create_window(
        WINDOW_TITLE,
        url=str(index),
        js_api=api,
        width=DEFAULT_SIZE[0],
        height=DEFAULT_SIZE[1],
        min_size=MIN_SIZE,
        background_color="#0b1120",
        text_select=False,
        easy_drag=False,
    )

    api._window = window
    def integrate_frame():
        # Install the native subclass on the WinForms window's owning thread.
        if paths.frozen():
            from System import Action
            frame = ctypes.WinDLL(str(paths.resource_root() / "economind_preview_frame.dll"))
            frame.attach_preview_frame.argtypes = [wintypes.HWND]
            frame.attach_preview_frame.restype = wintypes.BOOL

            def attach():
                hwnd = window.native.Handle.ToInt64()
                if not frame.attach_preview_frame(hwnd):
                    log.warning("Could not integrate the Preview sizing frame")
                dwm = ctypes.WinDLL("dwmapi")
                dwm.DwmSetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
                no_border = wintypes.DWORD(0xFFFFFFFE)
                dwm.DwmSetWindowAttribute(hwnd, 34, ctypes.byref(no_border), ctypes.sizeof(no_border))
                hide_caption(window)

            window.native.Invoke(Action(attach))
        else:
            hide_caption(window)

    window.events.shown += integrate_frame

    def notify_zoom(maximized):
        if window.events.loaded.is_set():
            state = "true" if maximized else "false"
            window.run_js(f'document.dispatchEvent(new CustomEvent("economind-window-zoom", {{detail:{state}}}))')

    window.events.maximized += lambda: notify_zoom(True)
    window.events.restored += lambda: notify_zoom(False)

    def on_closed():
        api._features.stop_updates()
        log.info("window closed")

    window.events.closed += on_closed

    if not os.environ.get("ECONOMIND_WEBVIEW_DATABASE"):
        api._features.start_updates()
    log.info("entering the webview loop")
    try:
        # gui is pinned: the fallback would be a legacy control with no CSS grid.
        webview.start(gui="edgechromium", debug=args.debug)
    except Exception:
        log.error("webview loop failed\n%s", traceback.format_exc())
        fatal("EconoMind 已停止", "窗口循环异常退出，详情见日志：\n" + str(paths.log_path()))
        return 6
    log.info("host exiting cleanly")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
