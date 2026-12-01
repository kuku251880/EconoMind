"""Initialize the desktop SQLite workspace with its bundled public snapshots."""
from __future__ import annotations

from pathlib import Path

from ..core.datahub import seed
from ..core.store import Store
from ..runtime import paths


def ensure_workspace(log) -> Path:
    """Create and seed the workspace database when it is missing or empty."""
    database = paths.database_path()
    store = Store(database)
    try:
        existing = store.db.execute("select count(*) from snapshot where owner is null").fetchone()[0]
        if existing:
            log.info("workspace ready with %s shared snapshots", existing)
            return database

        log.info("seeding workspace at %s", database)
        seed(store)
        seeded = store.db.execute("select count(*) from snapshot where owner is null").fetchone()[0]
        log.info("seed complete: %s shared snapshots", seeded)
        if not seeded:
            raise RuntimeError("种子数据未写入，工作区为空 / Seeding produced no snapshots")
    finally:
        store.db.close()
    return database
