from django.test import override_settings

from chatballs.conversations.quality.models import QualityJobState
from chatballs.conversations.quality.test_base import QualityTestBase
from chatballs.conversations.quality.worker import run_quality_analysis
from chatballs.platform.terms_model import OrganizationTerms
from chatballs.tenancy.context import TenantActorKind, TenantContext

from .test_organization_terms import TermsTestBase, terms_snapshot


class ProductFeatureTests(TermsTestBase):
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
