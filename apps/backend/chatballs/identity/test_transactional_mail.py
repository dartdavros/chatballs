from django.core.exceptions import ImproperlyConfigured
from django.core.mail.backends.console import EmailBackend as Console
from django.core.mail.backends.smtp import EmailBackend as SMTP
from django.test import SimpleTestCase

from chatballs.identity.transactional_mail import require_cloud_smtp


class AccountTransportTests(SimpleTestCase):
    def test_cloud_refuses_console_and_cleartext_before_rendering_an_account_link(self):
        for backend in (Console(), SMTP(host="localhost", use_tls=False, use_ssl=False)):
            with self.subTest(backend=type(backend)), self.assertRaises(ImproperlyConfigured):
                require_cloud_smtp(backend, "mail@example.org")

    def test_missing_or_unreadable_secret_cannot_pass_an_unauthenticated_noop(self):
        for username, password in (("", ""), ("mail", ""), ("", "value")):
            backend = SMTP(host="localhost", use_ssl=True, use_tls=False, username=username, password=password)
            with self.subTest(username=username), self.assertRaisesMessage(ImproperlyConfigured, "credentials"):
                require_cloud_smtp(backend, "mail@example.org")

    def test_both_encrypted_modes_require_a_real_sender(self):
        for tls in (True, False):
            backend = SMTP(host="localhost", use_tls=tls, use_ssl=not tls, username="mail", password="value")
            with self.subTest(tls=tls):
                with self.assertRaises(ImproperlyConfigured):
                    require_cloud_smtp(backend, "Chatballs <no-reply@localhost>")
                require_cloud_smtp(backend, "Chatballs <mail@example.org>")
