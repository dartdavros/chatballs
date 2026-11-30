"""Published portal content shared by public HTTP and native actions."""

from chatballs.support_portals.content_services import record_feedback
from chatballs.support_portals.selectors import (
    category_article_counts,
    discoverable_articles,
    published_articles,
)
from chatballs.support_portals.serializers import (
    category_payload,
    public_article_payload,
    public_portal_payload,
)
from chatballs.support_portals.visibility import visible_categories


def detail(portal):
    categories = list(portal.categories.all())
    visible_ids = visible_categories(categories)
    counts = category_article_counts(
        portal, published_only=True, locale=portal.default_locale, visible_ids=visible_ids,
    )
    return {"portal": public_portal_payload(portal), "categories": [
        category_payload(row, article_count=counts.get(row.id, 0))
        for row in categories if row.id in visible_ids
    ]}


def listing(portal, params):
    categories = list(portal.categories.all())
    slug = str(params.get("category", ""))
    root = next((category for category in categories if category.slug == slug), None) if slug else None
    if slug and root is None:
        category_ids = set()
    elif root and params.get("direct") == "1":
        category_ids = {root.id}
    else:
        category_ids = visible_categories(categories, root=root)
    articles = discoverable_articles(
        portal, locale=str(params.get("locale", portal.default_locale)),
        category_ids=category_ids, query=str(params.get("q", "")).strip(),
    )
    limit = min(max(int(params.get("limit", 50)), 1), 100)
    offset = max(int(params.get("offset", 0)), 0)
    total = articles.count()
    return {"category": category_payload(root) if root else None,
        "items": [public_article_payload(row, content=False) for row in articles[offset:offset + limit]],
        "pagination": {"limit": limit, "offset": offset, "total": total, "hasMore": offset + limit < total}}


def published_article(portal, slug, locale=None):
    return published_articles(portal, locale=locale if locale is not None else portal.default_locale).get(slug=slug)


def article_detail(portal, slug, locale=None):
    article = published_article(portal, slug, locale)
    payload = public_article_payload(article)
    related = discoverable_articles(
        portal, locale=article.locale, category_ids=visible_categories(portal.categories.all()),
    ).filter(id__in=article.related_article_ids)
    by_id = {row.id: row for row in related}
    payload["relatedArticles"] = [public_article_payload(by_id[identifier], content=False)
        for identifier in article.related_article_ids if identifier in by_id]
    return {"article": payload}


def feedback(portal, slug, locale, helpful):
    record_feedback(published_article(portal, slug, locale), helpful)
    return {"ok": True}
