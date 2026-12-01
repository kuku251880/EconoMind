"""Business services callable from the bridge.

These modules know nothing about webview, sockets or windows: they take plain
Python arguments and return JSON-ready dicts. That keeps them unit-testable and
reusable from the Tk client, the CLI and future tools.
"""
