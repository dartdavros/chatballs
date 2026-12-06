from django.utils import timezone

from chatballs.conversations.contact_avatars import refresh_contact_avatar
from chatballs.conversations.models import ConnectionIdentity, Contact


def incoming_identity(organization, integration, inbound):
    identity = (
        ConnectionIdentity.objects.select_related("contact")
        .filter(connection=integration, external_user_id=inbound.user_id)
        .first()
    )
    if identity is None:
        contact = Contact.objects.create(
            organization=organization,
            name=inbound.display_name,
            avatar_url=inbound.avatar_url,
        )
        identity = ConnectionIdentity.objects.create(
            contact=contact,
            connection=integration,
            external_user_id=inbound.user_id,
            display_name=inbound.display_name,
            username=inbound.username,
        )
    elif inbound.username and identity.username != inbound.username:
        identity.username = inbound.username
        identity.save(update_fields=["username"])
    contact = identity.contact
    if inbound.phone:
        if contact.phone != inbound.phone:
            contact.phone = inbound.phone
            contact.save(update_fields=["phone"])
        # Телефон подтвердило именно это подключение (ADR-CHATBALLS-0006).
        if identity.phone_verified_at is None:
            identity.phone_verified_at = timezone.now()
            identity.save(update_fields=["phone_verified_at"])
    # Адрес фото у провайдера храним как было, но показываем оператору не
    # его: страница под CSP `img-src 'self'` чужую картинку не покажет.
    if inbound.avatar_url and contact.avatar_url != inbound.avatar_url:
        contact.avatar_url = inbound.avatar_url
        contact.save(update_fields=["avatar_url"])
    refresh_contact_avatar(integration, inbound, contact)
    return identity
