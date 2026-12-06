from chatballs.notifications.models import Notification
from chatballs.notifications.text import notification_text


def notification_payload(notification: Notification, *, unread: bool) -> dict[str, object]:
    params = notification.text_params or {}
    title, body = notification_text(notification)
    return {
        "id": notification.id,
        "type": notification.type,
        "level": notification.level,
        "title": title,
        "body": body,
        "targetRoute": notification.target_route,
        "targetId": notification.target_id,
        "createdAt": notification.created_at.isoformat(),
        "unread": unread,
        # Private details are fetched separately through protected history.
        "transferId": params.get("transferId") if notification.title_key == "transfers.notification" else None,
    }
