import { useLayoutEffect, useRef, useState, type FormEvent } from "react";

import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import type { EmployeeGroup } from "../../types";
import { createEmployee } from "./api";
import { CloudInviteRole, hasInviteSeat, type InviteRole } from "./CloudInviteRole";
import { CreateField, CreateStep } from "./EmployeeCreateFields";
import { EmployeeGroupPicks } from "./EmployeeGroupPicks";
import type { SeatAvailabilityProps } from "./SeatAvailability";

type Props = {
  groups: EmployeeGroup[];
  organization: string;
  seats: SeatAvailabilityProps;
  onClose: () => void;
  onInvite: (role: InviteRole) => void;
  refresh: () => Promise<void>;
};

export function CloudInviteDrawer({ groups, organization, seats, onClose, onInvite, refresh }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [role, setRole] = useState<InviteRole>("EMPLOYEE");
  const [fullName, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [positionTitle, setPosition] = useState("");
  const [groupIds, setGroups] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const hasSeat = hasInviteSeat(role, seats.free);
  const ready = hasSeat && !submitting && Boolean(fullName.trim() && email.trim() && positionTitle.trim());
  const hint = !hasSeat ? "" : email.trim()
    ? t("employees.invitation_hint", { email: email.trim() }) : t("employees.work_email");

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const opener = document.activeElement;
    node.showModal();
    title.current?.focus({ preventScroll: true });
    return () => {
      node.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setSubmitting(true);
    setError("");
    try {
      await createEmployee({
        fullName: fullName.trim(), email: email.trim(), phone: phone.trim(), positionTitle: positionTitle.trim(),
        role, groupIds, passwordMode: "mail",
      });
      onInvite(role);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("admin.creation_failed"));
      await refresh();
      setSubmitting(false);
    }
  }

  return (
    <dialog ref={dialog} aria-modal="true" aria-labelledby="invite-title" className="employee-create-drawer cloud-invite"
      onCancel={event => { event.preventDefault(); if (!submitting) onClose(); }}
      onClick={event => {
        if (submitting || event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right) onClose();
      }}>
      <header>
        <div>
          <h2 id="invite-title" tabIndex={-1} ref={title}>{t("admin.new_operator")}</h2>
          <span>{t("admin.credentials_role_groups")}</span>
        </div>
        <button type="button" disabled={submitting} aria-label={t("common.close")} onClick={onClose}>
          <Icon name="xCircle" size={19} strokeWidth={1.8} />
        </button>
      </header>
      <form className="employee-create-body" id="invite-employee" onSubmit={submit}
        aria-busy={submitting} inert={submitting} onChange={() => setError("")}>
        <CreateStep number="1" title={t("admin.credentials")}>
          <div className="employee-create-grid">
            <CreateField label={t("common.name")} value={fullName} onChange={setName} placeholder={t("admin.first_last_name")} required />
            <CreateField label={t("common.phone")} value={phone} onChange={setPhone} placeholder="+7 …" type="tel" />
            <CreateField className="wide" label={t("admin.work_email_used_sign")} value={email} onChange={setEmail}
              placeholder="name@company.ru" mono type="email" required />
          </div>
        </CreateStep>
        <CloudInviteRole role={role} onChange={setRole} seats={seats} />
        <CreateStep number="3" title={t("admin.position_groups")}>
          <CreateField className="is-single" label={t("common.position")} value={positionTitle}
            onChange={setPosition} placeholder={t("admin.e_g_operator")} required />
          {groups.length > 0 && (
            <EmployeeGroupPicks groups={groups} selected={groupIds} disabled={submitting} onChange={setGroups} />
          )}
        </CreateStep>
        <CreateStep number="4" title={t("employees.first_access")}>
          <div className="employee-choice is-on invite-mail">
            <i aria-hidden="true"><span /></i>
            <span>
              <strong>{t("admin.send_work_email")}</strong>
              <small>{t("employees.email_link", { name: organization })}</small>
            </span>
          </div>
        </CreateStep>
      </form>
      <footer>
        {error ? <span className="is-error" role="alert">{error}</span> : <span>{hint}</span>}
        <div>
          <button type="button" className="secondary-button" disabled={submitting} onClick={onClose}>{t("common.cancel")}</button>
          <button form="invite-employee" className="primary-button" disabled={!ready} type="submit">{t("employees.invite")}</button>
        </div>
      </footer>
    </dialog>
  );
}
