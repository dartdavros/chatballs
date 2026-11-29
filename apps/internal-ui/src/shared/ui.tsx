import type { ReactNode } from "react";

import type { Employee, Role, SessionUser } from "../types";
import { FormField } from "./form-controls";
import { Icon, LogoSpinner } from "./icons";

type IconName = Parameters<typeof Icon>[0]["name"];
import { Button } from "./ui-controls";
import { initials } from "./utils";
import { t } from "../i18n";

export function Avatar({ user, employee, background }: { user?: SessionUser; employee?: Employee | Pick<Employee, "fullName" | "email" | "avatarUrl">; background?: string }) {
  const label = employee ? initials(employee.fullName, employee.email) : initials(user?.fullName ?? "", user?.email ?? "");
  const photo = employee ? employee.avatarUrl : user?.avatarUrl;
  // Фото сотрудника (дизайн-базлайн v2); без фото — инициалы на подложке:
  // по умолчанию акцент, в списке сотрудников — цвет из палитры (кадр E1).
  if (photo) return <span className="avatar has-photo"><img src={photo} alt="" /></span>;
  return <span className="avatar" style={background ? { background } : undefined}>{label}</span>;
}

export function PageHeader({ title, text, action }: { title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="page-header">
      <div><h1>{title}</h1>{text && <p>{text}</p>}</div>
      {action}
    </div>
  );
}

export type StatusPillKey = "normal" | "active" | "published" | "blocked" | "disabled" | "invited" | "archived" | "draft" | "healthy" | "error" | "pending" | "unchecked";

export function StatusPill({ status, label: labelOverride }: { status: StatusPillKey; label?: string }) {
  const map = {
    normal: ["var(--success-bg)", "var(--success-border)", "var(--success-text)", t("shared.running")],
    active: ["transparent", "transparent", "var(--success-text)", t("shared.active")],
    published: ["var(--success-bg)", "var(--success-border)", "var(--success-text)", t("shared.published")],
    blocked: ["transparent", "transparent", "var(--error-text)", t("shared.blocked")],
    disabled: ["transparent", "transparent", "var(--warning-text)", t("shared.inactive")],
    invited: ["transparent", "transparent", "var(--primary-text)", t("shared.invited")],
    archived: ["var(--n-9)", "var(--n-7)", "var(--n-4)", t("shared.archived")],
    draft: ["var(--n-10)", "var(--n-7)", "var(--n-4)", t("common.draft")],
    healthy: ["var(--success-bg)", "var(--success-border)", "var(--success-text)", t("shared.running")],
    error: ["var(--error-bg)", "var(--error-border)", "var(--error-text)", t("common.error")],
    pending: ["var(--warning-bg)", "var(--warning-border)", "var(--warning-text)", t("shared.checking")],
    unchecked: ["var(--n-10)", "var(--n-7)", "var(--n-4)", t("shared.never_checked")],
  } as const;
  const [bg, border, color, label] = map[status];
  const dotStyle = status === "archived"
    ? { background: "transparent", border: `1.5px solid ${color}` }
    : { background: color };
  return <span className={`status-pill ${status}`} style={{ background: bg, borderColor: border, color }}><span style={dotStyle} />{labelOverride ?? label}</span>;
}

const ROLE_LABELS: Record<Role, string> = {
  SUPERVISOR: t("supervision.role"),
  OWNER: t("common.owner"),
  ADMIN: t("common.administrator"),
  EMPLOYEE: t("common.operator"),
};

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role] ?? role;
}

export function RoleBadge({ role }: { role: Role }) {
  return <span className={`role-badge ${role.toLowerCase()}`}>{roleLabel(role)}</span>;
}

export function ContentState({ icon, tone = "primary", title, text, action, className = "" }: { icon: ReactNode; tone?: "primary" | "warning"; title: string; text: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={`content-state ${className}`.trim()}>
      <span className={`content-state-icon is-${tone}`}>{icon}</span>
      <strong>{title}</strong>
      <p>{text}</p>
      {action}
    </div>
  );
}

export function ReadOnlyField({ label, value, editable = false, mono = false, wide = false }: { label: string; value: string; editable?: boolean; mono?: boolean; wide?: boolean }) {
  return <FormField label={label} value={value} mono={mono} wide={wide} disabled={!editable} />;
}

export function PasswordField({ label, value = "", placeholder = "" }: { label: string; value?: string; placeholder?: string }) {
  return <FormField label={label} value={value} placeholder={placeholder} type="password" />;
}

/** Сегмент-переключатель. Третий и четвёртый элементы кортежа — иконка пункта
 *  и подсказка (кадр PT7: «Текст / Вместе / Просмотр»). */
export function Segmented<T extends string>({ className = "", value, setValue, items, disabledKeys = [] }: { className?: string; value: T; setValue: (value: T) => void; items: Array<[T, string] | [T, string, IconName, string]>; disabledKeys?: readonly T[] }) {
  return (
    <div className={`segmented ${className}`.trim()}>
      {items.map(([key, label, icon, title]) => (
        <button className={value === key ? "active" : ""} key={key} data-tip={title} type="button" disabled={disabledKeys.includes(key)} onClick={() => setValue(key)}>
          {icon && <Icon name={icon} size={14} strokeWidth={1.9} />}
          {label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ title }: { title: string }) {
  return <div className="empty-state"><strong>{title}</strong></div>;
}

export function LoadingState({ variant = "page" }: { variant?: "page" | "inline" }) {
  return <div className={`loading-state ${variant}`}><LogoSpinner size={variant === "inline" ? 22 : 32} /></div>;
}

export function LoadingScreen() {
  return <main className="state-screen"><LogoSpinner size={56} /></main>;
}

export function ErrorScreen({ retry }: { retry: () => void }) {
  return <main className="state-screen"><div className="state-card"><strong>{t("shared.loading_failed")}</strong><Button variant="primary" onClick={retry}>{t("common.try_again")}</Button></div></main>;
}

export function PermissionScreen({ onReturn }: { onReturn: () => void }) {
  return (
    <main className="state-screen">
      <div className="state-card">
        <strong>{t("shared.403_access_denied")}</strong>
        <span>{t("shared.role_has_no_access_section")}</span>
        <Button variant="primary" onClick={onReturn}>{t("shared.go_back")}</Button>
      </div>
    </main>
  );
}
