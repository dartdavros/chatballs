import { api } from "../../api/client";

export type PilotOperator = {
  id: number;
  kind: "membership" | "invitation";
  name: string;
  status: "active" | "invited" | "blocked";
  selected: boolean;
};

export type PilotOperatorSelection = { limit: number; items: PilotOperator[] };

export function operatorKey(operator: PilotOperator) {
  return `${operator.kind}:${operator.id}`;
}

export function savePilotOperators(organizationId: string, selected: PilotOperator[]) {
  return api(`/workspace/v1/cloud/organizations/${organizationId}/subscription/operators/`, {
    method: "POST",
    body: JSON.stringify({
      memberships: selected.filter(item => item.kind === "membership").map(item => item.id),
      invitations: selected.filter(item => item.kind === "invitation").map(item => item.id),
    }),
  });
}
