from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from chatballs.api.permissions import CloudDeliveryOnly
from chatballs.platform.authentication import PlatformTokenAuthentication
from chatballs.platform.errors import ProvisioningError
from chatballs.platform.permissions import HasPlatformCapability
from chatballs.platform.provisioning_command import ProvisioningCommand
from chatballs.platform.provisioning_models import ProvisioningSource
from chatballs.platform.provisioning_service import provision_organization


class ConfirmedOwner(serializers.Serializer):
    account_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    email = serializers.EmailField(max_length=254)


class RegistrationOrganizationView(APIView):
    authentication_classes = [PlatformTokenAuthentication]
    permission_classes = [CloudDeliveryOnly, HasPlatformCapability]
    required_platform_capability = "platform.registrations.provision_verified"

    def put(self, request, registration_id):
        owner = ConfirmedOwner(data=request.data)
        owner.is_valid(raise_exception=True)
        account_id = owner.validated_data["account_id"]
        email = owner.validated_data["email"].lower()
        command = ProvisioningCommand(
            organization_name=email.partition("@")[0], organization_slug=f"cloud-{registration_id.hex}",
            owner_email=email, owner_account_id=account_id, source=ProvisioningSource.SELF_SERVICE,
            idempotency_key=f"cloud-registration/{registration_id}",
        )
        try:
            result = provision_organization(command=command, operator=request.user)
        except ProvisioningError as error:
            return Response({"code": error.code}, status=error.status_code)
        return Response({"registration_id": registration_id, "account_id": account_id,
                         "organizationPublicId": result.organization.public_id}, status=201 if result.created else 200)
