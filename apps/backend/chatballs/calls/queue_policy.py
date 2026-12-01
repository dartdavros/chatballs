from dataclasses import dataclass

from rest_framework.exceptions import ValidationError

from chatballs.i18n import t
from chatballs.identity.group_models import EmployeeGroup

DEFAULT_RING_SECONDS = 20
DEFAULT_WAIT_SECONDS = 120
MAX_RING_SECONDS = 300
MAX_WAIT_SECONDS = 1800


@dataclass(frozen=True)
class CallQueuePolicy:
    group_ids: tuple[int, ...]
    ring_seconds: int
    wait_seconds: int

    def payload(self):
        return {"groupIds": list(self.group_ids), "ringSeconds": self.ring_seconds, "waitSeconds": self.wait_seconds}


def call_queue_policy(integration):
    data = (integration.config or {}).get("callQueue") or {}
    return CallQueuePolicy(
        tuple(data.get("groupIds", [])),
        data.get("ringSeconds", DEFAULT_RING_SECONDS),
        data.get("waitSeconds", DEFAULT_WAIT_SECONDS),
    )


def validated_call_queue(data, organization_id):
    if not isinstance(data, dict):
        raise ValidationError({"detail": t("calls.queue_invalid")})
    groups, ring, wait = (data.get(field) for field in ("groupIds", "ringSeconds", "waitSeconds"))
    if (
        type(ring) is not int or type(wait) is not int
        or not 1 <= ring <= MAX_RING_SECONDS or not ring <= wait <= MAX_WAIT_SECONDS
    ):
        raise ValidationError({"detail": t("calls.queue_invalid_times", ring=MAX_RING_SECONDS, wait=MAX_WAIT_SECONDS)})
    if (
        not isinstance(groups, list)
        or any(type(group) is not int or not 0 < group < 2**63 for group in groups)
        or len(groups) != len(set(groups))
        or EmployeeGroup.objects.filter(organization_id=organization_id, pk__in=groups).count() != len(groups)
    ):
        raise ValidationError({"detail": t("calls.queue_invalid_groups")})
    return CallQueuePolicy(tuple(groups), ring, wait).payload()
