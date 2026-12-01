"""Beijing publication calendar shared by desktop and service schedulers."""
from datetime import datetime, timedelta, timezone

BEIJING = timezone(timedelta(hours=8), "Beijing")
# https://www.stats.gov.cn/xw/tjxw/tzgg/202512/t20251224_1962137.html
# Days of publication, not the reference periods reported.
OFFICIAL_2026 = {
    "cpi": {month: day for month, day in enumerate((9, 11, 9, 10, 11, 10, 9, 9, 9, 14, 9, 9), 1)},
    "gdp": {1: 20, 4: 17, 7: 16, 10: 20},
    "retail": {1: 19, 4: 16, 7: 15, 10: 19},
}


def publication_window(topic, now):
    """Latest expected publication and its corresponding period."""
    local = now.astimezone(BEIJING)
    for year in (local.year, local.year - 1):
        quarterly = {1: 19, 4: 19, 7: 19, 10: 19}
        approximate = {month: 9 for month in range(1, 13)} if topic == "cpi" else quarterly
        days = OFFICIAL_2026[topic] if year == 2026 else approximate
        for month, day in sorted(days.items(), reverse=True):
            hour, minute = (10, 0) if topic == "retail" else (9, 30)
            release = datetime(year, month, day, hour, minute, tzinfo=BEIJING)
            if release > local:
                continue
            reference = release.replace(day=1) - timedelta(days=1)
            period = reference.strftime("%Y-%m") if topic == "cpi" else f"{reference.year}-Q{(reference.month + 2) // 3}"
            return release, period
    raise RuntimeError("No publication window")


def scheduled_check_due(topic, now, end, attempt):
    release, expected = publication_window(topic, now)
    if attempt is None:
        return True
    started = attempt["started_at"]
    if attempt["state"] in {"checking", "failed"}:
        # A process stopped mid-check leaves a retryable status.
        return now - started >= timedelta(minutes=30)
    if started < release:
        return True
    if end >= expected:
        return False
    delay = timedelta(hours=6 if now - release < timedelta(days=3) else 24)
    return now - started >= delay
