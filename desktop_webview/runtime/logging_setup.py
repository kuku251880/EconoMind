"""Application log.

A frozen windowed build has no console, so this file is the only way to diagnose a
failed launch after the fact. Logging must never be the reason a launch fails: an
unwritable profile silently degrades to stderr.
"""
import logging
import sys

from . import paths

_configured = False


def configure(level: int = logging.INFO) -> logging.Logger:
    global _configured
    logger = logging.getLogger("economind.webview")
    if _configured:
        return logger

    logger.setLevel(level)
    logger.propagate = False
    formatter = logging.Formatter("%(asctime)s %(levelname)-7s %(name)s: %(message)s")

    try:
        handler = logging.FileHandler(paths.log_path(), encoding="utf-8")
        handler.setFormatter(formatter)
        logger.addHandler(handler)
    except OSError:
        pass

    if sys.stderr is not None:
        stream = logging.StreamHandler(sys.stderr)
        stream.setFormatter(formatter)
        logger.addHandler(stream)

    _configured = True
    return logger
