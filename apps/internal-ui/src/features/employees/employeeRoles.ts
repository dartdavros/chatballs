import { t } from "../../i18n";
import type { Role } from "../../types";

export const ROLE_OPTIONS: Array<{ value: Extract<Role, "ADMIN" | "EMPLOYEE">; label: string; description: string }> = [
  { value: "EMPLOYEE", label: t("common.operator"), description: t("admin.works_chat_sees_conversations_their") },
  { value: "ADMIN", label: t("common.administrator"), description: t("admin.full_access_identical_owner_owner") },
];
