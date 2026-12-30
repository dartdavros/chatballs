from unittest.mock import patch

from django.test import TestCase

from chatballs.ai.agent_models import AIAgent, AIAgentStatus
from chatballs.ai.provider.base import EmbeddingResult, ProviderError
from chatballs.ai.services import KnowledgeInput, create_knowledge
from chatballs.channels.models import Channel
from chatballs.identity.bootstrap import bootstrap_owner
from chatballs.identity.models import Organization
from chatballs.integrations.models import (
    Integration,
    IntegrationKind,
    IntegrationProvider,
    IntegrationStatus,
)
from chatballs.testing import system_tenant_context


class KnowledgeIndexingProviderTests(TestCase):
    def setUp(self) -> None:
        bootstrap_owner(email="owner@example.com", password="temporary-password")
        self.organization = Organization.objects.get(slug="demo")
        self.channel, self.agent = self.make_agent("site-sales", "Сайт — продажи")

    def make_agent(self, code: str, name: str):
        channel = Channel.objects.create(
            organization=self.organization, code=code, name=name, is_active=True
        )
        agent = AIAgent.objects.create(
            channel=channel,
            name=f"{name} Agent",
            model="openai/gpt-4o-mini",
            status=AIAgentStatus.ACTIVE,
        )
        integration = Integration.objects.create(
            organization=self.organization,
            kind=IntegrationKind.LLM_PROVIDER,
            provider=IntegrationProvider.OPENAI,
            status=IntegrationStatus.OK,
            name=f"Embedding provider {code}",
            secret="unit-test",
        )
        agent.provider_integration = integration
        agent.save(update_fields=["provider_integration"])
        return channel, agent

    def create_knowledge(self, content: str):
        return create_knowledge(
            context=system_tenant_context(self.organization),
            data=KnowledgeInput(
                title="FAQ",
                description="Проверка индексации",
                content=content,
                is_enabled=True,
            ),
        )

    def test_reindex_uses_channel_of_configured_agent(self) -> None:
        result = EmbeddingResult(vector=[0.5, 0.25], model="embedding-test")
        with patch("chatballs.ai.indexing.embed_texts", return_value=[result]) as embed:
            knowledge = self.create_knowledge("Refund policy details.")

        self.assertEqual(embed.call_args.kwargs["channel"], self.channel)
        fragment = knowledge.fragments.get()
        self.assertIsNotNone(fragment.embedding)
        self.assertEqual(fragment.embedding_model, "embedding-test")

    def test_reindex_splits_large_sources_into_safe_embedding_batches(self) -> None:
        content = "\n\n".join("а" * 750 for _ in range(6))

        def fake_embed_texts(**kwargs):
            return [
                EmbeddingResult(vector=[0.5, 0.25], model="embedding-test")
                for _ in kwargs["texts"]
            ]

        with patch(
            "chatballs.ai.indexing.embed_texts", side_effect=fake_embed_texts
        ) as embed:
            knowledge = self.create_knowledge(content)

        self.assertGreaterEqual(len(embed.call_args_list), 2)
        for call in embed.call_args_list:
            self.assertEqual(call.kwargs["channel"], self.channel)
            self.assertLessEqual(sum(len(text) for text in call.kwargs["texts"]), 3_000)
        self.assertTrue(
            all(fragment.embedding is not None for fragment in knowledge.fragments.all())
        )

    def test_reindex_tries_next_configured_agent_when_provider_fails(self) -> None:
        second_channel, _second_agent = self.make_agent("second-line", "Вторая линия")
        result = EmbeddingResult(vector=[0.5, 0.25], model="embedding-test")

        def fake_embed_texts(**kwargs):
            if kwargs["channel"] == self.channel:
                raise ProviderError("provider does not support embeddings")
            return [result]

        with patch(
            "chatballs.ai.indexing.embed_texts", side_effect=fake_embed_texts
        ) as embed:
            knowledge = self.create_knowledge("Refund policy details.")

        used_channels = [call.kwargs["channel"] for call in embed.call_args_list]
        self.assertEqual(used_channels, [self.channel, second_channel])
        self.assertIsNotNone(knowledge.fragments.get().embedding)
