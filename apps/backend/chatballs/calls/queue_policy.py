from dataclasses import dataclass

from django.db.models import Q
from rest_framework.exceptions import ValidationError

from chatballs.i18n import t
from chatballs.identity.group_models import EmployeeGroup
from chatballs.identity.models import OrganizationMembership
from chatballs.identity.policy import MANAGEMENT_ROLES
from chatballs.platform.terms_access import feature_enabled, require_feature

DEFAULT_RING_SECONDS = 20
DEFAULT_WAIT_SECONDS = 120
MAX_RING_SECONDS = 300
MAX_WAIT_SECONDS = 1800


@dataclass(frozen=True)
class CallQueuePolicy:
    group_ids: tuple[int, ...]
    ring_seconds: int
    wait_seconds: int
    groups_enabled: bool = True

    def routing_groups(self, channel_group):
        if not self.groups_enabled:
            return ()
        return self.group_ids or ((channel_group,) if channel_group else ())

    def payload(self):
        return {"groupIds": list(self.group_ids), "ringSeconds": self.ring_seconds, "waitSeconds": self.wait_seconds}


def call_queue_policy(integration):
    data = (integration.config or {}).get("callQueue") or {}
    enabled = feature_enabled(integration.organization_id, "group_queues")
    ids = data.get("groupIds", []) if enabled else []
    existing = set(EmployeeGroup.objects.filter(organization_id=integration.organization_id, pk__in=ids)
                   .values_list("pk", flat=True)) if ids else set()
    return CallQueuePolicy(
        tuple(group for group in ids if group in existing),
        data.get("ringSeconds", DEFAULT_RING_SECONDS),
        data.get("waitSeconds", DEFAULT_WAIT_SECONDS),
        groups_enabled=enabled,
    )


def routable_groups(integration):
    groups = EmployeeGroup.objects.filter(organization_id=integration.organization_id)
    if not feature_enabled(integration.organization_id, "group_queues"):
        return groups.none()
    channel_group = integration.channel.group_id if integration.channel_id else None
    if not channel_group:
        return groups
    staff = OrganizationMembership.objects.filter(organization_id=integration.organization_id,
        blocked_at__isnull=True, user__is_active=True).filter(
            Q(role__in=MANAGEMENT_ROLES) | Q(group_links__group_id=channel_group)
        )
    return groups.filter(Q(pk=channel_group) | Q(member_links__employee__in=staff)).distinct()


def stored_call_queue(integration, queue):
    # При временном отключении групп клиент получает пустой список и может
    # менять таймеры. Сохраняем исходный порядок до восстановления тарифа.
    if not queue["groupIds"] and not feature_enabled(integration.organization_id, "group_queues"):
        previous = (integration.config or {}).get("callQueue") or {}
        return {**queue, "groupIds": previous.get("groupIds", [])}
    return queue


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
    if groups:
        require_feature(organization_id, "group_queues", "settings.queue_policy_forbidden")
    return CallQueuePolicy(tuple(groups), ring, wait).payload()
