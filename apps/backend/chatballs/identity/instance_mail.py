"""Self-hosted SMTP settings for the installation."""

from chatballs.identity.instance_settings import InstanceSettings


def email_connection():
    """Соединение с почтовым сервером из настроек установки.

    Пока владелец не задал SMTP, возвращается None — письма уходят в бэкенд по
    умолчанию (в коробке это консоль), и в «Настройках» видно, что почта не
    настроена.
    """

    from django.core.mail import get_connection

    row = InstanceSettings.objects.filter(pk=InstanceSettings.SINGLETON_PK).first()
    if row is None or not row.email_host:
        return None
    return get_connection(
        backend="django.core.mail.backends.smtp.EmailBackend",
        host=row.email_host,
        port=row.email_port,
        username=row.email_user or None,
        password=row.email_password or None,
        use_tls=row.email_use_tls,
    )


def email_from_address() -> str:
    """Адрес отправителя: из настроек установки, иначе — общий дефолт."""

    from django.conf import settings

    row = InstanceSettings.objects.filter(pk=InstanceSettings.SINGLETON_PK).first()
    if row is not None and row.email_from:
        return row.email_from
    return str(settings.DEFAULT_FROM_EMAIL)
