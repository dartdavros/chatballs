import uuid
from functools import partial

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.db import transaction
from django.http import FileResponse, Http404

from chatballs.i18n import t
from chatballs.identity.logo_images import read_logo_image
from chatballs.support_portals.categories import ensure_portal_editable
from chatballs.support_portals.models import SupportPortal
from chatballs.tenancy.database import tenant_atomic
from chatballs.tenancy.storage import adjust_storage_usage
from chatballs.tenancy.storage_quota import finalize_storage, reserve_storage


def _delete_logo(organization_id, storage, name):
    with tenant_atomic(organization_id):
        storage.delete(name)


@transaction.atomic
def change_logo(context, portal, *, upload=None, remove=False):
    if remove:
        data, content_type, suffix = b"", "", ""
    elif upload is None:
        raise ValidationError({"file": t("admin.choose_logo_file")})
    else:
        data, content_type, suffix = read_logo_image(upload)
    portal = SupportPortal.objects.select_for_update().get(pk=portal.pk)
    ensure_portal_editable(portal)
    storage = portal.logo.storage
    previous_name = portal.logo.name
    previous_size = portal.logo_size
    new_name = ""
    try:
        if data:
            name = portal.logo.field.generate_filename(portal, f"logo{suffix}")
            reservation_key = f"portal-logo:{uuid.uuid4()}"
            reserve_storage(context=context, expected_bytes=len(data), idempotency_key=reservation_key)
            new_name = storage.save(name, ContentFile(data))
            finalize_storage(context=context, idempotency_key=reservation_key, actual_bytes=len(data))
        portal.logo = new_name
        portal.logo_size = len(data)
        portal.logo_content_type = content_type
        portal.save(update_fields=["logo", "logo_size", "logo_content_type", "updated_at"])
        if previous_name:
            adjust_storage_usage(context=context, delta_bytes=-previous_size)
            transaction.on_commit(
                partial(_delete_logo, context.organization_id, storage, previous_name), robust=True,
            )
    except Exception:
        if new_name:
            storage.delete(new_name)
        raise
    return portal


def logo_response(portal):
    if not portal.logo:
        raise Http404
    try:
        opened = portal.logo.open("rb")
    except FileNotFoundError as error:
        raise Http404 from error
    response = FileResponse(opened, content_type=portal.logo_content_type)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return response
