"""Server-side email verification and continuation on the private registration service."""

import json
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from django.conf import settings
from rest_framework.exceptions import APIException


class RegistrationUnavailable(APIException):
    status_code = 503
    default_code = "registration_unavailable"


class RegistrationRejected(APIException):
    def __init__(self, status, code):
        self.status_code = status
        super().__init__({"code": code}, code=code)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def registration_request(action, values):
    origin = settings.CHATBALLS_REGISTRATION_ORIGIN.rstrip("/")
    token = settings.CHATBALLS_REGISTRATION_SERVICE_TOKEN
    if not origin or not token:
        raise RegistrationUnavailable()
    try:
        url = urlsplit(origin)
        if (not url.hostname or url.username is not None or url.password is not None or url.query or url.fragment
                or url.path or url.scheme not in (("https", "http") if settings.DEBUG else ("https",))):
            raise RegistrationUnavailable()
        request = Request(f"{origin}/internal/v1/cloud/registrations/{action}/", data=json.dumps(values).encode(),
                          headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"})
        with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=8) as response:
            data = response.read(8193)
        if len(data) > 8192:
            raise RegistrationUnavailable()
        result = json.loads(data)
        if not isinstance(result, dict):
            raise RegistrationUnavailable()
        return result
    except HTTPError as error:
        status = error.code
        error.close()
        if status in (404, 409):
            raise RegistrationRejected(status, "registration_invalid" if status == 404 else "registration_conflict") from error
        raise RegistrationUnavailable() from error
    except (OSError, ValueError, HTTPException) as error:
        raise RegistrationUnavailable() from error
