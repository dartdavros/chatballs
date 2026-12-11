from django.test import TransactionTestCase

from chatballs.events.cloud_poller import PollerElection, status


class CloudPollerElectionTests(TransactionTestCase):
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
