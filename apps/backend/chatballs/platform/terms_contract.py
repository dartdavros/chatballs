from collections.abc import Mapping
from datetime import UTC

from rest_framework import serializers


class StrictObject(serializers.Serializer):
    def to_internal_value(self, data):
        if not isinstance(data, Mapping):
            raise serializers.ValidationError("Expected an object.")
        unknown = data.keys() - self.fields.keys()
        missing = {key for key, field in self.fields.items() if field.required} - data.keys()
        if unknown or missing:
            raise serializers.ValidationError({
                **{key: "Unknown parameter." for key in unknown},
                **{key: "Required." for key in missing},
            })
        return super().to_internal_value(data)


class Period(StrictObject):
    start = serializers.DateTimeField(default_timezone=UTC)
    end = serializers.DateTimeField(default_timezone=UTC)

    def validate(self, data):
        if data["start"] >= data["end"]:
            raise serializers.ValidationError("The end must follow the start.")
        return data


class Limits(StrictObject):
    seats = serializers.IntegerField(min_value=0)
    incoming = serializers.IntegerField(min_value=0)
    hard_incoming_limit = serializers.BooleanField()
    history_months = serializers.IntegerField(min_value=1)
    connections_per_type = serializers.IntegerField(min_value=1, allow_null=True)
    portals = serializers.IntegerField(min_value=1, allow_null=True)


class Features(StrictObject):
    group_queues = serializers.BooleanField()
    supervisors = serializers.BooleanField()
    escalations = serializers.BooleanField()
    quality_reviews = serializers.BooleanField()
    reports = serializers.BooleanField()


class Selection(StrictObject):
    memberships = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_null=True)
    integrations = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_null=True)
    portals = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_null=True)

    def validate(self, data):
        return {key: sorted(set(ids)) if ids is not None else None for key, ids in data.items()}


class PilotOperators(StrictObject):
    revision = serializers.IntegerField(min_value=1)
    memberships = serializers.ListField(child=serializers.IntegerField(min_value=1))
    invitations = serializers.ListField(child=serializers.IntegerField(min_value=1))

    def validate(self, data):
        return {**data, "memberships": sorted(set(data["memberships"])), "invitations": sorted(set(data["invitations"]))}


class TermsSnapshot(StrictObject):
    schema = serializers.ChoiceField(choices=[1])
    period = Period()
    limits = Limits()
    features = Features()
    selected = Selection()
    pilot_operators = PilotOperators(required=False)

    def validate(self, data):
        operators = data.get("pilot_operators")
        if operators is not None and len(operators["memberships"]) + len(operators["invitations"]) > data["limits"]["seats"]:
            raise serializers.ValidationError({"pilot_operators": "The number of choices exceeds the seat limit."})
        return data


class TermsCommand(StrictObject):
    version = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    snapshot = TermsSnapshot()
