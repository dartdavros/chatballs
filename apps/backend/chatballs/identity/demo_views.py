"""Демо-данные организации: статус, установка, удаление («Настройки»)."""


from django.core.exceptions import ValidationError
from django.http import FileResponse
from rest_framework import serializers
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from chatballs.api.permissions import HasCapability
from chatballs.identity.demo_media import open_avatar
from chatballs.identity.demo_seed import service
from chatballs.identity.demo_seed.access import demo_available
from chatballs.identity.demo_seed.reinstallation import request_reinstall


def _error(error: ValidationError, status: int) -> Response:
    if hasattr(error, "message_dict"):
        detail = "; ".join(
            message for messages in error.message_dict.values() for message in messages
        )
    else:
        detail = "; ".join(error.messages)
    return Response({"detail": detail}, status=status)


class SelfHostedDemo(BasePermission):
    def has_permission(self, request, view):
        return demo_available()


class DemoDataView(APIView):
    permission_classes = [SelfHostedDemo, HasCapability]
    required_capabilities = {
        "GET": "settings.view",
        "POST": "company.manage",
        "DELETE": "company.manage",
    }

    def get(self, request: Request) -> Response:
        return Response(service.demo_status(request.tenant_context.organization))

    def post(self, request: Request) -> Response:
        try:
            service.request_install(context=request.tenant_context, actor=request.user)
        except service.DemoBusy as error:
            return _error(error, 409)
        except ValidationError as error:
            return _error(error, 400)
        return Response(service.demo_status(request.tenant_context.organization), status=202)

    def delete(self, request: Request) -> Response:
        try:
            service.request_remove(context=request.tenant_context, actor=request.user)
        except service.DemoBusy as error:
            return _error(error, 409)
        except ValidationError as error:
            return _error(error, 400)
        return Response(service.demo_status(request.tenant_context.organization), status=202)


class DemoReinstallInput(serializers.Serializer):
    requestId = serializers.UUIDField()
    generation = serializers.UUIDField(allow_null=True)
    previousRequestId = serializers.UUIDField(allow_null=True)


class DemoReinstallView(APIView):
    permission_classes = [SelfHostedDemo, HasCapability]
    required_capabilities = {"POST": "company.manage"}

    def post(self, request: Request) -> Response:
        command = DemoReinstallInput(data=request.data)
        command.is_valid(raise_exception=True)
        data = command.validated_data
        try:
            request_reinstall(
                context=request.tenant_context, actor=request.user, request_id=data["requestId"],
                generation=data["generation"], previous_request_id=data["previousRequestId"],
            )
        except service.DemoBusy as error:
            return _error(error, 409)
        except ValidationError as error:
            return _error(error, 400)
        return Response(service.demo_status(request.tenant_context.organization), status=202)


class DemoMediaView(APIView):
    """Публичные медиа демо-набора (аватары контактов) из пакета бэкенда.

    Отдаёт только файлы каталога demo_seed/data/media/avatars; путь
    нормализуется, выход за каталог невозможен.
    """

    authentication_classes: list = []
    permission_classes = [AllowAny]

    def get(self, request: Request, name: str):
        stream, content_type = open_avatar(name)
        response = FileResponse(stream, content_type=content_type)
        response["Cache-Control"] = "public, max-age=86400"
        return response
