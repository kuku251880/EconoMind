"""Inspect Windows monitors and sample the tested Preview's process tree."""
import argparse
import ctypes as c
import json
import time
from ctypes import wintypes as w
from pathlib import Path
from statistics import median

import psutil

user32 = c.WinDLL("user32", use_last_error=True)
shcore = c.WinDLL("shcore", use_last_error=True)
user32.SetProcessDpiAwarenessContext.argtypes = [c.c_void_p]
user32.SetProcessDpiAwarenessContext(c.c_void_p(-4))

MONITOR_CALLBACK = c.WINFUNCTYPE(w.BOOL, w.HMONITOR, w.HDC, c.POINTER(w.RECT), w.LPARAM)
WINDOW_CALLBACK = c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
user32.EnumDisplayMonitors.argtypes = [w.HDC, c.POINTER(w.RECT), MONITOR_CALLBACK, w.LPARAM]
user32.EnumWindows.argtypes = [WINDOW_CALLBACK, w.LPARAM]
user32.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
user32.GetWindowTextW.argtypes = [w.HWND, w.LPWSTR, c.c_int]
user32.IsWindowVisible.argtypes = [w.HWND]
user32.IsIconic.argtypes = [w.HWND]
user32.GetWindowRect.argtypes = [w.HWND, c.POINTER(w.RECT)]
user32.GetClientRect.argtypes = [w.HWND, c.POINTER(w.RECT)]
user32.GetDpiForWindow.argtypes = [w.HWND]
user32.GetWindowDpiAwarenessContext.argtypes = [w.HWND]
user32.GetWindowDpiAwarenessContext.restype = c.c_void_p
user32.GetAwarenessFromDpiAwarenessContext.argtypes = [c.c_void_p]
user32.AreDpiAwarenessContextsEqual.argtypes = [c.c_void_p, c.c_void_p]
user32.AreDpiAwarenessContextsEqual.restype = w.BOOL
user32.MonitorFromWindow.argtypes = [w.HWND, w.DWORD]
user32.MonitorFromWindow.restype = w.HMONITOR
user32.SetWindowPos.argtypes = [w.HWND, w.HWND, c.c_int, c.c_int, c.c_int, c.c_int, w.UINT]
user32.ShowWindowAsync.argtypes = [w.HWND, c.c_int]
user32.GetForegroundWindow.restype = w.HWND
shcore.GetDpiForMonitor.argtypes = [w.HMONITOR, c.c_int, c.POINTER(w.UINT), c.POINTER(w.UINT)]


class MonitorInfo(c.Structure):
    _fields_ = [("size", w.DWORD), ("monitor", w.RECT), ("work", w.RECT),
                ("flags", w.DWORD), ("device", w.WCHAR * 32)]


user32.GetMonitorInfoW.argtypes = [w.HMONITOR, c.POINTER(MonitorInfo)]


def rect(value):
    return [value.left, value.top, value.right, value.bottom]


def monitors():
    inventory = []

    @MONITOR_CALLBACK
    def collect(handle, _dc, _bounds, _data):
        info = MonitorInfo()
        info.size = c.sizeof(info)
        if not user32.GetMonitorInfoW(handle, c.byref(info)):
            return True
        dpi, vertical = w.UINT(), w.UINT()
        status = shcore.GetDpiForMonitor(handle, 0, c.byref(dpi), c.byref(vertical))
        inventory.append({"handle": handle, "device": info.device, "primary": bool(info.flags & 1),
                          "bounds": rect(info.monitor), "work": rect(info.work), "dpi": dpi.value if status == 0 else None})
        return True

    user32.EnumDisplayMonitors(None, None, collect, 0)
    return inventory


def process_tree(root):
    try:
        return [root, *root.children(recursive=True)]
    except psutil.Error:
        return []


def find_window(pids):
    handles = []

    @WINDOW_CALLBACK
    def collect(handle, _data):
        pid = w.DWORD()
        user32.GetWindowThreadProcessId(handle, c.byref(pid))
        if pid.value in pids and user32.IsWindowVisible(handle):
            title = c.create_unicode_buffer(64)
            user32.GetWindowTextW(handle, title, len(title))
            if title.value == "EconoMind":
                handles.append(handle)
        return True

    user32.EnumWindows(collect, 0)
    return handles[0] if handles else None


def window_state(handle):
    bounds, client = w.RECT(), w.RECT()
    user32.GetWindowRect(handle, c.byref(bounds))
    user32.GetClientRect(handle, c.byref(client))
    context = user32.GetWindowDpiAwarenessContext(handle)
    return {"monitor": user32.MonitorFromWindow(handle, 2), "dpi": user32.GetDpiForWindow(handle),
            "awareness": user32.GetAwarenessFromDpiAwarenessContext(context),
            "perMonitorV2": bool(user32.AreDpiAwarenessContextsEqual(context, c.c_void_p(-4))),
            "bounds": rect(bounds), "client": [client.right, client.bottom],
            "minimized": bool(user32.IsIconic(handle)), "foreground": handle == user32.GetForegroundWindow()}


def move_to(handle, index):
    screens = monitors()
    target = screens[index]
    left, top, right, bottom = target["work"]
    # Keep the active window predominantly on the target even on smaller displays.
    width = min(right - left - 24, round(1020 * (target["dpi"] or 96) / 96))
    height = min(bottom - top - 24, round(680 * (target["dpi"] or 96) / 96))
    if not user32.SetWindowPos(handle, None, left + (right - left - width) // 2,
                               top + (bottom - top - height) // 2, width, height, 0x14):
        raise c.WinError(c.get_last_error())


def sample(root):
    tree = process_tree(root)
    parts = []
    for process in tree:
        try:
            name = process.name().lower()
            memory = process.memory_info()
            if name == "msedgewebview2.exe":
                role = next((arg.split("=", 1)[1] for arg in process.cmdline() if arg.startswith("--type=")), "browser")
            else:
                role = "bootloader" if process.pid == root.pid else "host"
            parts.append({"pid": process.pid, "role": role, "rss": memory.rss, "private": memory.private})
        except psutil.Error:
            continue
    handle = find_window({part["pid"] for part in parts})
    return {"ms": int(time.time() * 1000), "rss": sum(part["rss"] for part in parts),
            "private": sum(part["private"] for part in parts), "parts": parts,
            "window": window_state(handle) if handle else None}


def summarize(path):
    samples = [json.loads(line) for line in (path / "samples.jsonl").read_text().splitlines()]
    checkpoints = json.loads((path / "memory-checkpoints.json").read_text())
    result = []
    for mark in checkpoints:
        near = [s for s in samples if mark["ms"] - 8000 <= s["ms"] <= mark["ms"]]
        if not near:
            raise ValueError(f"No samples for {mark['name']}")
        result.append({**mark, "samples": len(near),
                       "rssMiB": round(median(s["rss"] for s in near) / 2**20, 2),
                       "privateMiB": round(median(s["private"] for s in near) / 2**20, 2),
                       "rendererPrivateMiB": round(median(sum(p["private"] for p in s["parts"] if p["role"] == "renderer")
                                                          for s in near) / 2**20, 2)})
    return {"sampleCount": len(samples), "sampleMinutes": round((samples[-1]["ms"] - samples[0]["ms"]) / 60000, 2),
            "peakRssMiB": round(max(s["rss"] for s in samples) / 2**20, 2),
            "peakPrivateMiB": round(max(s["private"] for s in samples) / 2**20, 2), "checkpoints": result}


def seed_stale(path):
    import logging
    from unittest.mock import patch

    from desktop_webview.services.bootstrap import ensure_workspace

    path = path.resolve()
    if path.exists() or path.name != "qa.sqlite3" or not path.parent.name.startswith("economind-live-online-"):
        raise ValueError("Stale fixture requires a new isolated QA database")
    with patch.dict("os.environ", {"ECONOMIND_WEBVIEW_DATABASE": str(path)}):
        ensure_workspace(logging.getLogger(__name__))
    from desktop_webview.core.datahub import TOPICS, official
    from desktop_webview.core.store import Store

    store = Store(path)
    try:
        for topic in TOPICS:
            latest = next(row for row in store.catalog(None) if row["topic"] == topic)
            releases = store.snapshot(None, latest["id"])["releases"]
            assert len(releases) > 2
            ident, _ = store.publish(None, topic, latest["title"], official(topic, releases[:-1]))
            if ident != latest["id"]:
                with store.db:
                    store.db.execute("delete from snapshot where id=? and owner is null", (latest["id"],))
    finally:
        store.db.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("monitors", "window", "move", "restore", "show", "sample", "summary", "seed-stale"))
    parser.add_argument("target", nargs="?")
    parser.add_argument("index", nargs="?", type=int)
    args = parser.parse_args()
    if args.action == "monitors":
        print(json.dumps(monitors()))
        return
    if args.action == "summary":
        print(json.dumps(summarize(Path(args.target)), indent=2))
        return
    if args.action == "seed-stale":
        seed_stale(Path(args.target))
        return
    root = psutil.Process(int(args.target))
    if args.action == "sample":
        while root.is_running():
            print(json.dumps(sample(root)), flush=True)
            time.sleep(2)
        return
    window = find_window({process.pid for process in process_tree(root)})
    if not window:
        raise RuntimeError("Preview window missing")
    if args.action == "move":
        move_to(window, args.index)
        time.sleep(1)
    elif args.action in ("restore", "show"):
        user32.ShowWindowAsync(window, 9 if args.action == "restore" else 4)
        time.sleep(0.5)
    print(json.dumps(window_state(window)))


if __name__ == "__main__":
    main()
