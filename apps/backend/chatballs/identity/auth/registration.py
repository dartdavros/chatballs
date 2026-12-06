from uuid import UUID

from django.contrib.auth import login
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import serializers
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from chatballs.api.permissions import CloudDeliveryOnly
from chatballs.identity.auth.common import validation_response
from chatballs.identity.models import HumanUser
from chatballs.identity.registration_provider import (
    RegistrationRejected,
    RegistrationUnavailable,
    registration_request,
)
from chatballs.identity.sessions import remember_device


class Reference(serializers.Serializer):
    registration_id = serializers.UUIDField()


class Link(Reference):
    token = serializers.RegexField(r"\A[A-Za-z0-9_-]{43}\Z", max_length=43, trim_whitespace=False)


class Signup(Link):
    password = serializers.CharField(trim_whitespace=False, max_length=1024, write_only=True)
    full_name = serializers.CharField(max_length=255, required=False, allow_blank=True)


def link_data(data):
    return {"registration_id": str(data["registration_id"]), "token": data["token"]}


def verified_email(link):
    result = registration_request("inspect", link)
    field = serializers.EmailField(max_length=254)
    try:
        email = field.run_validation(result.get("email"))
    except serializers.ValidationError as error:
        raise RegistrationUnavailable() from error
    if result.get("registration_id") != link["registration_id"]:
        raise RegistrationUnavailable()
    return email


def create_verified_account(email, data):
    if HumanUser.objects.filter(email__iexact=email).exists():
        raise RegistrationRejected(409, "login_required")
    user = HumanUser(email=email, full_name=data.get("full_name", ""))
    validate_password(data["password"], user=user)
    try:
        with transaction.atomic():
            return HumanUser.objects.create_user(email=email, full_name=user.full_name, password=data["password"])
    except IntegrityError:
        if HumanUser.objects.filter(email__iexact=email).exists():
            raise RegistrationRejected(409, "login_required") from None
        raise


def next_step(result):
    try:
        registration_id = str(UUID(result["registration_id"]))
    except (TypeError, ValueError, AttributeError, KeyError) as error:
        raise RegistrationUnavailable() from error
    path = result.get("next_path")
    if path is not None and (not isinstance(path, str) or not path.startswith("/organizations/")
                             or "\\" in path or any(ord(char) < 32 for char in path)):
        raise RegistrationUnavailable()
    return {"registrationId": registration_id, "nextPath": path}


@method_decorator(ensure_csrf_cookie, name="dispatch")
@method_decorator(csrf_protect, name="dispatch")
class RegistrationPreview(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [CloudDeliveryOnly]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        body = Link(data=request.data)
        body.is_valid(raise_exception=True)
        email = verified_email(link_data(body.validated_data))
        return Response({"email": email, "loginRequired": HumanUser.objects.filter(email__iexact=email).exists()})


class RegistrationSignup(RegistrationPreview):
    def post(self, request):
        if request.user.is_authenticated:
            raise RegistrationRejected(409, "session_already_authenticated")
        form = Signup(data=request.data)
        form.is_valid(raise_exception=True)
        link = link_data(form.validated_data)
        email = verified_email(link)
        try:
            user = create_verified_account(email, form.validated_data)
        except ValidationError as error:
            return validation_response(error)
        result = registration_request("confirm", {**link, "account_id": user.pk, "email": user.email})
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        remember_device(request)
        return Response(next_step(result), status=201)


class RegistrationConfirm(RegistrationPreview):
    permission_classes = [CloudDeliveryOnly, IsAuthenticated]

    def post(self, request):
        body = Link(data=request.data)
        body.is_valid(raise_exception=True)
        args = {**link_data(body.validated_data), "account_id": request.user.pk, "email": request.user.email}
        return Response(next_step(registration_request("confirm", args)))


class RegistrationResume(RegistrationConfirm):
    def post(self, request):
        body = Reference(data=request.data)
        body.is_valid(raise_exception=True)
        args = {"registration_id": str(body.validated_data["registration_id"]), "account_id": request.user.pk}
        return Response(next_step(registration_request("resume", args)))
