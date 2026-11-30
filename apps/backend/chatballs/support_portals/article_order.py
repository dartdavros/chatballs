from django.core.exceptions import ValidationError
from django.db import transaction

from chatballs.i18n import t
from chatballs.support_portals.categories import ensure_portal_editable
from chatballs.support_portals.models import PortalArticle, SupportPortal
from chatballs.support_portals.statuses import ArticleStatus


@transaction.atomic
def move_article(portal, article_id, data):
    anchor_id = data.get("anchorId")
    placement = data.get("placement")
    error = ValidationError({"anchorId": t("portals.invalid_article_order")})
    if type(anchor_id) is not int or anchor_id <= 0 or anchor_id == article_id:
        raise error
    if placement not in ("before", "after"):
        raise error

    portal = SupportPortal.objects.select_for_update().get(id=portal.id)
    ensure_portal_editable(portal)
    targets = {
        row.pk: row for row in portal.articles.filter(pk__in=(article_id, anchor_id))
        .exclude(status=ArticleStatus.ARCHIVED)
    }
    article = targets.get(article_id)
    anchor = targets.get(anchor_id)
    if not article or not anchor or article.category_id != anchor.category_id:
        raise error

    rows = list(portal.articles.filter(category_id=article.category_id)
        .only("id", "sort_order").order_by("sort_order", "published_revision__title", "id"))
    original = [row.pk for row in rows]
    rows = [row for row in rows if row.pk != article_id]
    index = next(i for i, row in enumerate(rows) if row.pk == anchor_id)
    rows.insert(index + (placement == "after"), article)
    if [row.pk for row in rows] == original:
        return
    changed = []
    for index, row in enumerate(rows, start=1):
        new_order = index * 10
        if row.sort_order != new_order:
            row.sort_order = new_order
            changed.append(row)
    PortalArticle.objects.bulk_update(changed, ["sort_order"])
