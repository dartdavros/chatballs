"""Public availability follows the current plan without changing publication state."""

from django.conf import settings

from chatballs.platform.terms_access import applied_snapshot
from chatballs.support_portals.models import SupportPortal
from chatballs.support_portals.statuses import PortalStatus


def portal_available(portal):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return True
    snapshot = applied_snapshot(portal.organization_id)
    if snapshot is None:
        return False
    limit = snapshot["limits"]["portals"]
    if limit is None:
        # A previous choice can remain in the snapshot after an upgrade.
        return True
    published = SupportPortal.objects.filter(
        organization_id=portal.organization_id, status=PortalStatus.PUBLISHED,
    )
    if not published.order_by()[limit:limit + 1].exists():
        return True
    selected = snapshot["selected"]["portals"] or []
    return len(selected) <= limit and portal.pk in selected
