from chatballs.identity.models import HumanUser

from .membership_selection import (
    eligible_memberships,
    operator_invitations,
    operator_memberships,
    suspended_at_transition,
)
from .terms_model import OrganizationTerms


def applied_operator_seats(organization_id, current, snapshot):
    """Resolve the versioned choice against the roster under the organization lock."""
    selection = snapshot.get("pilot_operators")
    previous = current.snapshot.get("pilot_operators") if current else None
    state = current.pilot_operator_state if current else None
    if selection is None:
        return suspended_at_transition(organization_id, current, snapshot), state
    if selection == previous and state is not None:
        return current.suspended_memberships, state

    memberships = operator_memberships(organization_id)
    invitations = operator_invitations(organization_id)
    active_members = set(memberships.filter(eligible_memberships(organization_id)).values_list("pk", flat=True))
    member_ids = set(memberships.values_list("pk", flat=True))
    invite_ids = set(invitations.values_list("pk", flat=True))
    active_invites = invite_ids - set((state or {}).get("suspended_invitations", ()))
    limit = snapshot["limits"]["seats"]

    if previous is None:
        managed = len(active_members) + len(active_invites) > limit
        if managed:
            active_members, active_invites = set(), set()
    else:
        managed = state is not None and state["managed"]
        if managed:
            chosen_invites = set(selection["invitations"])
            active_members = member_ids & set(selection["memberships"])
            # A selected reservation can become a membership while delivery is in flight.
            accepted = invitations.model.objects.filter(
                organization_id=organization_id, pk__in=chosen_invites - invite_ids, accepted_at__isnull=False,
            ).values("email")
            active_members.update(memberships.filter(user__email__in=accepted).values_list("pk", flat=True))
            active_invites = invite_ids & chosen_invites

    return sorted(member_ids - active_members), {
        "managed": managed, "suspended_invitations": sorted(invite_ids - active_invites),
    }


def pilot_operator_roster(organization_id):
    current = OrganizationTerms.objects.filter(pk=organization_id).first()
    if not current or "pilot_operators" not in current.snapshot or not (current.pilot_operator_state or {}).get("managed"):
        return None
    suspended_members = set(current.suspended_memberships or ())
    suspended_invites = set(current.pilot_operator_state["suspended_invitations"])
    memberships = operator_memberships(organization_id).values(
        "pk", "blocked_at", "user__is_active", "user__full_name", "user__email", "user__must_change_password",
    )
    invited = list(operator_invitations(organization_id).values("pk", "email"))
    names = dict(HumanUser.objects.filter(email__in=[row["email"] for row in invited]).values_list("email", "full_name"))
    items = [
        {"kind": "membership", "id": row["pk"], "name": row["user__full_name"] or row["user__email"],
         "status": "blocked" if row["blocked_at"] or not row["user__is_active"] else
                   "invited" if row["user__must_change_password"] else "active",
         "selected": row["pk"] not in suspended_members}
        for row in memberships
    ] + [
        {"kind": "invitation", "id": row["pk"], "name": names.get(row["email"]) or row["email"],
         "status": "invited", "selected": row["pk"] not in suspended_invites}
        for row in invited
    ]
    return {"limit": current.snapshot["limits"]["seats"],
            "items": sorted(items, key=lambda row: (row["status"] != "active", row["status"] == "blocked",
                                                   row["name"].casefold(), row["id"]))}
