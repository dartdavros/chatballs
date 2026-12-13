import { useCloud, useProductFeature } from "../../auth/productFeatures";
import { useState } from "react";

import { t } from "../../i18n";
import { SelectField } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import "./call-queue-settings.css";

export type CallQueuePolicy = { groupIds: number[]; ringSeconds: number; waitSeconds: number };
export type CallQueueEntry = { id: number; name: string; queueGroupIds: number[]; callQueue: CallQueuePolicy | null };
export type CallQueueGroup = { id: number; name: string };

type Props = {
  entries: CallQueueEntry[];
  groups: CallQueueGroup[];
  canManage: boolean;
  busy: boolean;
  save: (id: number, queue: CallQueuePolicy) => Promise<void>;
};

export function CallQueueSettingsCard({ entries, groups, canManage, busy, save }: Props) {
  const cloud = useCloud();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const eligible = entries.filter((entry) => entry.callQueue);
  const selected = eligible.find((entry) => entry.id === selectedId) ?? eligible[0];
  if (!selected?.callQueue) return null;

  return <section className="queue-policy-card call-queue-settings" aria-label={t("settings.call_queue")}>
    <div className="queue-policy-row call-queue-select-row">
      <div>
        <strong>{t("settings.call_queue")}</strong>
        <small>{t("settings.call_queue_help")}</small>
      </div>
      <SelectField label={t(cloud ? "servers.connection" : "settings.entry_point")} value={String(selected.id)} disabled={busy}
        options={eligible.map((entry) => [String(entry.id), entry.name])}
        onChange={(value) => setSelectedId(Number(value))} />
    </div>
    <QueueEditor key={selected.id} policy={selected.callQueue} groups={groups} eligibleGroupIds={selected.queueGroupIds}
      disabled={!canManage || busy} canManage={canManage} save={(queue) => save(selected.id, queue)} />
  </section>;
}

type Draft = { groupIds: number[]; ringSeconds: string; waitSeconds: string };

function QueueEditor({ policy, groups, eligibleGroupIds, disabled, canManage, save }: {
  policy: CallQueuePolicy;
  eligibleGroupIds: number[];
  groups: CallQueueGroup[];
  disabled: boolean;
  canManage: boolean;
  save: (queue: CallQueuePolicy) => Promise<void>;
}) {
  const groupQueues = useProductFeature("group_queues");
  const [edited, setEdited] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const saved: Draft = {
    groupIds: policy.groupIds,
    ringSeconds: String(policy.ringSeconds),
    waitSeconds: String(policy.waitSeconds),
  };
  const draft = edited ?? saved;
  const groupIds = groupQueues ? draft.groupIds.filter((id) => groups.some((group) => group.id === id)) : [];
  const remaining = groups.filter((group) => eligibleGroupIds.includes(group.id) && !groupIds.includes(group.id));
  const changed = groupIds.join(",") !== saved.groupIds.join(",")
    || draft.ringSeconds !== saved.ringSeconds || draft.waitSeconds !== saved.waitSeconds;
  const ring = Number(draft.ringSeconds);
  const wait = Number(draft.waitSeconds);
  const valid = Number.isInteger(ring) && Number.isInteger(wait) && ring >= 1 && ring <= 300 && wait >= ring && wait <= 1800;

  function reorder(index: number, offset: -1 | 1) {
    const next = [...groupIds];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setEdited({ ...draft, groupIds: next });
  }

  async function submit() {
    setError("");
    try {
      await save({ groupIds, ringSeconds: ring, waitSeconds: wait });
      setEdited(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : t("common.could_not_save"));
    }
  }

  return <>
    {groupQueues && <div className="queue-policy-row call-queue-select-row">
      <div><strong>{t("settings.call_queue_group_order")}</strong><small>{t("settings.call_queue_group_help")}</small></div>
      {canManage && remaining.length > 0 && <SelectField label={t("settings.call_queue_add_group")} value="" disabled={disabled}
        options={[["", t("settings.call_queue_choose_group")], ...remaining.map((group): [string, string] => [String(group.id), group.name])]}
        onChange={(value) => { if (value) setEdited({ ...draft, groupIds: [...groupIds, Number(value)] }); }} />}
    </div>}
    {groupIds.map((id, index) => {
      const name = groups.find((group) => group.id === id)?.name ?? "";
      return <div className="queue-policy-row call-queue-group" key={id}>
        <strong>{index + 1}. {name}</strong>
        {canManage && <div className="queue-policy-actions">
          <Button variant="secondary" disabled={disabled || index === 0} aria-label={t("settings.call_queue_move_up_named", { name })}
            onClick={() => reorder(index, -1)}>{t("settings.call_queue_move_up")}</Button>
          <Button variant="secondary" disabled={disabled || index === groupIds.length - 1} aria-label={t("settings.call_queue_move_down_named", { name })}
            onClick={() => reorder(index, 1)}>{t("settings.call_queue_move_down")}</Button>
          <Button variant="secondary" disabled={disabled} aria-label={t("settings.call_queue_remove_named", { name })}
            onClick={() => setEdited({ ...draft, groupIds: groupIds.filter((groupId) => groupId !== id) })}>{t("common.remove")}</Button>
        </div>}
      </div>;
    })}
    {([
      ["ringSeconds", "settings.call_queue_ring_seconds", 300],
      ["waitSeconds", "settings.call_queue_wait_seconds", 1800],
    ] as const).map(([field, label, maximum]) => <div className="queue-policy-row" key={field}>
      <strong>{t(label)}</strong>
      <label className="queue-policy-value">
        <input type="number" min={1} max={maximum} value={draft[field]} disabled={disabled}
          aria-label={t(label)} onChange={(event) => setEdited({ ...draft, [field]: event.target.value })} />
        <span>{t("settings.call_queue_seconds")}</span>
      </label>
    </div>)}
    <div className="queue-policy-footer">
      <small role={error ? "alert" : undefined}>{error || (!valid && t("settings.call_queue_time_hint"))}</small>
      {canManage && <Button variant="primary" disabled={disabled || !changed || !valid} onClick={() => void submit()}>
        {t("common.save")}
      </Button>}
    </div>
  </>;
}
