from __future__ import annotations

import re
from ipaddress import IPv4Address
from urllib.parse import urlencode

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from chatballs.i18n import t

HOST_LABEL_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")


def normalize_domain(value: str) -> str:
    return value.strip().lower().rstrip(".")


def validate_domain(value: str) -> str:
    domain = normalize_domain(value)
    if not domain or len(domain) > 253:
        raise ValidationError(t("portals.invalid_domain"))
    labels = domain.split(".")
    if len(labels) < 2 or any(not HOST_LABEL_RE.fullmatch(label) for label in labels):
        raise ValidationError(t("portals.invalid_domain"))
    return domain


def _installation_hosts() -> tuple[str, ...]:
    """Адреса установки; пусто, если таблицы настроек ещё нет (ранние миграции)."""
    from chatballs.identity.instance_settings import accepted_hosts

    try:
        return accepted_hosts()
    except Exception:
        return ()


def _is_ip_literal(value: str) -> bool:
    """IPv4 проходит проверку домена по буквам меток, а доменом не является."""

    try:
        IPv4Address(value)
    except ValueError:
        return ":" in value
    return True


def base_domain_for(installation_host: str) -> str:
    """Базовый домен при таком адресе установки; пусто — домена ещё нет.

    Отдельно от ``help_base_domain`` ради миграции, которая читает адрес через
    историческую модель настроек, а не через рантайм-модель.
    """

    configured = normalize_domain(
        str(getattr(settings, "CHATBALLS_HELP_BASE_DOMAIN", "") or "")
    )
    if configured:
        return configured
    host = normalize_domain(installation_host)
    if not host or _is_ip_literal(host):
        return ""
    try:
        return validate_domain(host)
    except ValidationError:
        return ""


def help_base_domain() -> str:
    """Базовый домен порталов помощи; пусто — установка ещё не знает своего домена.

    Штатный источник — адрес самой установки: у коробки нет .env, и переменную
    окружения задать негде, а её прежнее значение по умолчанию (``localhost``)
    превращало адрес портала на живом домене в ``help.localhost``. Переменная
    остаётся переопределением для контуров, которые ведут конфигурацию сами
    (dev-стек, staging) — там же, где она задаётся у IPv4 (``public_address``).
    """

    from chatballs.identity.instance_settings import public_host

    try:
        host = public_host()
    except Exception:  # таблицы ещё нет (ранние миграции)
        host = ""
    return base_domain_for(host)


def hosted_domain(portal_key: str) -> str:
    base_domain = help_base_domain()
    if not base_domain:
        if settings.CHATBALLS_DELIVERY_MODE == "CLOUD":
            raise ValidationError(t("portals.cloud_domain_missing"))
        raise ValidationError(t("portals.installation_domain_missing"))
    return validate_domain(f"{portal_key}.{base_domain}")


def clean_portal_domains(portal) -> None:
    portal.slug = portal.slug.strip().lower()
    portal.hosted_domain = hosted_domain(portal.slug)
    portal.custom_domain = normalize_domain(portal.custom_domain)
    if portal.custom_domain:
        portal.custom_domain = validate_domain(portal.custom_domain)
        application_hosts = {
            normalize_domain(value.lstrip("."))
            for value in getattr(settings, "CHATBALLS_APP_PRIMARY_HOSTS", [])
            if value and not value.startswith(".")
        }
        # Адрес самой установки — тоже адрес приложения, хотя в статическом
        # списке его нет: он живёт в настройках. Портал, повешенный на него,
        # подменял бы сотрудникам приложение своим Help Center: SPA пробует
        # /api/v1/help/ и по ответу решает, что рисовать.
        application_hosts |= {
            normalize_domain(host) for host in _installation_hosts() if host
        }
        if portal.custom_domain in application_hosts:
            raise ValidationError(
                {"custom_domain": t("portals.domain_is_internal")}
            )
        if portal.custom_domain == portal.hosted_domain:
            raise ValidationError(
                {"custom_domain": t("portals.domain_same_as_installation")}
            )
        collision = portal.__class__.objects.exclude(pk=portal.pk).filter(
            models.Q(hosted_domain=portal.custom_domain)
            | models.Q(custom_domain=portal.custom_domain)
            | models.Q(custom_domain=portal.hosted_domain)
        )
        if collision.exists():
            raise ValidationError(
                {"custom_domain": t("portals.domain_taken")}
            )
    elif portal.custom_domain_verified_at is not None:
        raise ValidationError(
            {"custom_domain_verified_at": t("portals.domain_empty_check")}
        )
    elif portal.__class__.objects.exclude(pk=portal.pk).filter(
        custom_domain=portal.hosted_domain
    ).exists():
        raise ValidationError({"slug": t("portals.slug_taken")})


def portal_public_url(*, hosted: str, custom: str = "", custom_verified: bool = False) -> str:
    host = custom if custom and custom_verified else hosted
    scheme = "https" if custom and custom_verified else settings.CHATBALLS_HELP_PUBLIC_SCHEME
    port = "" if custom and custom_verified else settings.CHATBALLS_HELP_PUBLIC_PORT
    return f"{scheme}://{host}{f':{port}' if port else ''}"


def article_public_url(article) -> str:
    """Адрес статьи в Help Center — той же формы, что читает клиент."""
    portal = article.portal
    base = portal_public_url(
        hosted=portal.hosted_domain,
        custom=portal.custom_domain,
        custom_verified=portal.custom_domain_verified_at is not None,
    )
    locale_query = "" if article.locale == portal.default_locale else "?" + urlencode({"locale": article.locale})
    return f"{base}/articles/{article.slug}{locale_query}"
