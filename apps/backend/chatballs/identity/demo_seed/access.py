from django.conf import settings
from django.core.exceptions import PermissionDenied


def demo_available():
    return settings.CHATBALLS_DELIVERY_MODE == "SELF_HOSTED"


def require_demo():
    if not demo_available():
        raise PermissionDenied
