from calendar import monthrange
from datetime import datetime
from zoneinfo import ZoneInfo


def period_bounds(period, now):
    zone = ZoneInfo("Europe/Moscow")
    start, end = (datetime.fromisoformat(period[key]).astimezone(zone) for key in ("start", "end"))
    if now < end:
        return start, end
    # Keep the calendar boundary while Backoffice cannot deliver a fresh snapshot.
    anchor_day = max(start.day, end.day)
    local = now.astimezone(zone)
    month = local.year * 12 + local.month - 1

    def boundary(index):
        year, month_index = divmod(index, 12)
        day = min(anchor_day, monthrange(year, month_index + 1)[1])
        return end.replace(year=year, month=month_index + 1, day=day)

    if boundary(month) > local:
        month -= 1
    return boundary(month), boundary(month + 1)


def usage_in_period(records, start, end):
    return records.filter(received_at__gte=start, received_at__lt=end)
