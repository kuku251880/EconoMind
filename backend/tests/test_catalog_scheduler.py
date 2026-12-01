from datetime import UTC, datetime, timedelta

from backend.catalog_scheduler import publication_window, scheduled_check_due


def test_beijing_official_publication_time_and_reference_period():
    before = datetime(2026, 12, 9, 1, 29, tzinfo=UTC)
    after = before + timedelta(minutes=1)
    assert publication_window("cpi", before)[1] == "2026-10"
    assert publication_window("cpi", after) == (after, "2026-11")
    assert publication_window("gdp", after)[1] == "2026-Q3"

    jan_gdp = datetime(2027, 1, 19, 1, 30, tzinfo=UTC)
    assert publication_window("gdp", jan_gdp)[1] == "2026-Q4"


def test_release_window_checks_once_and_retries_delayed_data():
    now = datetime(2026, 12, 9, 1, 30, tzinfo=UTC)
    before = {"started_at": now - timedelta(minutes=1), "state": "unchanged"}
    assert scheduled_check_due("cpi", now, "2026-10", before)

    checked = {"started_at": now, "state": "unchanged"}
    assert not scheduled_check_due("cpi", now + timedelta(hours=5), "2026-10", checked)
    assert scheduled_check_due("cpi", now + timedelta(hours=6), "2026-10", checked)
    assert not scheduled_check_due("cpi", now + timedelta(hours=6), "2026-11", checked)

    failed = {"started_at": now, "state": "failed"}
    assert not scheduled_check_due("cpi", now + timedelta(minutes=29), "2026-10", failed)
    assert scheduled_check_due("cpi", now + timedelta(minutes=30), "2026-10", failed)
