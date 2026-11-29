from unittest.mock import patch

from django.test import TestCase

from chatballs.ai.models import AIAgent
from chatballs.channels.models import Channel
from chatballs.conversations.ai_turn import AI_TURN_REQUESTED
from chatballs.conversations.inbound_greeting import GREETING_DELIVERY
from chatballs.conversations.ingest import ingest_inbound
from chatballs.conversations.models import Conversation, Message, MessageAuthor
from chatballs.conversations.transports.base import InboundMessage
from chatballs.events.handlers import dispatch
from chatballs.events.models import OutboxEvent
from chatballs.identity.models import Organization
from chatballs.integrations.models import Integration


class InboundGreetingTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name="Greetings", slug="inbound-greetings")
        self.channel = Channel.objects.create(organization=self.organization, code="support", name="Support")
        self.agent = AIAgent.objects.create(channel=self.channel, name="Support", greeting="Welcome!")
        self.connection = self.connect("TELEGRAM")

    def connect(self, provider):
        return Integration.objects.create(organization=self.organization, channel=self.channel,
                                          kind="MESSENGER", provider=provider, name=provider,
                                          config={"bot_username": "support_bot"})

    def receive(self, external_id, text, *, connection=None, user_id="visitor", chat_id="chat"):
        ingest_inbound(connection or self.connection, InboundMessage(
            external_id=external_id, user_id=user_id, chat_id=chat_id, text=text, display_name="Visitor",
        ))

    def greetings(self):
        return OutboxEvent.objects.filter(event_type=GREETING_DELIVERY).order_by("created_at", "pk")

    def test_first_message_without_ai_is_delivered_once_and_keeps_operator_queue(self):
        for provider in ("TELEGRAM", "MAX", "VK"):
            with self.subTest(provider=provider):
                connection = self.connection if provider == "TELEGRAM" else self.connect(provider)
                self.receive("first", "Hello", connection=connection)
                self.receive("first", "Hello", connection=connection)
                self.receive("second", "More details", connection=connection)
                conversation = Conversation.objects.get(connection=connection)
                self.assertEqual(conversation.expected_responder, "OPERATOR")
                greeting = Message.objects.get(conversation=conversation, author_type=MessageAuthor.SYSTEM)
                event = self.greetings().get(aggregate_id=str(conversation.pk))
                self.assertEqual(event.payload["messageId"], greeting.pk)
                with patch("chatballs.conversations.transports.send_reply", return_value=True) as send:
                    dispatch(event)
                send.assert_called_once_with(connection, chat_id="chat", user_id="visitor", text="Welcome!")
        self.assertFalse(OutboxEvent.objects.filter(event_type=AI_TURN_REQUESTED).exists())

    def test_start_repeats_for_existing_visitor_but_reopening_alone_does_not(self):
        self.receive("first", "Hello")
        Conversation.objects.update(lifecycle="CLOSED")
        self.receive("reopen", "Another question")
        self.receive("wrong", "/start@other_bot")
        self.receive("prefix", "/starter")
        self.assertEqual(self.greetings().count(), 1)
        self.receive("start", "/start@Support_Bot deep-link", chat_id="another-chat")
        self.receive("start", "/start@Support_Bot deep-link", chat_id="another-chat")
        self.assertEqual(self.greetings().count(), 2)
        with patch("chatballs.conversations.transports.send_reply", return_value=True) as send:
            dispatch(self.greetings().last())
        send.assert_called_once_with(self.connection, chat_id="another-chat", user_id="visitor", text="Welcome!")

    def test_start_does_not_schedule_ai_but_first_question_still_does(self):
        provider = Integration.objects.create(organization=self.organization, kind="LLM_PROVIDER",
                                              provider="DEMO", name="Demo", secret="demo")
        self.agent.status = "ACTIVE"
        self.agent.provider_integration = provider
        self.agent.model = "demo"
        self.agent.save(update_fields=["status", "provider_integration", "model"])
        self.receive("start", "/start")
        self.receive("first-question", "How can I order?", user_id="second-visitor")
        self.assertEqual(self.greetings().count(), 2)
        turn = OutboxEvent.objects.get(event_type=AI_TURN_REQUESTED)
        self.assertEqual(Message.objects.get(pk=turn.payload["messageId"]).external_id, "first-question")
        greeting = self.greetings().get(aggregate_id=turn.aggregate_id)
        self.assertLessEqual(greeting.created_at, turn.created_at)
