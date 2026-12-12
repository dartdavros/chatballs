from django.db import connections
from django.test import TransactionTestCase

from chatballs.events.cloud_poller import PollerElection, status


class CloudPollerElectionTests(TransactionTestCase):
    def test_pooled_application_does_not_retain_lock_after_drain(self):
        options = connections["default"].settings_dict["OPTIONS"]
        original = options.copy()
        try:
            options["pool"] = {"min_size": 1, "max_size": 4}
            leader = PollerElection()
            self.assertIn("pool", options)
        finally:
            options.clear()
            options.update(original)
        try:
            self.assertTrue(leader.owns_lock())
            self.assertIsNone(leader.db.pool)
        finally:
            leader.close()
        self.assertFalse(status()["leader"])

    def test_only_one_session_polls_and_standby_can_take_over(self):
        primary, standby = PollerElection(), PollerElection()
        try:
            self.assertTrue(primary.owns_lock())
            self.assertTrue(primary.owns_lock())
            self.assertTrue(status()["local"])
            self.assertFalse(standby.owns_lock())
            primary.close()
            self.assertTrue(standby.owns_lock())
            self.assertFalse(primary.owns_lock())
        finally:
            primary.close()
            standby.close()
        self.assertFalse(status()["leader"])
