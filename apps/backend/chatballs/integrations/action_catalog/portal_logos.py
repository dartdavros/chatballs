"""Portal logos use the same file contract as organization logos."""

from functools import partial

from django.core.files.uploadedfile import SimpleUploadedFile

from chatballs.integrations.action_catalog.contracts import NativeAccessDenied
from chatballs.integrations.action_catalog.file_reads import FILE_RESULT, stream_result
from chatballs.integrations.action_catalog.portal_operations import invoke, portal
from chatballs.integrations.action_catalog.portal_public import published
from chatballs.integrations.action_catalog.portal_schemas import ID, OUTPUT, field
from chatballs.integrations.action_catalog.schema import action, obj
from chatballs.integrations.adapters.contracts import Effect
from chatballs.support_portals.logos import change_logo
from chatballs.support_portals.serializers import portal_payload


def download(context, values, *, select_portal=portal):
    row = select_portal(context, values)
    if not row.logo:
        raise NativeAccessDenied("context")
    return stream_result(context, row.logo.open("rb"), "portal-logo", row.logo_content_type)


def upload(context, values):
    row = portal(context, values)
    name, content_type, data = context.open_file(values["file"]["fileId"])
    updated = change_logo(context.tenant, row, upload=SimpleUploadedFile(name, data, content_type))
    return {"portal": portal_payload(updated)}


def delete(context, values):
    updated = change_logo(context.tenant, portal(context, values), remove=True)
    return {"portal": portal_payload(updated)}


for key, method, inputs, output, service, capability, effect in (
    ("portals.logo.get", "GET", obj(portal_id=ID), FILE_RESULT, download, "support.view", Effect.READ),
    ("portals.logo.post", "POST", obj(portal_id=ID, file=field("file", "file", required=True)),
        OUTPUT, upload, "support.operate", Effect.UPDATE),
    ("portals.logo.delete", "DELETE", obj(portal_id=ID), OUTPUT, delete, "support.operate", Effect.DELETE),
):
    action(key=key, title=f"native.{key}", input=inputs, output=output,
        handler=partial(invoke, service=service, capability=capability), capability=capability, scope="organization",
        route="support/portals/<int:portal_id>/logo/", view="chatballs.support_portals.logo_views.PortalLogoView",
        method=method, effect=effect, execution="io")

action(key="portals.public.logo.get", title="native.portals.public.logo.get", input=obj(portal_id=ID),
    output=FILE_RESULT, handler=partial(invoke, service=partial(download, select_portal=published), capability=""),
    capability="", scope="organization", route="api/v1/help/logo/",
    view="chatballs.support_portals.logo_views.PublicPortalLogoView", method="GET", effect=Effect.READ, execution="io")
