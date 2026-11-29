import json

from django.test import TestCase

from chatballs.ai.models import AIAgent, AIAgentStatus
from chatballs.channels.models import Channel
from chatballs.identity.bootstrap import bootstrap_owner
from chatballs.identity.models import (
    EmployeeRole,
    HumanUser,
    Organization,
    OrganizationMembership,
)
from chatballs.integrations.models import (
    Integration,
    IntegrationKind,
    IntegrationProvider,
    IntegrationStatus,
)
from chatballs.testing import TenantAPIClient as APIClient


class AgentCardTestCase(TestCase):
    """Единая сущность «Агент» = канал + AI-конфигурация (ADR-CHATBALLS-0041 §4)."""

    def setUp(self) -> None:
        bootstrap_owner(email="owner@example.com", password="temporary-password")
        self.organization = Organization.objects.get(slug="demo")
        self.operators = self.organization.employee_groups.get(name="Операторы")
        self.client = APIClient()
        self.client.login(username="owner@example.com", password="temporary-password")

    def create_agent(self, name: str = "Приёмная", group_id: int | None = None):
        return self.client.post(
            "/api/v1/agents/",
            data=json.dumps({"name": name, "groupId": group_id}),
            content_type="application/json",
        )


class AgentCardCreateTests(AgentCardTestCase):
    def test_one_step_wizard_creates_channel_and_draft_agent(self) -> None:
        response = self.create_agent(group_id=self.operators.id)

        self.assertEqual(response.status_code, 201)
        card = response.json()["agent"]
        self.assertEqual(card["name"], "Приёмная")
        self.assertEqual(card["groupId"], self.operators.id)
        self.assertEqual(card["aiStatus"], AIAgentStatus.DRAFT)
        self.assertTrue(card["isActive"])
        self.assertEqual(card["connections"], [])
        channel = Channel.objects.get(id=card["id"])
        self.assertEqual(channel.ai_agent.id, card["aiAgentId"])
        self.assertEqual(channel.ai_agent.name, "Приёмная")

    def test_new_agent_defaults_to_its_organizations_connected_chatrouter(self) -> None:
        other = Organization.objects.create(slug="other-provider", name="Other")
        for organization, provider, status in (
            (other, IntegrationProvider.CHATROUTER, IntegrationStatus.OK),
            (self.organization, IntegrationProvider.OPENAI, IntegrationStatus.OK),
            (self.organization, IntegrationProvider.CHATROUTER, IntegrationStatus.UNCHECKED),
        ):
            Integration.objects.create(
                organization=organization, provider=provider, kind=IntegrationKind.LLM_PROVIDER,
                status=status, name=f"{organization.slug}-{provider}", secret="unit-test",
                config={"default_model": "openai/example"},
            )
        unconfigured = self.create_agent(name="Без провайдера").json()["agent"]
        self.assertIsNone(unconfigured["providerIntegrationId"])
        active = Integration.objects.get(organization=self.organization, provider=IntegrationProvider.CHATROUTER)
        active.status = IntegrationStatus.OK
        active.save(update_fields=["status"])
        configured = self.create_agent(name="С провайдером").json()["agent"]
        self.assertEqual(configured["providerIntegrationId"], active.id)
        self.assertIsNone(AIAgent.objects.get(channel_id=unconfigured["id"]).provider_integration_id)

    def test_codes_are_generated_and_unique(self) -> None:
        first = self.create_agent(name="Support line")
        second = self.create_agent(name="Support line!")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 201)
        codes = {first.json()["agent"]["code"], second.json()["agent"]["code"]}
        self.assertEqual(codes, {"support-line", "support-line-2"})

    def test_cyrillic_name_gets_fallback_code(self) -> None:
        response = self.create_agent(name="Продажи")
        self.assertEqual(response.json()["agent"]["code"], "agent")

    def test_empty_name_is_rejected(self) -> None:
        response = self.create_agent(name="   ")
        self.assertEqual(response.status_code, 400)

    def test_foreign_group_is_rejected(self) -> None:
        from chatballs.identity.group_models import EmployeeGroup

        other = Organization.objects.create(slug="other-cards", name="Other")
        foreign = EmployeeGroup.objects.create(organization=other, name="Чужая")
        response = self.create_agent(group_id=foreign.id)
        self.assertEqual(response.status_code, 400)


class AgentCardListDetailTests(AgentCardTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.card_id = self.create_agent(group_id=self.operators.id).json()["agent"]["id"]

    def test_list_returns_cards_with_group_filter(self) -> None:
        self.create_agent(name="Без группы")
        listed = self.client.get("/api/v1/agents/")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.json()["items"]), 2)

        grouped = self.client.get(f"/api/v1/agents/?group={self.operators.id}")
        self.assertEqual(
            [item["id"] for item in grouped.json()["items"]], [self.card_id]
        )
        ungrouped = self.client.get("/api/v1/agents/?group=none")
        self.assertEqual(
            [item["name"] for item in ungrouped.json()["items"]], ["Без группы"]
        )

    def test_list_puts_answering_agents_first_and_disabled_last(self) -> None:
        """Кадр G1: сверху агенты с AI, ниже «Без AI», выключенные — в конце."""
        from chatballs.ai.models import AIAgent, AIAgentStatus
        from chatballs.channels.models import Channel

        draft_id = self.create_agent(name="Бета").json()["agent"]["id"]
        answering_id = self.create_agent(name="Альфа").json()["agent"]["id"]
        AIAgent.objects.filter(channel_id=answering_id).update(status=AIAgentStatus.ACTIVE)
        off_id = self.create_agent(name="Ааа выключенный").json()["agent"]["id"]
        Channel.objects.filter(id=off_id).update(is_active=False)

        listed = self.client.get("/api/v1/agents/").json()["items"]
        order = [item["id"] for item in listed]
        self.assertEqual(order[0], answering_id)
        self.assertEqual(order[-1], off_id)
        self.assertLess(order.index(draft_id), order.index(off_id))

    def test_card_carries_group_color_and_knowledge_total(self) -> None:
        """Кадры G1/G3: точка группы красится цветом группы, а в шапке блока
        «Знания» стоит «N из M» — оба значения приходят с карточкой."""
        from chatballs.ai.models import Knowledge, KnowledgeCategory

        self.operators.color = "#2aa876"
        self.operators.save(update_fields=["color"])
        category = KnowledgeCategory.objects.filter(
            organization=self.organization
        ).first() or KnowledgeCategory.objects.create(
            organization=self.organization, name="Общие"
        )
        Knowledge.objects.create(
            organization=self.organization, category=category, title="Прайс"
        )

        card = self.client.get(f"/api/v1/agents/{self.card_id}/").json()["agent"]
        self.assertEqual(card["groupColor"], "#2aa876")
        self.assertEqual(card["knowledgeTotal"], 1)
        self.assertEqual(card["knowledge"], [])

    def test_connection_row_carries_fields_for_its_subtitle(self) -> None:
        """Кадры G3/G4: подпись строки подключения и код вставки виджета
        собираются из полей подключения."""
        integration = Integration.objects.create(
            organization=self.organization,
            kind=IntegrationKind.MESSENGER,
            provider=IntegrationProvider.TELEGRAM,
            name="Бот",
            channel_id=self.card_id,
            config={"bot_username": "atelie_nord_bot"},
        )

        card = self.client.get(f"/api/v1/agents/{self.card_id}/").json()["agent"]
        connection = card["connections"][0]
        self.assertEqual(connection["id"], integration.id)
        self.assertEqual(connection["botUsername"], "atelie_nord_bot")
        self.assertEqual(connection["email"], "")
        self.assertEqual(connection["allowedOrigins"], [])
        self.assertEqual(connection["widgetPublicKey"], "")

    def test_operator_route_is_not_an_agent_and_reads_never_create_one(self) -> None:
        channel = Channel.objects.create(
            organization=self.organization, code="legacy", name="Legacy"
        )
        response = self.client.get(f"/api/v1/agents/{channel.id}/")
        self.assertEqual(response.status_code, 404)
        listing = self.client.get("/api/v1/agents/")
        self.assertNotIn(channel.pk, [item["id"] for item in listing.json()["items"]])
        self.assertFalse(AIAgent.objects.filter(channel=channel).exists())

    def test_employee_is_denied(self) -> None:
        user = HumanUser.objects.create_user(
            email="employee@example.com", password="employee-password"
        )
        OrganizationMembership.objects.create(
            user=user,
            organization=self.organization,
            role=EmployeeRole.EMPLOYEE,
            position_title="Оператор",
        )
        client = APIClient()
        client.login(username="employee@example.com", password="employee-password")
        self.assertEqual(client.get("/api/v1/agents/").status_code, 403)

    def test_other_organization_card_is_not_found(self) -> None:
        other = Organization.objects.create(slug="other-detail", name="Other")
        foreign = Channel.objects.create(organization=other, code="f", name="F")
        response = self.client.get(f"/api/v1/agents/{foreign.id}/")
        self.assertEqual(response.status_code, 404)


class AgentCardUpdateTests(AgentCardTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.card = self.create_agent(group_id=self.operators.id).json()["agent"]

    def patch(self, **body):
        return self.client.patch(
            f"/api/v1/agents/{self.card['id']}/",
            data=json.dumps(body),
            content_type="application/json",
        )

    def test_rename_updates_channel_and_agent_together(self) -> None:
        response = self.patch(name="Новая приёмная")
        self.assertEqual(response.status_code, 200)
        card = response.json()["agent"]
        self.assertEqual(card["name"], "Новая приёмная")
        agent = AIAgent.objects.get(id=card["aiAgentId"])
        self.assertEqual(agent.name, "Новая приёмная")
        # Код неизменен: он входит в embed-URL виджета.
        self.assertEqual(card["code"], self.card["code"])

    def test_moves_between_groups_and_detaches(self) -> None:
        support = self.organization.employee_groups.get(name="Поддержка")
        moved = self.patch(groupId=support.id)
        self.assertEqual(moved.json()["agent"]["groupId"], support.id)
        detached = self.patch(groupId=None)
        self.assertIsNone(detached.json()["agent"]["groupId"])

    def test_updates_instructions_without_touching_channel(self) -> None:
        response = self.patch(persona="Помощник", instructions="Отвечай кратко")
        card = response.json()["agent"]
        self.assertEqual(card["persona"], "Помощник")
        self.assertEqual(card["instructions"], "Отвечай кратко")
        self.assertEqual(card["name"], self.card["name"])

    def test_deactivates_channel(self) -> None:
        response = self.patch(isActive=False)
        self.assertFalse(response.json()["agent"]["isActive"])

    def test_unknown_knowledge_id_rejects_whole_patch(self) -> None:
        response = self.patch(persona="X", knowledgeIds=[999999])
        self.assertEqual(response.status_code, 400)
        agent = AIAgent.objects.get(id=self.card["aiAgentId"])
        self.assertEqual(agent.persona, "")

    def test_knowledge_selection_semantics(self) -> None:
        # Пустой список снимает выбор; отсутствие ключа — не трогает.
        from chatballs.ai.knowledge_categories import ensure_uncategorized_category
        from chatballs.ai.models import Knowledge

        knowledge = Knowledge.objects.create(
            organization=self.organization,
            category=ensure_uncategorized_category(self.organization),
            title="FAQ",
            content="v1",
        )
        agent = AIAgent.objects.get(id=self.card["aiAgentId"])

        self.assertEqual(self.patch(knowledgeIds=[knowledge.id]).status_code, 200)
        self.assertEqual(agent.knowledge_items.count(), 1)
        self.patch(name="Renamed")
        self.assertEqual(agent.knowledge_items.count(), 1)
        self.patch(knowledgeIds=[])
        self.assertEqual(agent.knowledge_items.count(), 0)

    def test_history_limit_is_saved_and_validated(self) -> None:
        self.assertEqual(self.card["historyLimit"], 20)
        saved = self.patch(historyLimit=100)
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["agent"]["historyLimit"], 100)
        for wrong in (0, 201, "50", 12.5, True, None):
            with self.subTest(value=wrong):
                self.assertEqual(self.patch(historyLimit=wrong).status_code, 400)
        self.assertEqual(AIAgent.objects.get(id=self.card["aiAgentId"]).history_limit, 100)


class AgentCardActivationTests(AgentCardTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.card = self.create_agent().json()["agent"]

    def _byok_integration(self) -> Integration:
        from chatballs.integrations.models import IntegrationProvider
        from chatballs.integrations.services import IntegrationInput, create_integration
        from chatballs.testing import system_tenant_context

        return create_integration(
            context=system_tenant_context(self.organization),
            data=IntegrationInput(
                provider=IntegrationProvider.OPENROUTER,
                name="BYOK",
                secret="sk-byok",
                config={"baseUrl": "https://openrouter.ai/api/v1", "defaultModel": "byok-model"},
            ),
        )

    def test_transcription_integration_is_chosen_separately(self) -> None:
        # Модель ответов не обязана уметь речь в текст: у части провайдеров
        # аудио-эндпоинта нет вовсе, поэтому расшифровку можно увести к другому.
        from chatballs.integrations.models import IntegrationProvider
        from chatballs.integrations.services import IntegrationInput, create_integration
        from chatballs.testing import system_tenant_context

        answering = self._byok_integration()
        whisper = create_integration(
            context=system_tenant_context(self.organization),
            data=IntegrationInput(
                provider=IntegrationProvider.CUSTOM,
                name="Whisper",
                secret="sk-whisper",
                config={
                    "baseUrl": "https://api.groq.com/openai/v1",
                    "defaultModel": "any",
                    "transcriptionModel": "whisper-large-v3",
                },
            ),
        )

        patched = self.client.patch(
            f"/api/v1/agents/{self.card['id']}/",
            data=json.dumps(
                {
                    "providerIntegrationId": answering.id,
                    "transcriptionIntegrationId": whisper.id,
                }
            ),
            content_type="application/json",
        )

        self.assertEqual(patched.status_code, 200)
        self.assertEqual(
            patched.json()["agent"]["transcriptionIntegrationId"], whisper.id
        )
        agent = AIAgent.objects.get(id=self.card["aiAgentId"])
        self.assertEqual(agent.transcription_integration_id, whisper.id)
        self.assertEqual(agent.provider_integration_id, answering.id)

        cleared = self.client.patch(
            f"/api/v1/agents/{self.card['id']}/",
            data=json.dumps({"transcriptionIntegrationId": None}),
            content_type="application/json",
        )
        self.assertEqual(cleared.status_code, 200)
        self.assertIsNone(cleared.json()["agent"]["transcriptionIntegrationId"])

    def test_activation_without_provider_integration_is_rejected(self) -> None:
        # Активация требует выбранного провайдера организации (ADR-CHATBALLS-0042 §2);
        # деактивация свободна.
        response = self.client.post(f"/api/v1/agents/{self.card['id']}/activate/")

        self.assertEqual(response.status_code, 400)
        self.assertIn("провайдера", response.json()["detail"])
        agent = AIAgent.objects.get(id=self.card["aiAgentId"])
        self.assertNotEqual(agent.status, AIAgentStatus.ACTIVE)

    def test_activates_and_deactivates_with_provider(self) -> None:
        integration = self._byok_integration()
        patched = self.client.patch(
            f"/api/v1/agents/{self.card['id']}/",
            data=json.dumps({"providerIntegrationId": integration.id}),
            content_type="application/json",
        )
        self.assertEqual(patched.status_code, 200)
        # Своей модели у агента нет — он следует за интеграцией, и карточка
        # показывает её модель подсказкой.
        self.assertEqual(patched.json()["agent"]["model"], "")
        self.assertEqual(patched.json()["agent"]["providerModel"], "byok-model")

        activated = self.client.post(f"/api/v1/agents/{self.card['id']}/activate/")
        self.assertEqual(activated.status_code, 200)
        self.assertEqual(activated.json()["agent"]["aiStatus"], AIAgentStatus.ACTIVE)

        deactivated = self.client.post(f"/api/v1/agents/{self.card['id']}/deactivate/")
        self.assertEqual(deactivated.status_code, 200)
        self.assertEqual(deactivated.json()["agent"]["aiStatus"], AIAgentStatus.DISABLED)


class AgentCardDeleteTests(AgentCardTestCase):
    def test_deletes_card_with_agent(self) -> None:
        card = self.create_agent().json()["agent"]
        response = self.client.delete(f"/api/v1/agents/{card['id']}/")
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Channel.objects.filter(id=card["id"]).exists())
        self.assertFalse(AIAgent.objects.filter(id=card["aiAgentId"]).exists())

    def test_connections_block_deletion(self) -> None:
        card = self.create_agent().json()["agent"]
        Integration.objects.create(
            organization=self.organization,
            kind=IntegrationKind.MESSENGER,
            provider=IntegrationProvider.TELEGRAM,
            name="Bot",
            channel_id=card["id"],
        )
        response = self.client.delete(f"/api/v1/agents/{card['id']}/")
        self.assertEqual(response.status_code, 409)
        blockers = {item["type"] for item in response.json()["blockers"]}
        self.assertEqual(blockers, {"connections"})
        self.assertTrue(Channel.objects.filter(id=card["id"]).exists())


class AgentCardConnectionTests(AgentCardTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.card = self.create_agent().json()["agent"]
        self.integration = Integration.objects.create(
            organization=self.organization,
            kind=IntegrationKind.MESSENGER,
            provider=IntegrationProvider.TELEGRAM,
            name="Telegram Bot",
        )

    def test_binds_and_unbinds_connection_from_card(self) -> None:
        bound = self.client.post(
            f"/api/v1/agents/{self.card['id']}/connections/",
            data=json.dumps({"integrationId": self.integration.id}),
            content_type="application/json",
        )
        self.assertEqual(bound.status_code, 200)
        self.assertEqual(len(bound.json()["agent"]["connections"]), 1)

        unbound = self.client.delete(
            f"/api/v1/agents/{self.card['id']}/connections/{self.integration.id}/"
        )
        self.assertEqual(unbound.status_code, 200)
        self.assertEqual(unbound.json()["agent"]["connections"], [])
        self.integration.refresh_from_db()
        self.assertIsNone(self.integration.channel_id)

    def test_move_between_agents_requires_force(self) -> None:
        other = self.create_agent(name="Вторая линия").json()["agent"]
        self.client.post(
            f"/api/v1/agents/{self.card['id']}/connections/",
            data=json.dumps({"integrationId": self.integration.id}),
            content_type="application/json",
        )
        conflict = self.client.post(
            f"/api/v1/agents/{other['id']}/connections/",
            data=json.dumps({"integrationId": self.integration.id}),
            content_type="application/json",
        )
        self.assertEqual(conflict.status_code, 409)
        forced = self.client.post(
            f"/api/v1/agents/{other['id']}/connections/",
            data=json.dumps({"integrationId": self.integration.id, "force": True}),
            content_type="application/json",
        )
        self.assertEqual(forced.status_code, 200)
        self.integration.refresh_from_db()
        self.assertEqual(self.integration.channel_id, other["id"])
