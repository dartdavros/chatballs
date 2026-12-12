from django.conf import settings
from django.core.exceptions import ValidationError
from rest_framework.exceptions import PermissionDenied

from chatballs.i18n import t
from chatballs.identity.models import Organization
from chatballs.platform.terms_model import OrganizationTerms


SESSION_FEATURES = ("escalations", "group_queues", "quality_reviews", "reports", "supervisors")


def session_features(organization_id):
    """Only public product switches, read together for one membership."""
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return list(SESSION_FEATURES)
    features = OrganizationTerms.objects.filter(organization_id=organization_id).values_list(
        "snapshot__features", flat=True,
    ).first() or {}
    return [key for key in SESSION_FEATURES if features.get(key) is True]


def feature_enabled(organization_id, feature):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return True
    return OrganizationTerms.objects.filter(
        organization_id=organization_id, snapshot__features__contains={feature: True},
    ).exists()


def require_feature(organization_id, feature, message_key):
    if not feature_enabled(organization_id, feature):
        raise PermissionDenied(t(message_key))


def locked_snapshot(organization_id):
    """Call inside the resource mutation's transaction; delivery uses the same lock."""
    Organization.objects.select_for_update(no_key=True).get(pk=organization_id)
    return OrganizationTerms.objects.filter(pk=organization_id).values_list("snapshot", flat=True).first()


def applied_snapshot(organization_id):
    """Условия организации без блокировки — только для чтения."""
    return OrganizationTerms.objects.filter(pk=organization_id).values_list("snapshot", flat=True).first()


def require_resource_capacity(organization_id, limit_key, resources):
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return
    snapshot = locked_snapshot(organization_id)
    if snapshot is None:
        raise ValidationError(t("identity.cloud_terms_pending"))
    maximum = snapshot["limits"][limit_key]
    if maximum is not None and resources.count() >= maximum:
        raise ValidationError(t("identity.cloud_resource_limit"))
