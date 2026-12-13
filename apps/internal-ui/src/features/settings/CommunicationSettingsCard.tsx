import { useEffect, useState } from "react";

import { useCloud } from "../../auth/productFeatures";
import type { relayAccess } from "../../auth/access";
import { api } from "../../api/client";
import { ChannelGlyph } from "../../shared/badges";
import { SwitchButton } from "../../shared/form-controls";
import { LoadingState } from "../../shared/ui";
import { CallsRelayCard } from "./CallsRelayCard";
import { CallQueueSettingsCard, type CallQueueEntry, type CallQueueGroup, type CallQueuePolicy } from "./CallQueueSettingsCard";
import { t } from "../../i18n";
import "./communication-matrix.css";

// «Голосовые и звонки» (Настройки): матрица точек входа × функции. Что
// разрешено клиенту и сотруднику в диалогах через каждую интеграцию —
// голосовые сообщения, аудио- и видеозвонки. Почта звонки не поддерживает.
// Ниже матрицы — relay TURN: включать звонки и чинить их прохождение через
// строгий NAT это одна задача, поэтому настройка живёт здесь же.

type EntryPoint = CallQueueEntry & {
  provider: string;
  isActive: boolean;
  agentName: string;
  supportsCalls: boolean;
  voiceMessages: boolean;
  audioCalls: boolean;
  videoCalls: boolean;
};

type Flag = "voiceMessages" | "audioCalls" | "videoCalls";
type Communication = { items: EntryPoint[]; groups: CallQueueGroup[] };
type EntryPatch = { id: number; callQueue?: CallQueuePolicy } & Partial<Record<Flag, boolean>>;

const BASE = "/api/v1/company/administration/communication/";
const COLUMNS: Array<[Flag, string]> = [["voiceMessages", t("settings.voice_messages")], ["audioCalls", t("settings.audio_calls")], ["videoCalls", t("settings.video_calls")]];

export function CommunicationSettingsCard({ canManage, relay }: {
  canManage: boolean; relay: ReturnType<typeof relayAccess>;
}) {
  const cloud = useCloud();
  const [data, setData] = useState<Communication | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    api<Communication>(BASE).then(setData).catch(() => setErrorText(t("settings.could_not_load_entry_points")));
  }, []);

  if (!data) return errorText
    ? <div className="settings-section-error" role="alert">{errorText}</div>
    : <LoadingState />;

  const { items, groups } = data;

  async function patch(entry: EntryPatch) {
    setBusyId(entry.id);
    try {
      setData(await api<Communication>(BASE, { method: "PATCH", body: JSON.stringify({ items: [entry] }) }));
    } finally {
      setBusyId(null);
    }
  }

  async function toggle(item: EntryPoint, flag: Flag) {
    if (!canManage || busyId != null) return;
    setErrorText("");
    try {
      await patch({ id: item.id, [flag]: !item[flag] });
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t("common.could_not_save"));
    }
  }

  return (
    <>
      {items.length === 0 && <p className="settings-section-note">{t(cloud ? "settings.cloud_calls_empty" : "settings.there_no_entry_points_yet")}</p>}
      {items.length > 0 && (
        <div className="table-card communication-matrix">
          <div className="communication-row is-head">
            <span>{t(cloud ? "servers.connection" : "settings.entry_point")}</span>
            {COLUMNS.map(([flag, label]) => <span key={flag}>{label}</span>)}
          </div>
          {items.map((item) => (
            <div className={`communication-row${item.isActive ? "" : " is-inactive"}`} key={item.id}>
              <span className="communication-entry">
                <ChannelGlyph provider={item.provider} size={16} />
                <strong>{item.name}</strong>
                <small>{item.agentName || t("settings.no_agent")}{item.isActive ? "" : t("settings.entry_point_off")}</small>
              </span>
              {COLUMNS.map(([flag, label]) => (
                <span key={flag}>
                  {flag === "voiceMessages" || item.supportsCalls
                    ? <SwitchButton checked={item[flag]} className="ui-switch is-compact" label={`${label}: ${item.name}`} disabled={!canManage || busyId != null} onClick={() => void toggle(item, flag)} />
                    : <small className="communication-na">{t("settings.unavailable")}</small>}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      {errorText && <div className="settings-section-error">{errorText}</div>}
      {items.length > 0 && (
        <p className="settings-section-note">{t(cloud ? "settings.cloud_calls_hint" : "settings.voice_messages_sent_by_customer")}</p>
      )}
      <CallQueueSettingsCard entries={items} groups={groups} canManage={canManage} busy={busyId != null}
        save={(id, callQueue) => patch({ id, callQueue })} />
      {relay !== "hidden" && <CallsRelayCard canManage={relay === "manage"} />}
    </>
  );
}
