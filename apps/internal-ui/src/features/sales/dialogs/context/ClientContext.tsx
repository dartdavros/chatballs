import { useEffect, useState, type ReactNode } from "react";

import { ChannelGlyph } from "../../../../shared/badges";
import { Icon } from "../../../../shared/icons";
import { CopyButton } from "../../../../shared/ui-controls";
import { providerMeta } from "../../../../shared/providers";
import { ContactAvatar } from "../../../conversations/ContactAvatar";
import { ContactEditForm } from "../../../conversations/ContactEditForm";
import { DialogControls } from "../../../conversations/DialogControls";
import { requestContact, updateContactCard, type ApiConversation } from "../../../conversations/model";
import type { ConversationListItem } from "../../../conversations/types";
import type { EmployeeGroupRef } from "../../../../types";
import { t } from "../../../../i18n";
import { SiteDataSection } from "./SiteDataSection";
import { VisitorStateChip } from "../../../conversations/VisitorStateChip";
import { ConversationRating } from "../../../ratings/ConversationRating";
import { ContactEntityLinks } from "../../../integrations/entity-links/ContactEntityLinks";

// Карточка контакта (дизайн-базлайн v2, решение 5): аватар 64 · канал · имя ·
// описание · поля с иконками и «копировать» · «Позвонить» / «Видеозвонок» под
// полями. Ниже — блок «Диалог» и «Заметка» (DialogControls).

export function ClientContext({
  dialog,
  detail,
  groups = [],
  applyConversation,
  startCall,
  viewerId = null,
  assignmentTimeoutMinutes,
}: {
  dialog: ConversationListItem | null;
  detail: ApiConversation | null;
  groups?: Array<EmployeeGroupRef & { color?: string }>;
  applyConversation?: (updated: ApiConversation) => void;
  startCall?: ((kind: "AUDIO" | "VIDEO") => void) | null;
  viewerId?: number | null;
  assignmentTimeoutMinutes?: number;
}) {
  const [requesting, setRequesting] = useState(false);
  const [justRequested, setJustRequested] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const [editing, setEditing] = useState(false);

  // Локальное состояние кнопки принадлежит конкретному диалогу — при переключении сбрасываем.
  useEffect(() => {
    setRequesting(false);
    setJustRequested(false);
    setRequestError(false);
    setEditing(false);
  }, [detail?.id]);

  if (!dialog) {
    return <div className="sales-client-context"><p className="sales-context-muted">{t("conversations.pick_conversation")}</p></div>;
  }
  const channel = providerMeta[dialog.channel];
  const contact = detail?.contact ?? null;
  const email = contact?.email ?? "";
  const phone = contact?.phone ?? "";
  const username = contact?.username ?? "";
  // Факт запроса контакта считает сервер: сообщение могло уйти вне окна истории,
  // загруженного лентой.
  const alreadyRequested = justRequested || Boolean(detail?.contactRequested);
  const canRequest = Boolean(detail?.access?.canReply && contact && detail.connection && !phone && detail.lifecycle === "OPEN");
  const isGuest = dialog.channel === "WEB" && !username && !email;

  async function onRequestContact() {
    if (!detail || requesting) return;
    setRequesting(true);
    setRequestError(false);
    try {
      await requestContact(detail.id);
      setJustRequested(true);
    } catch {
      setRequestError(true);
    } finally {
      setRequesting(false);
    }
  }

  // Логин показывается маркой своего канала: общий значок отправки годился,
  // пока каналов с логином было два, и врал уже на третьем.
  const fields: Array<{ key: string; icon: Parameters<typeof Icon>[0]["name"]; glyph?: ReactNode; text: string; copy?: string; muted?: boolean }> = [];
  if (phone) fields.push({ key: "phone", icon: "phone", text: phone, copy: phone });
  if (dialog.channel === "EMAIL" && email) fields.push({ key: "email", icon: "mail", text: email, copy: email });
  if (username) fields.push({ key: "username", icon: "send", glyph: <ChannelGlyph provider={dialog.channel} size={15} />, text: `@${username} · ${channel.label}`, copy: `@${username}` });
  if (isGuest) fields.push({ key: "guest", icon: "message", text: t("sales.anonymous_session", { channel: channel.label, connection: detail?.connection?.name ?? t("sales.widget") }), muted: true });
  if (fields.length === 0 && detail?.connection) fields.push({ key: "connection", icon: "plug", text: `${channel.label} · ${detail.connection.name}`, muted: true });
  // Компания и город — из карточки контакта (решение 5), без «копировать».
  if (contact?.company) fields.push({ key: "company", icon: "building", text: contact.company });
  if (contact?.city) fields.push({ key: "city", icon: "pin", text: t("sales.city_country", { city: contact.city, country: t("sales.country_russia") }) });
  const canEdit = Boolean(detail?.access?.actions.includes("conversations.operate") && contact && applyConversation);

  return (
    <div className="sales-client-context">
      <div className="ctx-contact">
        <div className="ctx-contact-hero">
          <ContactAvatar avatarUrl={dialog.avatarUrl} initials={dialog.initials} background={dialog.avatarBg} className="ctx-contact-avatar" />
          <span className="ctx-channel-pill" style={{ color: channel.color, background: `color-mix(in srgb, ${channel.color} 14%, var(--surface-card))` }}><i style={{ background: channel.color }} />{channel.label}</span>
        </div>
        {editing && canEdit && detail && contact && applyConversation ? (
          <ContactEditForm
            initial={{ name: contact.name, description: contact.description ?? "", phone: contact.phone ?? "", email: contact.email ?? "", company: contact.company ?? "", city: contact.city ?? "" }}
            onSubmit={async (fields) => { applyConversation(await updateContactCard(detail.id, fields)); setEditing(false); }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <div className="ctx-contact-name">
              <strong>{dialog.name}</strong>
              {canEdit && <button className="ctx-edit-contact" type="button" title={t("sales.edit_contact")} aria-label={t("sales.edit_contact")} onClick={() => setEditing(true)}><Icon name="edit" size={14} /></button>}
            </div>
            {dialog.channel === "WEB" && detail && <VisitorStateChip key={detail.id} conversationId={detail.id} paused={!detail.access?.actions.includes("conversations.view")} />}
            <p className={`ctx-contact-description ${contact?.description ? "" : "is-empty"}`}>{contact?.description || t("sales.no_description")}</p>
          </>
        )}
        <div className="ctx-contact-fields">
          {fields.map((field) => (
            <div className={`ctx-contact-field ${field.muted ? "is-muted" : ""}`} key={field.key}>
              <span>{field.glyph ?? <Icon name={field.icon} size={15} />}</span>
              <span>{field.text}</span>
              {field.copy && <CopyButton value={field.copy} />}
            </div>
          ))}
        </div>
        {startCall && (
          <div className="ctx-call-buttons">
            {detail?.connection?.audioCalls && <button type="button" onClick={() => startCall("AUDIO")}><Icon name="phone" size={15} />{t("sales.call")}</button>}
            {detail?.connection?.videoCalls && <button type="button" onClick={() => startCall("VIDEO")}><Icon name="video" size={15} />{t("sales.video_call")}</button>}
          </div>
        )}
        {contact && !phone && (detail?.access?.canControl || detail?.access?.canReply) && (
          <>
            <button className="ctx-request-contact" type="button" onClick={() => void onRequestContact()} disabled={!canRequest || requesting || alreadyRequested}>
              {requesting ? t("common.sending") : alreadyRequested ? t("sales.contact_details_requested") : t("sales.request_contact_details")}
            </button>
            {requestError && <p className="ctx-error">{t("sales.could_not_send_request_try")}</p>}
          </>
        )}
      </div>

      <SiteDataSection fields={detail?.siteFields} />
      {detail && applyConversation && (
        <DialogControls detail={detail} groups={groups} applyConversation={applyConversation} viewerId={viewerId} assignmentTimeoutMinutes={assignmentTimeoutMinutes}
          afterDialog={<>
            <ContactEntityLinks key={detail.id} />
            {detail.lifecycle === "CLOSED" && <ConversationRating key={detail.id} conversationId={detail.id} />}
          </>} />
      )}
    </div>
  );
}

// Правка карточки контакта (карандаш у имени): имя, описание, телефон, компания, город.
