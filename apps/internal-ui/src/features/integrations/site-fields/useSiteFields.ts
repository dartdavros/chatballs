import { useRef, useState } from "react";
import { api } from "../../../api/client";
import type { Integration } from "../model";
import { fieldsSaveError, orderedFields, type SiteField } from "./model";

export function useSiteFields(integration: Integration, onSaved: (integration: Integration) => void) {
  const fields = orderedFields(integration.config.fields ?? []);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function change(next: SiteField[]) {
    if (sending.current) return false;
    sending.current = true;
    const updated = next.map((field, order) => ({ ...field, order }));
    setBusy(true);
    setError(undefined);
    try {
      const response = await api<{ integration: Integration }>(`/api/v1/integrations/${integration.id}/`, {
        method: "PATCH", body: JSON.stringify({ config: { fields: updated } }),
      });
      onSaved(response.integration);
      return true;
    } catch (caught) {
      setError(fieldsSaveError(caught));
      return false;
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return { fields, change, busy, error, clearError: () => setError(undefined) };
}
