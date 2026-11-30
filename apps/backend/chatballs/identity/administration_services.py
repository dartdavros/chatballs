from __future__ import annotations

import uuid
from dataclasses import dataclass
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction

from chatballs.i18n import t
from chatballs.i18n.languages import normalize_language
from chatballs.identity.logo_images import read_logo_image
from chatballs.identity.models import Organization
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.storage import adjust_storage_usage
from chatballs.tenancy.storage_quota import (
    finalize_storage,
    release_storage,
    reserve_storage,
)


@dataclass(frozen=True, slots=True)
class OrganizationSettingsInput:
    name: str
    timezone: str
    # Пустая строка — «как в установке»: организация не обязана выбирать язык,
    # и владелец, который его не трогал, не должен получить жёсткий русский
    # после того, как язык установки сменили.
    language: str = ""
    operation_mode: str | None = None


def validate_organization_settings(data: OrganizationSettingsInput) -> OrganizationSettingsInput:
    """Имя, часовой пояс и язык организации — одни правила для «Настроек» и
    для страницы создания организации."""

    name = data.name.strip()
    timezone = data.timezone.strip()
    language = normalize_language(data.language)
    if data.language.strip() and not language:
        raise ValidationError({"language": t("settings.language_unsupported")})
    if not name:
        raise ValidationError({"name": t("admin.organization_name_required")})
    if len(name) > 255:
        raise ValidationError({"name": t("admin.name_too_long")})
    try:
        ZoneInfo(timezone)
    except (ValueError, ZoneInfoNotFoundError) as error:
        raise ValidationError(
            {"timezone": t("admin.invalid_timezone")}
        ) from error
    return OrganizationSettingsInput(name=name, timezone=timezone, language=language, operation_mode=data.operation_mode)


@transaction.atomic
def update_organization_settings(
    *,
    context: TenantContext,
    data: OrganizationSettingsInput,
) -> Organization:
    clean = validate_organization_settings(data)
    organization = Organization.objects.select_for_update(no_key=True).get(
        pk=context.organization_id
    )
    if clean.operation_mode is not None:
        from chatballs.identity.operation_modes import change_operation_mode

        change_operation_mode(context=context, organization=organization, mode=clean.operation_mode)
    organization.name = clean.name
    organization.timezone = clean.timezone
    organization.language = clean.language
    organization.save(update_fields=["name", "timezone", "language"])
    return organization


@transaction.atomic
def replace_organization_logo(
    *,
    context: TenantContext,
    upload: UploadedFile,
) -> Organization:
    data, content_type, suffix = read_logo_image(upload)
    organization = Organization.objects.select_for_update(no_key=True).get(
        pk=context.organization_id
    )
    previous_name = organization.logo.name
    previous_size = organization.logo_size
    reservation_key = f"organization-logo:{uuid.uuid4()}"
    reserve_storage(
        context=context,
        expected_bytes=len(data),
        idempotency_key=reservation_key,
    )
    try:
        organization.logo.save(
            f"logo{suffix}",
            ContentFile(data),
            save=False,
        )
        organization.logo_content_type = content_type
        organization.logo_size = len(data)
        organization.save(
            update_fields=["logo", "logo_content_type", "logo_size"],
        )
        if previous_name:
            organization.logo.storage.delete(previous_name)
            if previous_size:
                adjust_storage_usage(context=context, delta_bytes=-previous_size)
    except Exception:
        release_storage(context=context, idempotency_key=reservation_key)
        raise
    finalize_storage(
        context=context,
        idempotency_key=reservation_key,
        actual_bytes=len(data),
    )
    return organization


@transaction.atomic
def delete_organization_logo(*, context: TenantContext) -> Organization:
    organization = Organization.objects.select_for_update(no_key=True).get(
        pk=context.organization_id
    )
    previous_name = organization.logo.name
    previous_size = organization.logo_size
    organization.logo = ""
    organization.logo_content_type = ""
    organization.logo_size = 0
    organization.save(update_fields=["logo", "logo_content_type", "logo_size"])
    if previous_name:
        organization.logo.storage.delete(previous_name)
    if previous_size:
        adjust_storage_usage(context=context, delta_bytes=-previous_size)
    return organization
