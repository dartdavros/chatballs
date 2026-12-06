from django.urls import path

from chatballs.platform import views
from chatballs.platform.registration_views import RegistrationOrganizationView
from chatballs.platform.terms_views import OrganizationTermsView
from chatballs.platform.usage_views import UsageView

urlpatterns = [
    path("managed/registrations/<uuid:registration_id>/organization", RegistrationOrganizationView.as_view()),
    path("managed/organizations/<uuid:public_id>/usage", UsageView.as_view()),
    path("managed/organizations/<uuid:public_id>/terms", OrganizationTermsView.as_view()),
    path(
        "organizations",
        views.OrganizationProvisionView.as_view(),
        name="platform-organizations-provision",
    ),
]
