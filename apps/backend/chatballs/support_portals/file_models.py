from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models

from chatballs.tenancy.models import TenantRelationModel


def article_file_upload_path(instance: PortalArticleFile, filename: str) -> str:
    organization = instance.article.organization
    return (
        f"organizations/{organization.public_id}/portal-articles/"
        f"{instance.article_id}/{instance.public_id}/{filename}"
    )


class PortalArticleFile(TenantRelationModel):
    """Файл статьи портала: картинка или документ, вставленный в Markdown.

    Ссылка публичная и защищена непредсказуемым UUID: файл открывается
    посетителем портала, у которого нет аутентификации хаба (как у вложений
    знаний, ADR-CHATBALLS-0023).
    """

    tenant_relation_fields = ("article",)
    article = models.ForeignKey(
        "PortalArticle",
        on_delete=models.CASCADE,
        related_name="files",
    )
    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    file = models.FileField(upload_to=article_file_upload_path, max_length=512)
    # Оригинальное имя уникально в рамках статьи: текст статьи ссылается на файл
    # по ссылке, а редактор показывает имя в рейке файлов.
    original_name = models.CharField(max_length=255)
    content_type = models.CharField(max_length=128, blank=True)
    size = models.PositiveBigIntegerField(default=0)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="+",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["article", "original_name"],
                name="uniq_portal_article_file_name",
            )
        ]

    def __str__(self) -> str:
        return f"portal-file:{self.article_id}/{self.original_name}"

    def public_path(self) -> str:
        """Ссылка для Markdown статьи — относительная.

        Портал открывается на своём домене, а страница отдаётся с CSP
        ``img-src 'self'``: абсолютная ссылка на домен установки была бы для
        неё чужим origin и картинка не отобразилась бы. Относительный путь
        работает и на портале, и в предпросмотре редактора.
        """
        from django.urls import reverse

        return reverse("portal-article-file", kwargs={"public_id": self.public_id})

    def public_url(self) -> str:
        # Абсолютная ссылка — для мест, где нужен полный адрес (письма,
        # сообщения в мессенджер): там относительный путь бесполезен.
        from chatballs.identity.instance_settings import public_base_url

        return public_base_url() + self.public_path()
