import { createContext, useContext } from "react";

import { t } from "../../i18n";
import type { DeliveryMode } from "../../types";
import type { PortalSettingsSection } from "./sections";

export const PortalDeliveryContext = createContext<DeliveryMode>("CLOUD");

export function portalGuidance(mode: DeliveryMode) {
  const cloud = mode === "CLOUD";
  return {
    address: t(cloud ? "portals.cloud_address" : "portals.address_installation"),
    addressNote: t(cloud ? "portals.cloud_address_note" : "portals.address_installation_2"),
    baseHint: t(cloud ? "portals.cloud_base_hint" : "portals.base_domain_hint"),
    missingDomain: t(cloud ? "portals.cloud_domain_missing" : "portals.installation_domain_missing"),
    missingRecord: t(cloud ? "portals.cloud_record_missing" : "portals.administrator_has_not_set_installation"),
    dnsHint: t(cloud ? "portals.cloud_dns_hint" : "portals.domain_no_extra_setup"),
    missingTheme: t(cloud ? "portals.cloud_theme_missing" : "portals.theme_not_installation_build_pick"),
    recordValue: (value: string) => cloud ? value : t("portals.ip_of_installation", { value }),
    lead(section: PortalSettingsSection) {
      if (cloud && section.key === "domain") return t("portals.cloud_custom_domain");
      if (cloud && section.key === "theme") return t("portals.cloud_theme");
      return section.lead;
    },
  };
}

export function usePortalGuidance() {
  return portalGuidance(useContext(PortalDeliveryContext));
}
