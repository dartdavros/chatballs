import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { Subscription } from "./model";
import type { PilotOperatorSelection } from "./pilotOperatorApi";

export type ConnectionProvider = "TELEGRAM" | "MAX" | "VK" | "EMAIL" | "WEB";
type Choice = { id: number; name: string };
export type ConnectionGroup = { provider: ConnectionProvider; options: Choice[]; selected_id: number | null };
export type ConnectionSelection = {
  groups: ConnectionGroup[]; email_continues: boolean; applying: boolean;
  portal_names?: string[]; hidden_portals?: number;
  operators?: PilotOperatorSelection | null;
};
export type ConnectionStep = "status" | "choose";
export type ConnectionMode = "cancel" | "grace" | "pilot";

export function connectionMode(subscription: Subscription): ConnectionMode | null {
  if (subscription.cancel_scheduled) return "cancel";
  if (subscription.grace_until) return "grace";
  if (subscription.pilot_transition) return "pilot";
  return null;
}

function endpoint(organizationId: string) {
  return `/workspace/v1/cloud/organizations/${organizationId}/subscription/connections/`;
}

export function saveConnections(organizationId: string, ids: number[]) {
  return api<ConnectionSelection>(endpoint(organizationId), {
    method: "POST", body: JSON.stringify({ integration_ids: ids }),
  });
}

export function usePilotConnections(organizationId: string | null, mode: ConnectionMode | null) {
  const [result, setResult] = useState<{ key: string; selection: ConnectionSelection | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = organizationId && mode ? `${organizationId}:${mode}` : null;
  useEffect(() => {
    if (!organizationId || !key) {
      setResult(null);
      return;
    }
    let active = true;
    let timer: number | undefined;
    const load = () => api<ConnectionSelection>(endpoint(organizationId)).then(
      selection => {
        if (!active) return;
        setResult({ key, selection });
        if (selection.applying) timer = window.setTimeout(load, 3000);
      },
      () => { if (active) setResult({ key, selection: null }); },
    );
    void load();
    return () => { active = false; window.clearTimeout(timer); };
  }, [key, organizationId, attempt]);
  return {
    result: key && result?.key === key ? result : null,
    receive(selection: ConnectionSelection) {
      if (!key) return;
      setResult({ key, selection });
      if (mode === "pilot") setAttempt(value => value + 1);
    },
    retry() { setResult(null); setAttempt(value => value + 1); },
  };
}

function currentStep(): ConnectionStep | null {
  const value = new URLSearchParams(location.search).get("pilot-connections");
  return value === "status" || value === "choose" ? value : null;
}

export function usePilotConnectionNavigation() {
  const [step, setStep] = useState(currentStep);
  useEffect(() => {
    const sync = () => setStep(currentStep());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  function navigate(next: ConnectionStep | null) {
    const url = new URL(location.href);
    if (next) url.searchParams.set("pilot-connections", next);
    else url.searchParams.delete("pilot-connections");
    history.pushState(history.state, "", url);
    setStep(next);
  }
  return { step, navigate };
}
