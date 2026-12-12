import { describe, expect, it } from "vitest";

import { t } from "../../i18n";
import { portalGuidance } from "./guidance";
import { PORTAL_SETTINGS_SECTIONS } from "./sections";

describe("Подсказки портала", () => {
  it("оставляет клиенту Cloud только действия с собственным доменом", () => {
    const cloud = portalGuidance("CLOUD");
    expect(cloud.missingDomain).toBe(t("portals.cloud_domain_missing"));
    expect(cloud.missingRecord).toBe(t("portals.cloud_record_missing"));
    expect(cloud.dnsHint).toBe(t("portals.cloud_dns_hint"));
    expect(cloud.recordValue("192.0.2.1")).toBe("192.0.2.1");
    for (const section of PORTAL_SETTINGS_SECTIONS) {
      if (section.key === "domain" || section.key === "theme") {
        expect(cloud.lead(section)).not.toBe(section.lead);
      } else {
        expect(cloud.lead(section)).toBe(section.lead);
      }
    }
  });

  it("сохраняет инструкции администратора коробки", () => {
    const box = portalGuidance("SELF_HOSTED");
    expect(box.missingDomain).toBe(t("portals.installation_domain_missing"));
    expect(box.recordValue("192.0.2.1")).toBe(t("portals.ip_of_installation", { value: "192.0.2.1" }));
    for (const section of PORTAL_SETTINGS_SECTIONS) expect(box.lead(section)).toBe(section.lead);
  });
});
