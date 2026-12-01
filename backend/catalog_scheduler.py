"""Refresh the local catalog at boot and around NBS publication windows."""
import asyncio
import logging
import os
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import HTTPException

from backend.catalog_routes import SEEDS, check_status, current, synchronize
from backend.series import database_url, engine_for

from backend.publication_calendar import BEIJING, publication_window, scheduled_check_due

logger = logging.getLogger(__name__)


def run_due(engine, *, startup=False, now=None):
    for topic in SEEDS:
        try:
            if not startup:
                version = current(engine, topic)
                with engine.connect() as connection:
                    attempt = check_status(connection, topic)
                if not scheduled_check_due(topic, now or datetime.now(UTC), version["releases"][-1]["period"], attempt):
                    continue
            outcome = synchronize(engine, topic, "startup" if startup else "scheduled")
            logger.info("NBS %s %s through %s (version %s)", topic,
                        "updated" if outcome["changed"] else "unchanged", outcome["end"], outcome["id"])
        except HTTPException as error:
            if error.status_code != 409:
                logger.warning("NBS %s: %s", topic, error.detail)
        except Exception:
            logger.exception("NBS %s check failed", topic)


async def run_catalog_scheduler(engine):
    await asyncio.to_thread(run_due, engine, startup=True)
    while True:
        await asyncio.sleep(60)
        await asyncio.to_thread(run_due, engine)


@asynccontextmanager
async def catalog_lifespan(_app):
    task = None
    url = database_url()
    if url and os.environ.get("ECONOMIND_CATALOG_AUTO_CHECK") == "1":
        task = asyncio.create_task(run_catalog_scheduler(engine_for(url)))
    try:
        yield
    finally:
        if task:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
