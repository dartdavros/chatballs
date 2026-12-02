"""Group effects retain tenant boundaries, role checks and supervision audit."""

from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from chatballs.conversations.comment_test_base import CommentTransactionTestBase
from chatballs.identity import group_services
from chatballs.identity.group_models import EmployeeGroup, EmployeeGroupMember
from chatballs.identity.models import AuditEvent, HumanUser, OrganizationMembership
from chatballs.identity.supervision_models import EmployeeGroupSupervision
from chatballs.integrations.action_catalog.testing import execute_action
from chatballs.integrations.execution.runner import run_one
from chatballs.integrations.scenarios.values import InvalidValues
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic


class NativeGroupTests(CommentTransactionTestBase):
    def test_create_update_delete_and_replay_keep_product_audit(self):
        run, output = execute_action(self.context, "groups.post", {
            "name": "Support", "color": "#ABCDEF"})
        self.assertEqual(run.state, "completed")
        group_id = output["group"]["id"]
        self.assertEqual(output["group"]["color"], "#abcdef")
        run_one(self.context, run.public_id)
        with tenant_atomic(self.context):
            self.assertEqual(EmployeeGroup.objects.filter(organization=self.organization).count(), 1)
            self.assertEqual(AuditEvent.objects.filter(action="identity.group_created").count(), 1)
        run, output = execute_action(self.context, "groups.group.patch", {
            "group_id": group_id, "name": "Operations"})
        self.assertEqual(run.state, "completed")
        self.assertEqual(output["group"]["memberCount"], 0)
        run, output = execute_action(self.context, "groups.get", {})
        self.assertEqual(run.state, "completed")
        self.assertEqual([row["name"] for row in output["items"]], ["Operations"])
        run, output = execute_action(self.context, "groups.group.delete", {"group_id": group_id})
        self.assertEqual(run.state, "completed")
        self.assertEqual(output, {"deleted": True})

    def test_membership_edits_are_denied_even_for_local_employees(self):
        with tenant_atomic(self.context):
            group = EmployeeGroup.objects.create(organization=self.organization, name="Original")
        with self.assertRaises(InvalidValues):
            execute_action(self.context, "groups.group.patch", {
                "group_id": group.id, "name": "Changed", "memberIds": [self.author.id]})
        with tenant_atomic(self.context):
            group.refresh_from_db()
            self.assertEqual(group.name, "Original")
            self.assertFalse(AuditEvent.objects.filter(action="identity.group_updated").exists())

    def test_foreign_group_is_not_addressable(self):
        with tenant_atomic(TenantContext.for_resource(self.foreign)):
            group = EmployeeGroup.objects.create(organization=self.foreign, name="Foreign")
        for key in ("groups.group.patch", "groups.group.delete"):
            run, _ = execute_action(self.context, key, {"group_id": group.id})
            self.assertEqual(run.state, "failed")

    def test_service_checks_current_role_and_blocked_membership(self):
        for role in ("EMPLOYEE", "SUPERVISOR"):
            user = HumanUser.objects.create_user(email=f"{role}@native-groups.test")
            member = OrganizationMembership.objects.create(
                organization=self.organization, user=user, role=role)
            context = TenantContext.for_membership(member)
            with tenant_atomic(context), self.assertRaises(PermissionDenied):
                group_services.create_group(context, {"name": "Forbidden"})
        OrganizationMembership.objects.filter(pk=self.membership.pk).update(blocked_at=timezone.now())
        with tenant_atomic(self.context), self.assertRaises(PermissionDenied):
            group_services.create_group(self.context, {"name": "Blocked"})

    def test_delete_preserves_group_members(self):
        with tenant_atomic(self.context):
            group = EmployeeGroup.objects.create(organization=self.organization, name="Members")
            EmployeeGroupMember.objects.create(organization=self.organization, group=group, employee=self.membership)
        run, _ = execute_action(self.context, "groups.group.delete", {"group_id": group.pk})
        self.assertEqual(run.state, "failed")
        with tenant_atomic(self.context):
            self.assertTrue(group.member_links.filter(employee=self.membership).exists())

    def test_delete_preserves_assigned_supervisors(self):
        user = HumanUser.objects.create_user(email="supervisor@native-groups.test")
        supervisor = OrganizationMembership.objects.create(
            organization=self.organization, user=user, role="SUPERVISOR")
        with tenant_atomic(self.context):
            group = EmployeeGroup.objects.create(organization=self.organization, name="Control")
            EmployeeGroupSupervision.objects.create(
                organization=self.organization, group=group, employee=supervisor)
        run, _ = execute_action(self.context, "groups.group.delete", {"group_id": group.id})
        self.assertEqual(run.state, "failed")
        with tenant_atomic(self.context):
            self.assertTrue(supervisor.supervision_links.filter(group=group).exists())
            self.assertFalse(AuditEvent.objects.filter(action="identity.group_deleted").exists())
