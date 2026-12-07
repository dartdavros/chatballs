"""Сохраняемые ресурсы организации при понижении тарифа (Cloud).

Перед переходом владелец или администратор выбирает, какие места,
подключения и порталы остаются доступны; остальные сохраняются с
приостановленным доступом. Выбор приходит в снимке условий
(`selected`) и применяется локально к каждому действию.

Пока выбор не задан, ограничения нет: прежние условия действуют до
фактического перехода, а ресурсы нового тарифа выбирает Backoffice.
"""

from django.conf import settings

from chatballs.platform.terms_model import OrganizationTerms

MEMBERSHIPS = "memberships"
INTEGRATIONS = "integrations"
PORTALS = "portals"


def selected_ids(organization_id, kind):
    """Набор id сохраняемых ресурсов этого вида.

    `None` (в снимке — `null`) означает, что выбор не задан и ограничения нет;
    пустой список означает, что не сохраняется ни один ресурс.
    """
    if settings.CHATBALLS_DELIVERY_MODE != "CLOUD":
        return None
    ids = (
        OrganizationTerms.objects.filter(pk=organization_id)
        .values_list(f"snapshot__selected__{kind}", flat=True)
        .first()
    )
    if ids is None:
        return None
    return set(ids)


def resource_selected(organization_id, kind, resource_id) -> bool:
    """Остаётся ли ресурс доступен под действующим выбором."""
    ids = selected_ids(organization_id, kind)
    return ids is None or resource_id in ids
