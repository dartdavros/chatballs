from collections import defaultdict

from django.core.exceptions import ValidationError

from chatballs.i18n import t


def link_only_input(data, *, default=False):
    value = data.get("linkOnly", default)
    if not isinstance(value, bool):
        raise ValidationError({"linkOnly": t("portals.invalid_visibility")})
    return value


def visible_categories(categories, *, root=None):
    """When a section URL opens the root, skip other link-only branches."""
    by_parent = defaultdict(list)
    for category in categories:
        by_parent[category.parent_id].append(category)
    visible = set()
    pending = [root] if root else by_parent[None].copy()
    while pending:
        category = pending.pop()
        if category.id in visible or (category.link_only and category is not root):
            continue
        visible.add(category.id)
        pending.extend(by_parent[category.id])
    return visible
