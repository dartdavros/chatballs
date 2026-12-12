"""Elect one cloud polling worker per shared PostgreSQL database."""
import logging
import socket
from pathlib import Path

from django.db import DatabaseError, connections

logger = logging.getLogger(__name__)
PAUSED = Path("/tmp/chatballs-cloud-poller.paused")
# Two-key advisory locks occupy a distinct PostgreSQL namespace (objsubid=2).
LOCK = (1128418383, 1)
OWNER_SQL = """
SELECT a.application_name FROM pg_locks l
JOIN pg_stat_activity a ON a.pid = l.pid
WHERE l.locktype='advisory' AND l.classid=%s AND l.objid=%s AND l.objsubid=2
  AND l.granted AND a.datname=current_database()
"""


def identity():
    return "chatballs-poller:" + socket.gethostname()[:44]


def status():
    with connections["default"].cursor() as cursor:
        cursor.execute(OWNER_SQL, LOCK)
        row = cursor.fetchone()
    return {"leader": row is not None, "local": bool(row and row[0] == identity()),
            "paused": PAUSED.exists()}


class PollerElection:
    def __init__(self):
        # A session lock survives putconn(). Closing this wrapper must end the
        # PostgreSQL session, even when ordinary application queries use a pool.
        self.db = connections["default"].copy()
        self.db.settings_dict["OPTIONS"].pop("pool", None)
        self.pid = None

    def close(self):
        self.db.close()
        self.pid = None

    def owns_lock(self):
        if PAUSED.exists():
            self.close()
            return False
        try:
            with self.db.cursor() as cursor:
                cursor.execute("SELECT pg_backend_pid()")
                pid = cursor.fetchone()[0]
                if self.pid != pid:
                    cursor.execute("SELECT set_config('application_name', %s, false)", [identity()])
                    cursor.execute("SELECT pg_try_advisory_lock(%s,%s)", LOCK)
                    if not cursor.fetchone()[0]:
                        return False
                    self.pid = pid
                return True
        except DatabaseError:
            self.close()
            logger.exception("Could not confirm cloud polling leadership")
            return False
