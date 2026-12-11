"""Run one tenant's maintenance or poll without starving unrelated organizations."""
import logging
from contextlib import nullcontext

from django.db import close_old_connections

from chatballs.tenancy.context import TenantActorKind, TenantContext
from chatballs.tenancy.database import tenant_atomic
from chatballs.tenancy.ingress import organization_ids
from chatballs.tenancy.lookup import load_organization

logger = logging.getLogger(__name__)


def for_each_tenant(operation, failure, *, transactional=True):
    try:
        ids = organization_ids()
    except Exception:
        logger.exception("%s: could not read organization directory", failure)
        return
    for organization_id in ids:
        try:
            organization = load_organization(organization_id)
            if organization is None:
                continue
            context = TenantContext.for_resource(organization, actor_kind=TenantActorKind.SYSTEM)
            # Network pollers establish their own short tenant transactions.
            with tenant_atomic(context) if transactional else nullcontext():
                operation(context)
        except Exception:
            logger.exception("%s (organization_id=%s)", failure, organization_id)
            close_old_connections()
