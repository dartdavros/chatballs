"""Список агентов отдаётся страницами, поиск и группа — параметры запроса."""

from django.test import TestCase

from chatballs.ai.models import AIAgent
from chatballs.channels.models import Channel
from chatballs.identity.bootstrap import bootstrap_owner
from chatballs.identity.group_models import EmployeeGroup
from chatballs.identity.models import Organization
from chatballs.testing import TenantAPIClient as APIClient


class AgentListPaginationTests(TestCase):
    def setUp(self) -> None:
        bootstrap_owner(email="owner@example.com", password="temporary-password")
        self.organization = Organization.objects.get(slug="demo")
        self.group = EmployeeGroup.objects.create(
            organization=self.organization, name="Вечерняя смена"
        )
        self.channels = [
            Channel.objects.create(
                organization=self.organization,
                code=f"agent-{index:02d}",
                name=f"Агент {index:02d}",
                group=self.group if index >= 21 else None,
            )
            for index in range(25)
        ]
        for channel in self.channels:
            AIAgent.objects.create(organization=self.organization, channel=channel, name=channel.name)
        self.client = APIClient()
        self.client.login(username="owner@example.com", password="temporary-password")

    def _page(self, query: str = "") -> dict:
        response = self.client.get(f"/api/v1/agents/{query}")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_pages_return_all_agents_once_within_the_page_limit(self) -> None:
        page = self._page()
        self.assertEqual(len(page["items"]), 20)
        self.assertEqual(page["total"], len(self.channels))
        second = self._page("?page=2")
        ids = [item["id"] for item in page["items"] + second["items"]]
        self.assertCountEqual(ids, [channel.pk for channel in self.channels])

    def test_filters_are_applied_before_pagination(self) -> None:
        self.assertEqual(self._page(f"?group={self.group.id}")["total"], 4)
        self.assertEqual(self._page("?q=Агент 07")["total"], 1)
        self.assertEqual(self._page("?q=agent-07")["total"], 1)
