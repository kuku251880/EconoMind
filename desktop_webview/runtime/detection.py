"""Pre-flight checks that must pass before a window is created.

The failure this prevents: Windows silently falls back to the legacy MSHTML control
when the WebView2 runtime is missing, and the app renders as a blank page instead of
reporting what is wrong.
"""
import sys

WEBVIEW2_CLIENT = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

# Registry paths are joined explicitly: a raw string may not end with a backslash.
_WOW = r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients" + "\\" + WEBVIEW2_CLIENT
_MACHINE = r"SOFTWARE\Microsoft\EdgeUpdate\Clients" + "\\" + WEBVIEW2_CLIENT
_USER = r"SOFTWARE\Microsoft\EdgeUpdate\Clients" + "\\" + WEBVIEW2_CLIENT

_WEBVIEW2_KEYS = (("HKLM", _WOW), ("HKLM", _MACHINE), ("HKCU", _USER))


def webview2_version():
    """Read the Evergreen Runtime version from the registry.

    Uses winreg rather than the .NET API so the check works before pythonnet has
    loaded any assemblies.
    """
    import winreg

    roots = {"HKLM": winreg.HKEY_LOCAL_MACHINE, "HKCU": winreg.HKEY_CURRENT_USER}
    for hive, path in _WEBVIEW2_KEYS:
        try:
            with winreg.OpenKey(roots[hive], path) as key:
                version, _ = winreg.QueryValueEx(key, "pv")
                if version:
                    return str(version)
        except OSError:
            continue
    return None


def report():
    version = webview2_version()
    return {
        "python": sys.version.split()[0],
        "python_64bit": sys.maxsize > 2 ** 32,
        "webview2_runtime": version,
        "webview2_present": bool(version),
    }


def require_runtime():
    """Return the report, or raise with an actionable message."""
    facts = report()
    if not facts["webview2_present"]:
        raise RuntimeError(
            "Microsoft Edge WebView2 Runtime 未安装。\n\n"
            "请从 https://developer.microsoft.com/microsoft-edge/webview2/ "
            "安装 Evergreen Runtime，然后重新启动 EconoMind。"
        )
    return facts
