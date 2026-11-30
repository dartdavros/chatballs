from __future__ import annotations

import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from chatballs.support_portals.file_models import PortalArticleFile as PortalArticleFile
from chatballs.support_portals.file_models import (
    article_file_upload_path as article_file_upload_path,
)
from chatballs.support_portals.statuses import ArticleStatus, PortalStatus
from chatballs.support_portals.themes import (
    DEFAULT_PORTAL_THEME,
    PortalThemeScheme,
)
from chatballs.tenancy.models import TenantRelationModel


def portal_logo_path(portal, filename):
    return f"organizations/{portal.organization.public_id}/portal-logos/{portal.public_id}/{uuid.uuid4()}/{filename}"


class SupportPortal(TenantRelationModel):
    """Публичный Help Center организации."""

    tenant_relation_fields = ("widget_channel", "widget")
    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    slug = models.SlugField(max_length=64, unique=True)
    hosted_domain = models.CharField(max_length=253, unique=True)
    custom_domain = models.CharField(max_length=253, blank=True, default="")
    # Отметка технической проверки «домен ведёт на этот сервер». Подтверждения
    # владения доменом нет: домен и установка у одного владельца (README
    # дизайн-базлайна «Порталы», решение 6).
    custom_domain_verified_at = models.DateTimeField(null=True, blank=True)
    name = models.CharField(max_length=255)
    logo = models.FileField(upload_to=portal_logo_path, max_length=255, blank=True)
    logo_content_type = models.CharField(max_length=64, blank=True)
    logo_size = models.PositiveIntegerField(default=0)
    default_locale = models.CharField(max_length=16, default="ru")
    status = models.CharField(
        max_length=16,
        choices=PortalStatus.choices,
        default=PortalStatus.DRAFT,
    )
    # Тема хранится идентификатором из каталога фронтенда (ADR-CHATBALLS-0044):
    # список тем в БД не фиксируется, неизвестное значение деградирует до
    # темы по умолчанию при рендере публичной страницы.
    theme = models.CharField(max_length=64, default=DEFAULT_PORTAL_THEME)
    theme_scheme = models.CharField(
        max_length=16,
        choices=PortalThemeScheme.choices,
        default=PortalThemeScheme.LIGHT,
    )
    theme_settings = models.JSONField(default=dict, blank=True)
    transition_version = models.PositiveIntegerField(default=0)
    published_at = models.DateTimeField(null=True, blank=True)
    widget_channel = models.ForeignKey(
        "channels.Channel",
        on_delete=models.PROTECT,
        related_name="support_portal_widgets",
        null=True,
        blank=True,
    )
    widget = models.ForeignKey(
        "webchat.WebChatWidget",
        on_delete=models.PROTECT,
        related_name="support_portals",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(status__in=PortalStatus.values),
                name="support_portal_status_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(theme_scheme__in=PortalThemeScheme.values),
                name="support_portal_theme_scheme_valid",
            ),
            models.UniqueConstraint(
                fields=["custom_domain"],
                condition=~models.Q(custom_domain=""),
                name="uniq_support_portal_custom_domain",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.organization.slug}/{self.slug}"

    def clean(self) -> None:
        super().clean()
        from chatballs.support_portals.addressing import clean_portal_domains
        from chatballs.support_portals.themes import (
            validate_theme,
            validate_theme_settings,
        )
        from chatballs.support_portals.widget_validation import validate_portal_widget

        clean_portal_domains(self)
        validate_theme(self.theme)
        self.theme_settings = validate_theme_settings(self.theme_settings)
        validate_portal_widget(self)


class PortalCategory(TenantRelationModel):
    tenant_relation_fields = ("portal", "parent")
    portal = models.ForeignKey(
        SupportPortal,
        on_delete=models.CASCADE,
        related_name="categories",
    )
    parent = models.ForeignKey(
        "self",
        on_delete=models.PROTECT,
        related_name="children",
        null=True,
        blank=True,
    )
    slug = models.SlugField(max_length=64)
    name = models.CharField(max_length=255)
    description = models.CharField(max_length=500, blank=True)
    sort_order = models.PositiveIntegerField(default=0)
    link_only = models.BooleanField(default=False)
    is_system = models.BooleanField(default=False)

    class Meta:
        ordering = ["sort_order", "name", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["portal"], condition=models.Q(is_system=True),
                name="uniq_support_portal_system_category",
            ),
            models.UniqueConstraint(
                fields=["portal", "slug"],
                name="uniq_support_portal_category_slug",
            ),
        ]

    def clean(self) -> None:
        super().clean()
        if self.parent_id is not None and self.parent.portal_id != self.portal_id:
            raise ValidationError({"parent": "Parent category belongs to another portal"})
        current = self.parent
        visited = {self.pk} if self.pk else set()
        while current is not None:
            if current.pk in visited:
                raise ValidationError({"parent": "Category cycle is not allowed"})
            visited.add(current.pk)
            current = current.parent


class PortalArticle(TenantRelationModel):
    tenant_relation_fields = ("portal", "category", "published_revision")
    portal = models.ForeignKey(
        SupportPortal,
        on_delete=models.CASCADE,
        related_name="articles",
    )
    category = models.ForeignKey(
        PortalCategory,
        on_delete=models.PROTECT,
        related_name="articles",
    )
    slug = models.SlugField(max_length=96)
    locale = models.CharField(max_length=16, default="ru")
    sort_order = models.PositiveIntegerField(default=1000)
    link_only = models.BooleanField(default=False)
    related_article_ids = models.JSONField(default=list, blank=True)
    status = models.CharField(
        max_length=16,
        choices=ArticleStatus.choices,
        default=ArticleStatus.DRAFT,
    )
    published_revision = models.ForeignKey(
        "PortalArticleRevision",
        on_delete=models.PROTECT,
        related_name="+",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["slug", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["portal", "locale", "slug"],
                name="uniq_support_portal_article_slug",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=ArticleStatus.values),
                name="support_portal_article_status_valid",
            ),
        ]

    def clean(self) -> None:
        super().clean()
        if self.category_id is not None and self.category.portal_id != self.portal_id:
            raise ValidationError({"category": "Category belongs to another portal"})
        if (
            self.published_revision_id is not None
            and self.published_revision.article_id != self.pk
        ):
            raise ValidationError(
                {"published_revision": "Published revision belongs to another article"}
            )


class PortalArticleRevision(TenantRelationModel):
    tenant_relation_fields = ("article",)
    article = models.ForeignKey(
        PortalArticle,
        on_delete=models.CASCADE,
        related_name="revisions",
    )
    revision = models.PositiveIntegerField()
    title = models.CharField(max_length=255)
    summary = models.CharField(max_length=500, blank=True)
    content = models.TextField()
    # Автор редакции показывается в рейке версий редактора статьи (кадр PT7).
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="+",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-revision"]
        constraints = [
            models.UniqueConstraint(
                fields=["article", "revision"],
                name="uniq_support_portal_article_revision",
            ),
            models.CheckConstraint(
                condition=models.Q(revision__gt=0),
                name="support_portal_article_revision_positive",
            ),
        ]


class PortalArticleFeedback(TenantRelationModel):
    tenant_relation_fields = ("article",)
    article = models.ForeignKey(
        PortalArticle,
        on_delete=models.CASCADE,
        related_name="feedback",
    )
    helpful = models.BooleanField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
