"""Record Windows process-tree RSS in MiB while the test driver navigates."""
import argparse
import ctypes
from ctypes import wintypes
import json
import time

import psutil

user32 = ctypes.WinDLL("user32", use_last_error=True)
WINDOW_CALLBACK = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.EnumWindows.argtypes = [WINDOW_CALLBACK, wintypes.LPARAM]
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]


def visible(pids):
    found = False

    @WINDOW_CALLBACK
    def callback(hwnd, _):
        nonlocal found
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value in pids and user32.IsWindowVisible(hwnd):
            bounds = wintypes.RECT()
            if user32.GetWindowRect(hwnd, ctypes.byref(bounds)):
                found |= bounds.right - bounds.left > 300 and bounds.bottom - bounds.top > 200
        return True

    user32.EnumWindows(callback, 0)
    return found


def sample(root):
    roles = {}
    try:
        processes = [root, *root.children(recursive=True)]
    except psutil.Error:
        return {}, []
    for process in processes:
        try:
            name = process.name().lower()
            if name == "msedgewebview2.exe":
                command = process.cmdline()
                role = next((arg.split("=", 1)[1] for arg in command if arg.startswith("--type=")), "browser")
            else:
                role = "bootloader" if process.pid == root.pid and name in ("economind.exe", "economind-webview-preview.exe") else "host"
            roles[role] = roles.get(role, 0) + process.memory_info().rss
        except psutil.Error:
            continue
    return {role: round(value / 1048576, 2) for role, value in roles.items()}, [proc.pid for proc in processes]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("pid", type=int)
    args = parser.parse_args()
    root = psutil.Process(args.pid)
    appeared = False
    while root.is_running():
        roles, pids = sample(root)
        appeared = appeared or visible(pids)
        print(json.dumps({"ms": round(time.time() * 1000), "visible": appeared, "roles": roles,
                          "rss": round(sum(roles.values()), 2)}), flush=True)
        time.sleep(0.25 if appeared else 0.12)


if __name__ == "__main__":
    main()
