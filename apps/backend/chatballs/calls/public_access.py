from __future__ import annotations

from dataclasses import dataclass

from django.utils import timezone

from chatballs.calls.errors import (
    CallAccessDenied,
    CallConflict,
    CallInvalidTransition,
    CallTokenError,
)
from chatballs.calls.lifecycle import finish_call, transition_call
from chatballs.calls.models import (
    TERMINAL_CALL_STATUSES,
    CallEndedBy,
    CallInvite,
    CallSession,
    CallStatus,
    ParticipantSide,
)
from chatballs.calls.permissions import ensure_call_access
from chatballs.calls.tokens import (
    CallAccessClaims,
    hash_invite_token,
    issue_call_access_token,
    verify_call_access_token,
)
from chatballs.i18n import t
from chatballs.identity.models import OrganizationMembership
from chatballs.tenancy.context import TenantContext
from chatballs.tenancy.database import tenant_atomic
from chatballs.tenancy.ingress import call_invite_route, call_session_route
from chatballs.tenancy.lookup import load_organization


@dataclass(frozen=True)
class ResolvedInvite:
    invite: CallInvite
    customer_access_token: str


def resolve_invite(*, token: str) -> ResolvedInvite:
    message = t("calls.invite_invalid")
    token_hash = hash_invite_token(token)
    route = call_invite_route(token_hash)
    if route is None:
        raise CallTokenError(message)
    organization = load_organization(route.organization_id)
    if organization is None:
        raise CallTokenError(message)
    context = TenantContext.for_resource(organization)
    with tenant_atomic(context):
        invite = (
            CallInvite.objects.select_for_update(of=("self", "call_session"))
            .select_related(
                "call_session",
                "call_session__initiated_by",
                "connection_identity",
            )
            .filter(
                id=route.resource_id,
                organization=organization,
                token_hash=token_hash,
            )
            .first()
        )
        now = timezone.now()
        if (
            invite is None
            or invite.expires_at <= now
            or invite.opened_at is not None
            or invite.call_session.status in TERMINAL_CALL_STATUSES
        ):
            raise CallTokenError(message)
        invite.opened_at = now
        invite.save(update_fields=["opened_at"])
        access_token = issue_call_access_token(
            call_session_id=invite.call_session_id,
            side=ParticipantSide.CUSTOMER,
            subject_id=str(invite.id),
        )
        return ResolvedInvite(invite=invite, customer_access_token=access_token)


def _authorize_call_access(
    *,
    token: str,
    allow_terminal: bool = False,
    expected_organization_id: int | None = None,
) -> tuple[CallAccessClaims, CallSession, TenantContext]:
    claims = verify_call_access_token(token)
    route = call_session_route(str(claims.call_session_id))
    if route is None or (expected_organization_id is not None
            and route.organization_id != expected_organization_id):
        raise CallTokenError(t("calls.token_invalid"))
    organization = load_organization(route.organization_id)
    if organization is None:
        raise CallTokenError(t("calls.token_invalid"))
    resource_context = TenantContext.for_resource(organization)
    with tenant_atomic(resource_context):
        try:
            call = CallSession.objects.select_related(
                "conversation", "conversation__channel", "initiated_by", "organization"
            ).get(id=claims.call_session_id, organization=organization)
        except CallSession.DoesNotExist:
            raise CallTokenError(t("calls.token_invalid")) from None
        if call.status in TERMINAL_CALL_STATUSES and not allow_terminal:
            raise CallTokenError(t("calls.already_ended"))
        membership = None
        if claims.side == ParticipantSide.STAFF:
            participant = call.participants.select_related("user").filter(
                side=ParticipantSide.STAFF,
                user_id=claims.subject_id,
            ).first()
            valid = participant is not None
            if participant is not None:
                membership = OrganizationMembership.objects.select_related("user").filter(
                    user=participant.user,
                    organization=organization,
                    blocked_at__isnull=True,
                ).first()
                try:
                    ensure_call_access(user=membership, call_session=call)
                except CallAccessDenied:
                    valid = False
        else:
            invite = CallInvite.objects.filter(
                id=claims.subject_id,
                call_session=call,
                organization=organization,
            ).first()
            valid = invite is not None and (
                invite.expires_at > timezone.now()
                or call.status not in {CallStatus.REQUESTED, CallStatus.RINGING}
                or (allow_terminal and call.queue_deadline is not None)
            )
        if not valid:
            raise CallTokenError(t("calls.token_invalid"))
        context = (
            TenantContext.for_membership(membership)
            if membership is not None
            else resource_context
        )
        return claims, call, context


def authorize_call_access_token(
    *,
    token: str,
    allow_terminal: bool = False,
) -> tuple[CallAccessClaims, CallSession]:
    claims, call, _context = _authorize_call_access(
        token=token,
        allow_terminal=allow_terminal,
    )
    return claims, call


def authorize_call_access_context(
    *, token: str, allow_terminal: bool = False, expected_organization_id: int | None = None,
) -> tuple[CallAccessClaims, CallSession, TenantContext]:
    return _authorize_call_access(token=token, allow_terminal=allow_terminal,
        expected_organization_id=expected_organization_id)


def accept_call_by_access_token(*, token: str) -> CallSession:
    claims, call, context = _authorize_call_access(token=token)
    if claims.side == call.initiator_side:
        raise CallTokenError(t("calls.token_invalid"))
    if claims.side == ParticipantSide.STAFF:
        return _answer_customer_call(call=call, context=context, accept=True)
    with tenant_atomic(context):
        try:
            if call.status == CallStatus.REQUESTED:
                call = transition_call(call_session_id=call.id, target_status=CallStatus.RINGING)
            transition_call(call_session_id=call.id, target_status=CallStatus.ACCEPTED)
            return CallSession.objects.select_related("initiated_by").get(
                id=call.id,
                organization=context.organization,
            )
        except CallInvalidTransition as error:
            raise CallConflict(t("calls.invite_cannot_accept")) from error


def decline_call_by_access_token(*, token: str) -> CallSession:
    claims, call, context = _authorize_call_access(token=token, allow_terminal=True)
    if claims.side == call.initiator_side:
        raise CallTokenError(t("calls.token_invalid"))
    if claims.side == ParticipantSide.STAFF:
        return _answer_customer_call(call=call, context=context, accept=False)
    with tenant_atomic(context):
        if call.status == CallStatus.DECLINED:
            return call
        try:
            transition_call(
                call_session_id=call.id,
                target_status=CallStatus.DECLINED,
                ended_by=CallEndedBy.CUSTOMER,
            )
            return CallSession.objects.select_related("initiated_by").get(
                id=call.id,
                organization=context.organization,
            )
        except CallInvalidTransition as error:
            raise CallConflict(t("calls.invite_cannot_decline")) from error


def _answer_customer_call(*, call, context, accept):
    from chatballs.calls.queue_routing import decline_current_offer
    from chatballs.conversations.models import Conversation, LifecycleState
    from chatballs.conversations.services import ClaimError, claim_locked_conversation
    from chatballs.identity.operation_modes import lock_organization

    target = CallStatus.ACCEPTED if accept else CallStatus.DECLINED
    with tenant_atomic(context):
        lock_organization(context.organization_id)
        conversation = Conversation.objects.select_for_update().get(pk=call.conversation_id)
        call = CallSession.objects.select_for_update().get(pk=call.pk)
        if call.initiated_by_id != context.actor_user.id:
            raise CallTokenError(t("calls.token_invalid"))
        if call.status == target:
            return call
        expires_at = call.offer_expires_at or call.invite.expires_at
        if call.status != CallStatus.RINGING or expires_at <= timezone.now():
            raise CallConflict(t("calls.invite_cannot_accept" if accept else "calls.invite_cannot_decline"))
        if not accept and call.queue_deadline:
            return decline_current_offer(context, call)
        try:
            if accept:
                assigned_here = conversation.assigned_operator_id in (None, context.actor_user.id)
                if not assigned_here and not call.queue_deadline:
                    raise ClaimError(t("calls.conversation_taken"))
                if assigned_here:
                    claim_locked_conversation(context=context, conversation=conversation)
                elif conversation.lifecycle != LifecycleState.OPEN:
                    raise ClaimError(t("conversations.not_found"))
            return transition_call(call_session_id=call.id, target_status=target, ended_by=CallEndedBy.STAFF)
        except (ClaimError, CallInvalidTransition) as error:
            raise CallConflict(str(error)) from error


def end_call_by_access_token(*, token: str) -> CallSession:
    claims, call, context = _authorize_call_access(token=token, allow_terminal=True)
    with tenant_atomic(context):
        if claims.side == ParticipantSide.STAFF and call.queue_deadline:
            from chatballs.calls.services import cancel_call

            try:
                return cancel_call(context=context, call_session=call)
            except (CallAccessDenied, CallConflict) as error:
                raise CallTokenError(t("calls.token_invalid")) from error
        return finish_call(call_session_id=call.id, side=claims.side)


def call_state_by_access_token(*, token: str) -> CallSession:
    _claims, call, context = _authorize_call_access(token=token, allow_terminal=True)
    with tenant_atomic(context):
        return CallSession.objects.select_related("initiated_by").get(
            id=call.id,
            organization=context.organization,
        )
