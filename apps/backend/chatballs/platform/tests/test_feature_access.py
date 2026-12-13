from datetime import timedelta

from django.test import override_settings
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from chatballs.calls.queue_policy import (
    call_queue_policy,
    routable_groups,
    stored_call_queue,
    validated_call_queue,
)
from chatballs.conversations.quality.history import visible_snapshot_ids
from chatballs.conversations.quality.models import QualityJobState
from chatballs.conversations.quality.test_base import QualityTestBase
from chatballs.conversations.quality.worker import run_quality_analysis
from chatballs.identity.policy import get_effective_access
from chatballs.integrations.models import Integration
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.tenancy.context import TenantActorKind, TenantContext

from .test_organization_terms import TermsTestBase, terms_snapshot


class ProductFeatureTests(TermsTestBase):
    def test_group_queue_is_suspended_and_restored_with_terms(self):
        group = self.group
        connection = Integration(organization=self.second, provider="WEB")
        queue = {"groupIds": [group.pk], "ringSeconds": 20, "waitSeconds": 120}
        connection.config = {"callQueue": queue}
        self.assertEqual(self.deliver().status_code, 200)
        with self.assertRaises(PermissionDenied):
            validated_call_queue(queue, self.second.pk)
        self.assertEqual(call_queue_policy(connection).group_ids, ())
        self.assertFalse(routable_groups(connection).exists())
        self.assertEqual(call_queue_policy(connection).routing_groups(group.pk), ())
        edited = {**call_queue_policy(connection).payload(), "waitSeconds": 90}
        connection.config["callQueue"] = stored_call_queue(connection, edited)
        self.assertEqual(call_queue_policy(connection).group_ids, ())
        self.assertEqual(call_queue_policy(connection).wait_seconds, 90)
        self.snapshot["features"]["group_queues"] = True
        self.assertEqual(self.deliver(2).status_code, 200)
        self.assertEqual(validated_call_queue(queue, self.second.pk), queue)
        self.assertEqual(call_queue_policy(connection).group_ids, (group.pk,))
        self.assertEqual(stored_call_queue(connection, edited)["groupIds"], [])

    def test_organization_totp_policy_does_not_change_personal_credentials(self):
        from chatballs.identity.employee_updates import update_employee
        from chatballs.identity.models import EmployeeRole, OrganizationMembership

        self.assertEqual(self.deliver().status_code, 200)
        actor = self.second_membership
        target = OrganizationMembership.objects.create(
            user=self.person,
            organization=self.second, role=EmployeeRole.EMPLOYEE,
        )
        context = TenantContext.for_membership(actor)
        for required in (True, False):
            outcome = update_employee(context, target.user_id, {"totpRequired": required})
            self.assertFalse(outcome.problem, outcome.data)
            target.refresh_from_db()
            self.assertIs(target.totp_required, required)
            self.assertFalse(target.user.totp_enabled)
            self.assertFalse(self.person.memberships.get(organization=self.first).totp_required)

    def test_supervisor_scope_tracks_plan_without_erasing_stored_links(self):
        from chatballs.identity.models import (
            EmployeeGroupSupervision,
            EmployeeRole,
            OrganizationMembership,
        )
        from chatballs.identity.policy import conversation_visibility

        member = OrganizationMembership.objects.create(
            user=self.person, organization=self.second, role=EmployeeRole.SUPERVISOR,
        )
        EmployeeGroupSupervision.objects.create(organization=self.second, employee=member, group=self.group)
        self.snapshot["features"]["reports"] = True
        for version, enabled in enumerate((True, False, True), 1):
            self.snapshot["features"]["supervisors"] = enabled
            self.assertEqual(self.deliver(version).status_code, 200)
            access = get_effective_access(member)
            self.assertEqual(bool(access["supervisedGroups"]), enabled)
            self.assertEqual(bool(access["reportCapabilities"]), enabled)
            self.assertEqual(bool(conversation_visibility(member)["supervised_group_ids"]), enabled)

    def test_session_follows_terms_without_changing_other_memberships(self):
        def access():
            return get_effective_access(self.second_membership)

        self.assertEqual(access()["productFeatures"], [])
        self.snapshot["features"].update(quality_reviews=True, escalations=True, reports=True)
        self.assertEqual(self.deliver().status_code, 200)
        current = access()
        self.assertEqual(current["productFeatures"], ["escalations", "quality_reviews", "reports"])
        self.assertIn("reports.view", current["reportCapabilities"])
        self.snapshot["features"].update(quality_reviews=False, reports=False)
        self.assertEqual(self.deliver(2).status_code, 200)
        self.assertEqual(access()["productFeatures"], ["escalations"])
        self.assertEqual(access()["reportCapabilities"], [])

    def test_reporting_export_quality_and_escalation_follow_current_terms(self):
        root = f"/api/v1/organizations/{self.second.public_id}/conversations/"
        protected = ("support-report.csv", "support-report.xlsx", "quality/settings/", "queue-policy/")
        period = {"timezone": "UTC", "from": "2026-12-01T00:00:00Z", "to": "2026-12-02T00:00:00Z"}
        with override_settings(CHATBALLS_DELIVERY_MODE="CLOUD"):
            self.assertEqual(self.deliver().status_code, 200)
            self.assertEqual(self.client.get(root + "support-report/access/").data["actions"], [])
            for path in protected:
                with self.subTest(path=path):
                    self.assertEqual(self.client.get(root + path, period).status_code, 403)
            self.snapshot["features"].update(quality_reviews=True, reports=True, escalations=True)
            self.assertEqual(self.deliver(2).status_code, 200)
            self.assertIn("reports.export", self.client.get(root + "support-report/access/").data["actions"])
            for path in protected:
                with self.subTest(path=path):
                    self.assertEqual(self.client.get(root + path, period).status_code, 200)


class QueuedQualityTests(QualityTestBase):
    @override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
    def test_quality_history_respects_window_at_capture_and_execution(self):
        snapshot = terms_snapshot()
        snapshot["features"]["quality_reviews"] = True
        OrganizationTerms.objects.create(organization=self.organization, version=1, snapshot=snapshot)
        self.configure()
        old = self.message()
        recent = self.message()
        expired = timezone.now() - timedelta(days=120)
        self.conversation.messages.filter(pk=old.pk).update(created_at=expired)
        job = self.job()
        self.assertEqual([row["id"] for row in job.history_snapshot], [recent.pk])
        self.conversation.messages.filter(pk=recent.pk).update(created_at=expired)
        self.assertEqual(visible_snapshot_ids(job), set())

    @override_settings(CHATBALLS_DELIVERY_MODE="CLOUD")
    def test_downgrade_stops_an_already_queued_analysis(self):
        snapshot = terms_snapshot()
        snapshot["features"]["quality_reviews"] = True
        terms = OrganizationTerms.objects.create(organization=self.organization, version=1, snapshot=snapshot)
        self.configure()
        job = self.job()
        terms.snapshot["features"]["quality_reviews"] = False
        terms.version = 2
        terms.save()
        system = TenantContext.for_resource(self.organization, actor_kind=TenantActorKind.SYSTEM)
        run_quality_analysis({"job_id": job.pk}, system)
        job.refresh_from_db()
        self.assertEqual((job.state, job.error_code), (QualityJobState.FAILED, "analysis_unavailable"))
