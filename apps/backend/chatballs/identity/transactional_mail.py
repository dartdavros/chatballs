"""Delivery of account links. A console write must never acknowledge a Cloud job."""
from email.utils import parseaddr

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.mail import get_connection, send_mail
from django.core.mail.backends.smtp import EmailBackend
from django.core.validators import validate_email

from chatballs.identity.instance_mail import email_connection, email_from_address


def require_cloud_smtp(connection, sender):
    if not isinstance(connection, EmailBackend) or not connection.host:
        raise ImproperlyConfigured("Cloud account mail requires SMTP")
    if not (connection.use_tls or connection.use_ssl):
        raise ImproperlyConfigured("Cloud account mail requires encrypted SMTP")
    # Django skips SMTP AUTH if either credential is empty. NOOP alone would
    # then succeed even when a mounted password file could not be read.
    if not (connection.username and connection.username.strip() and connection.password):
        raise ImproperlyConfigured("Cloud account mail requires SMTP credentials")
    address = parseaddr(sender)[1]
    if address.lower().endswith("@localhost"):
        raise ImproperlyConfigured("Missing Cloud mail sender")
    validate_email(address)


def account_transport():
    cloud = settings.CHATBALLS_DELIVERY_MODE == "CLOUD"
    if cloud and settings.EMAIL_HOST:
        connection, sender = get_connection(), settings.DEFAULT_FROM_EMAIL
    else:
        connection = email_connection() or get_connection()
        sender = email_from_address()
    if cloud:
        # Django's isolated test runner owns its mailbox. Never allow console output.
        if not (settings.TESTING and settings.EMAIL_BACKEND == "django.core.mail.backends.locmem.EmailBackend"):
            require_cloud_smtp(connection, sender)
    return connection, sender


def deliver_account_link(transport, *, subject, message, recipient):
    connection, sender = transport
    if send_mail(subject, message, sender, [recipient], connection=connection) != 1:
        raise RuntimeError("Account mail not accepted")
