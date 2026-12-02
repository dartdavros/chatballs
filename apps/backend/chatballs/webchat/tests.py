import json
from contextlib import contextmanager
from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle

from chatballs.channels.models import Channel
from chatballs.identity.bootstrap import bootstrap_owner
from chatballs.identity.models import Organization
from chatballs.webchat.models import WebSession
from chatballs.webchat.testing import create_web_widget


class PublicWebChatWidgetTests(TestCase):
    def setUp(self) -> None:
        bootstrap_owner(
            email="webchat-owner@example.com",
            password="temporary-password",
        )
        self.organization = Organization.objects.get(slug="demo")
        self.channel = Channel.objects.create(
            organization=self.organization,
            code="website-chat",
            name="Чат сайта",
        )
        self.client = APIClient()

    def _session(self, widget_key: str, host_origin: str = ""):
        return self.client.post(
            "/api/v1/webchat/session/",
            data=json.dumps(
                {
                    "widgetKey": widget_key,
                    "hostOrigin": host_origin,
                }
            ),
            content_type="application/json",
        )

    def test_widgets_on_same_channel_have_independent_entry_points(self) -> None:
        first = create_web_widget(self.channel, name="Первый виджет")
        second = create_web_widget(self.channel, name="Второй виджет")

        first_config = self.client.get(
            "/api/v1/webchat/config/",
            {"widgetKey": first.public_key},
        )
        second_config = self.client.get(
            "/api/v1/webchat/config/",
            {"widgetKey": second.public_key},
        )

        self.assertTrue(first_config.json()["available"])
        self.assertTrue(second_config.json()["available"])
        self.assertEqual(first_config.json()["widgetKey"], first.public_key)
        self.assertEqual(second_config.json()["widgetKey"], second.public_key)

        first_session = self._session(first.public_key)
        second_session = self._session(second.public_key)
        self.assertEqual(first_session.status_code, 201)
        self.assertEqual(second_session.status_code, 201)
        self.assertSetEqual(
            set(WebSession.objects.values_list("widget_id", flat=True)),
            {first.id, second.id},
        )

    def test_legacy_channel_alias_is_unavailable_when_ambiguous(self) -> None:
        create_web_widget(self.channel, name="Первый виджет")
        create_web_widget(self.channel, name="Второй виджет")

        response = self.client.get(
            "/api/v1/webchat/config/",
            {"channel": self.channel.code},
        )

        self.assertEqual(response.json(), {"available": False})

    def test_voice_message_round_trip(self) -> None:
        # Голосовое из виджета: multipart → VOICE-сообщение, диалог уходит
        # оператору; аудио отдаётся только владельцу токена сессии.
        from uuid import uuid4

        from django.core.files.uploadedfile import SimpleUploadedFile

        from chatballs.conversations.models import (
            ControlMode,
            Conversation,
            MessageKind,
        )

        widget = create_web_widget(self.channel, name="Виджет")
        token = self._session(widget.public_key).json()["token"]
        self.client.post("/api/v1/webchat/consent/", {"consentVersion": "v1"}, format="json", headers={"Authorization": f"Bearer {token}"})
        from chatballs.speech.test_formats import encode

        audio = encode(4, "webm")
        operation_id = str(uuid4())
        for _ in range(2):
            posted = self.client.post(
                "/api/v1/webchat/messages/",
                data={
                    "audio": SimpleUploadedFile("voice.webm", audio, content_type="text/plain"),
                    "duration": "999",
                    "operationId": operation_id,
                },
                format="multipart",
                headers={"Authorization": f"Bearer {token}"},
            )
            self.assertEqual(posted.status_code, 201)

        conversation = Conversation.objects.get(channel=self.channel)
        message = conversation.messages.get(kind=MessageKind.VOICE)
        self.assertEqual(message.duration_seconds, 4)
        self.assertTrue(message.audio)
        self.assertEqual(conversation.control_mode, ControlMode.PAUSED)

        payload = self.client.get(
            "/api/v1/webchat/messages/?since=0",
            headers={"Authorization": f"Bearer {token}"},
        ).json()
        voice = next(m for m in payload["messages"] if m["kind"] == MessageKind.VOICE)
        self.assertTrue(voice["hasAudio"])
        self.assertEqual(voice["durationSeconds"], 4)

        audio = self.client.get(f"/api/v1/webchat/messages/{message.id}/audio/?token={token}")
        self.assertEqual(audio.status_code, 200)
        self.assertEqual(audio.headers["Content-Type"], "audio/webm")

        # Чужая сессия не видит аудио этого диалога.
        foreign_token = self._session(widget.public_key).json()["token"]
        denied = self.client.get(f"/api/v1/webchat/messages/{message.id}/audio/?token={foreign_token}")
        self.assertEqual(denied.status_code, 404)

    def test_file_message_round_trip(self) -> None:
        # Файл из виджета: multipart → FILE-сообщение с подписью; вложение
        # отдаётся только владельцу токена сессии.
        from django.core.files.uploadedfile import SimpleUploadedFile

        from chatballs.conversations.models import ControlMode, Conversation, MessageKind

        widget = create_web_widget(self.channel, name="Виджет")
        token = self._session(widget.public_key).json()["token"]

        posted = self.client.post(
            "/api/v1/webchat/messages/",
            data={"file": SimpleUploadedFile("чек.png", b"PNGDATA", content_type="image/png"), "text": "Чек"},
            format="multipart",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(posted.status_code, 201, posted.content)

        conversation = Conversation.objects.get(channel=self.channel)
        kinds = [m.kind for m in conversation.messages.order_by("id")]
        self.assertEqual(kinds[:2], [MessageKind.TEXT, MessageKind.FILE])
        message = conversation.messages.get(kind=MessageKind.FILE)
        self.assertEqual(message.attachment_name, "чек.png")
        self.assertEqual(message.attachment_content_type, "image/png")
        self.assertTrue(message.attachment)

        payload = self.client.get(
            "/api/v1/webchat/messages/?since=0",
            headers={"Authorization": f"Bearer {token}"},
        ).json()
        item = next(m for m in payload["messages"] if m["kind"] == MessageKind.FILE)
        self.assertEqual(item["attachment"]["name"], "чек.png")
        self.assertTrue(item["attachment"]["available"])

        served = self.client.get(f"/api/v1/webchat/messages/{message.id}/attachment/?token={token}&inline")
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served.headers["Content-Type"], "image/png")

        foreign_token = self._session(widget.public_key).json()["token"]
        denied = self.client.get(f"/api/v1/webchat/messages/{message.id}/attachment/?token={foreign_token}")
        self.assertEqual(denied.status_code, 404)

        blocked = self.client.post(
            "/api/v1/webchat/messages/",
            data={"file": SimpleUploadedFile("run.exe", b"MZ", content_type="application/octet-stream")},
            format="multipart",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(blocked.status_code, 400)
        # Файл без текста — диалог уходит оператору (AI файлы не разбирает).
        self.client.post(
            "/api/v1/webchat/messages/",
            data={"file": SimpleUploadedFile("a.txt", b"12", content_type="text/plain")},
            format="multipart",
            headers={"Authorization": f"Bearer {token}"},
        )
        conversation.refresh_from_db()
        self.assertEqual(conversation.control_mode, ControlMode.PAUSED)

    def test_deleted_conversation_resets_widget_thread(self) -> None:
        # Диалог удалили в рабочем месте: виджет должен начать с чистого листа,
        # а не показывать клиенту переписку, которой больше нет.
        from chatballs.conversations.models import Conversation
        from chatballs.identity.models import EmployeeRole
        from chatballs.testing import TenantAPIClient

        widget = create_web_widget(self.channel, name="Виджет")
        token = self._session(widget.public_key).json()["token"]
        self.client.post(
            "/api/v1/webchat/messages/",
            data=json.dumps({"text": "Здравствуйте"}),
            content_type="application/json",
            headers={"Authorization": f"Bearer {token}"},
        )
        payload = self.client.get(
            "/api/v1/webchat/messages/?since=0",
            headers={"Authorization": f"Bearer {token}"},
        ).json()
        self.assertFalse(payload["reset"])
        last_id = max(message["id"] for message in payload["messages"])

        conversation = Conversation.objects.get(channel=self.channel)
        staff_client = TenantAPIClient()
        staff_client.force_authenticate(
            self.organization.memberships.get(role=EmployeeRole.OWNER).user,
        )
        deleted = staff_client.delete(
            f"/api/v1/organizations/{self.organization.public_id}/conversations/{conversation.pk}/",
        )
        self.assertEqual(deleted.status_code, 204)

        after = self.client.get(
            f"/api/v1/webchat/messages/?since={last_id}",
            headers={"Authorization": f"Bearer {token}"},
        ).json()
        self.assertTrue(after["reset"])
        self.assertEqual(after["messages"], [])

    def test_widget_origin_policy_is_scoped_per_widget(self) -> None:
        allowed = create_web_widget(
            self.channel,
            name="Портал",
            allowed_origins=["https://help.example.test"],
        )
        denied = create_web_widget(
            self.channel,
            name="Кабинет",
            allowed_origins=["https://cabinet.example.test"],
        )

        self.assertEqual(
            self._session(allowed.public_key, "https://help.example.test/article").status_code,
            201,
        )
        self.assertEqual(
            self._session(denied.public_key, "https://help.example.test/article").status_code,
            404,
        )


    def test_declared_host_origin_cannot_override_browser_origin(self) -> None:
        # hostOrigin вычисляет iframe из document.referrer — это заявление
        # клиента. Origin ставит браузер, и заявление его не перебивает.
        widget = create_web_widget(
            self.channel,
            name="Портал",
            allowed_origins=["https://help.example.test"],
        )

        spoofed = self.client.post(
            "/api/v1/webchat/session/",
            data=json.dumps(
                {
                    "widgetKey": widget.public_key,
                    "hostOrigin": "https://help.example.test",
                }
            ),
            content_type="application/json",
            headers={"Origin": "https://evil.example.test"},
        )

        self.assertEqual(spoofed.status_code, 404)
        self.assertFalse(WebSession.objects.exists())

    def test_browser_origin_header_is_enough_without_declared_host_origin(self) -> None:
        widget = create_web_widget(
            self.channel,
            name="Портал",
            allowed_origins=["https://help.example.test"],
        )

        response = self.client.post(
            "/api/v1/webchat/session/",
            data=json.dumps({"widgetKey": widget.public_key}),
            content_type="application/json",
            headers={"Referer": "https://help.example.test/article"},
        )

        self.assertEqual(response.status_code, 201)

    def test_idle_session_stops_being_accepted(self) -> None:
        # Токен живёт в localStorage браузера: на общем компьютере бессрочный
        # открывал бы чужую переписку сколько угодно долго.
        widget = create_web_widget(self.channel, name="Виджет")
        token = self._session(widget.public_key).json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        self.assertEqual(
            self.client.get("/api/v1/webchat/messages/", headers=headers).status_code, 200
        )

        idle = timedelta(seconds=settings.CHATBALLS_WEBCHAT_SESSION_IDLE_SECONDS + 60)
        WebSession.objects.update(last_seen_at=timezone.now() - idle)

        self.assertEqual(
            self.client.get("/api/v1/webchat/messages/", headers=headers).status_code, 401
        )

    def test_active_session_keeps_renewing_itself(self) -> None:
        # Срок отсчитывается от последней активности: посетитель, который
        # переписывается неделями, историю не теряет.
        widget = create_web_widget(self.channel, name="Виджет")
        token = self._session(widget.public_key).json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        WebSession.objects.update(last_seen_at=timezone.now() - timedelta(days=20))

        self.assertEqual(
            self.client.get("/api/v1/webchat/messages/", headers=headers).status_code, 200
        )
        self.assertGreater(
            WebSession.objects.get().last_seen_at, timezone.now() - timedelta(minutes=1)
        )


@override_settings(
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
)
class PublicWebChatThrottlingTests(TestCase):
    """Лимиты публичных endpoint'ов виджета.

    В тестовом окружении ставки обнулены (settings_base), поэтому здесь они
    подставляются классу throttle'а напрямую: api_settings читает их один раз
    при импорте, и override_settings до них не достаёт.
    """

    def setUp(self) -> None:
        bootstrap_owner(
            email="webchat-throttle-owner@example.com",
            password="temporary-password",
        )
        self.organization = Organization.objects.get(slug="demo")
        self.channel = Channel.objects.create(
            organization=self.organization,
            code="website-chat",
            name="Чат сайта",
        )
        self.widget = create_web_widget(self.channel, name="Виджет")
        self.client = APIClient()

    @contextmanager
    def _rates(self, **rates: str):
        original = SimpleRateThrottle.THROTTLE_RATES
        SimpleRateThrottle.THROTTLE_RATES = {**original, **rates}
        cache.clear()
        try:
            yield
        finally:
            SimpleRateThrottle.THROTTLE_RATES = original
            cache.clear()

    def _issue_session(self):
        return self.client.post(
            "/api/v1/webchat/session/",
            data=json.dumps({"widgetKey": self.widget.public_key}),
            content_type="application/json",
        )

    def test_anonymous_session_issue_is_capped_per_client(self) -> None:
        # Каждая выданная сессия — новые Contact, ConnectionIdentity и
        # WebSession: без потолка их наливают сколько угодно.
        with self._rates(webchat_session="2/hour"):
            self.assertEqual(self._issue_session().status_code, 201)
            self.assertEqual(self._issue_session().status_code, 201)
            self.assertEqual(self._issue_session().status_code, 429)

        self.assertEqual(WebSession.objects.count(), 2)

    def test_messages_are_capped_per_session(self) -> None:
        # Смена адреса не должна обнулять лимит: счётчик привязан к токену.
        with self._rates(webchat_session_write="2/min"):
            token = self._issue_session().json()["token"]

            def send(remote_addr: str):
                return self.client.post(
                    "/api/v1/webchat/messages/",
                    data=json.dumps({"text": "Здравствуйте"}),
                    content_type="application/json",
                    headers={"Authorization": f"Bearer {token}"},
                    REMOTE_ADDR=remote_addr,
                )

            self.assertEqual(send("203.0.113.10").status_code, 201)
            self.assertEqual(send("203.0.113.11").status_code, 201)
            self.assertEqual(send("203.0.113.12").status_code, 429)

    def test_polling_is_not_starved_by_the_send_limit(self) -> None:
        # Отправка и чтение считаются раздельно: исчерпанная отправка не
        # должна ронять поллинг ленты, иначе виджет слепнет.
        with self._rates(webchat_session_write="1/min", webchat_session_read="10/min"):
            token = self._issue_session().json()["token"]
            headers = {"Authorization": f"Bearer {token}"}
            self.client.post(
                "/api/v1/webchat/messages/",
                data=json.dumps({"text": "Первое"}),
                content_type="application/json",
                headers=headers,
            )
            blocked = self.client.post(
                "/api/v1/webchat/messages/",
                data=json.dumps({"text": "Второе"}),
                content_type="application/json",
                headers=headers,
            )
            poll = self.client.get("/api/v1/webchat/messages/?since=0", headers=headers)

        self.assertEqual(blocked.status_code, 429)
        self.assertEqual(poll.status_code, 200)
