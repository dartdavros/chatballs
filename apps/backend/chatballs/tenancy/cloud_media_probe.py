"""Cross-node S3 checks restricted to random, release-owned objects."""
import re
from uuid import UUID

from django.core.management.base import CommandError

from chatballs.tenancy.storage_settings import build_s3_storage


def cross_node_probe(config, action, probe_id, nonce):
    if not re.fullmatch(r"[a-f0-9]{64}", nonce or ""):
        raise CommandError("Invalid probe token")
    key = f"chatballs-probe/release/{UUID(probe_id)}.txt"
    payload = nonce.encode("ascii")
    storage = build_s3_storage(config, probe=True)
    obj = storage.bucket.Object(key)
    if action == "write":
        obj.put(Body=payload, IfNoneMatch="*")
    elif action == "read":
        stream = obj.get()["Body"]
        try:
            if stream.read(len(payload) + 1) != payload:
                raise CommandError("Cross-node object readback mismatch")
        finally:
            stream.close()
    elif action == "remove":
        obj.delete()
    else:
        raise CommandError("Unknown probe action")
