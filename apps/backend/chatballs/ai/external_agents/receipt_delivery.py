"""Project current delivery states onto a receipt's stable identities."""

from chatballs.ai.external_agents.delivery_models import ExternalAgentDeliveryItem
from chatballs.conversations.models import Message


def aggregate_states(states):
    states = set(states)
    if "queued" in states:
        return "queued"
    return next(iter(states)) if len(states) == 1 else "partial"


def current_ack(tombstone):
    ack = tombstone.ack
    if not ack.get("deliveryId"):
        return ack
    states = dict(ExternalAgentDeliveryItem.objects.filter(
        organization_id=tombstone.organization_id, delivery__public_id=ack["deliveryId"],
        delivery__request__public_id=tombstone.request_id,
    ).values_list("message_id", "state"))
    missing = [int(item["messageId"]) for item in ack["items"]
               if item["state"] == "queued" and int(item["messageId"]) not in states]
    if missing:
        # Delivery checkpoints expire before the corresponding public messages.
        # The immutable acceptance receipt keeps IDs, while those messages
        # retain their final delivery facts independently of the checkpoint.
        messages = Message.including_tests.filter(organization_id=tombstone.organization_id, pk__in=missing)
        for identifier, fact in messages.values_list("pk", "ai_delivery"):
            if delivery := fact.get("externalDelivery"):
                states[identifier] = delivery["state"]
        for identifier in missing:
            states.setdefault(identifier, "unknown")
    items = [{**item, "state": states.get(int(item["messageId"]), item["state"])} for item in ack["items"]]
    return {**ack, "state": aggregate_states(item["state"] for item in items), "items": items}
