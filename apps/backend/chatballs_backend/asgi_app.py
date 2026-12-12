import os
from importlib import import_module

from django.conf import settings

from chatballs_backend.speech_asgi import speech_safe_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "chatballs_backend.settings_app")

# Django initializes before consumers import models.
django_asgi_app = speech_safe_application()

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402

from chatballs.calls.routing import websocket_urlpatterns as call_routes  # noqa: E402
from chatballs.conversations.routing import (  # noqa: E402
    websocket_urlpatterns as conversation_routes,
)

# Load HTTP views in each worker before it accepts traffic. Lazy URL imports
# otherwise block concurrent first requests on the Python import lock.
import_module(settings.ROOT_URLCONF)

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": URLRouter(call_routes + conversation_routes),
    }
)
