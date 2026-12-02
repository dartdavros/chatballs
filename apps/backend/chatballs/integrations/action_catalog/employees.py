"""Read-only employee directory for automation."""

from rest_framework.exceptions import NotFound

from chatballs.identity import employee_queries as queries
from chatballs.integrations.action_catalog.contracts import NativeAccessDenied
from chatballs.integrations.action_catalog.employee_schemas import (
    FILTERS,
    ID,
    OUTPUT,
    PAGE,
)
from chatballs.integrations.action_catalog.file_reads import FILE_RESULT, stream_result
from chatballs.integrations.action_catalog.schema import action, obj
from chatballs.integrations.adapters.contracts import Effect, OperationResult, ResultState
from chatballs.tenancy.database import tenant_atomic


def listing(context, values):
    return OperationResult(ResultState.COMPLETED, queries.list_employees(context.tenant, values))


def detail(context, values):
    return OperationResult(ResultState.COMPLETED, queries.employee_detail(context.tenant, values["user_id"]))


def avatar(context, values):
    with tenant_atomic(context.tenant):
        try:
            file, content_type = queries.employee_avatar(context.tenant, values["user_id"])
        except NotFound:
            raise NativeAccessDenied("context") from None
        stream = file.open("rb")
    return stream_result(context, stream, "avatar", content_type)


for key, inputs, outputs, handler, route, view, capability, execution in (
    ("employees.get", FILTERS, PAGE, listing, "", "EmployeeListView", "employees.view", "local"),
    ("employees.detail.get", obj(user_id=ID), OUTPUT, detail, "<int:user_id>/", "EmployeeDetailView", "employees.view", "local"),
    ("employees.avatar.get", obj(user_id=ID), FILE_RESULT, avatar, "<int:user_id>/avatar/", "EmployeeAvatarView", "", "io"),
):
    action(key=key, title=f"native.{key}", input=inputs, output=outputs, handler=handler,
        capability=capability, scope="organization", route=f"employees/{route}",
        view=f"chatballs.identity.employee_views.{view}", method="GET", effect=Effect.READ, execution=execution)
