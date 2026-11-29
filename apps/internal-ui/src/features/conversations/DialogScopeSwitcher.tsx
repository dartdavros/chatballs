import { Dropdown } from "antd";
import type { ReactNode } from "react";
import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import { agentColorOf, groupColorOf, type ConversationCounters } from "./model";
import { scopeLabel, type DialogScope } from "./workspaceScope";

// Переключатель охвата (дизайн-базлайн v2 A1): Все диалоги · Группы · Агенты ·
// Ответственный. Дерево фильтров живёт в заголовке списка, сайдбар остаётся плоским.
export function DialogScopeSwitcher({ scope, counters, setScope, fallbackTitle, total, viewerId }: { scope: DialogScope; counters: ConversationCounters | null; setScope: (scope: DialogScope) => void; fallbackTitle: string; total: number; viewerId: number | null }) {
  const heading = scope.kind === "all" ? (counters ? t("profile.all_conversations") : fallbackTitle) : scopeLabel(scope);
  if (!counters || (counters.groups.length === 0 && counters.agents.length <= 1 && counters.assignees.length === 0)) {
    return <h2 className="sales-dialog-list-title">{heading}<small>{total}</small></h2>;
  }
  const checked = (candidate: DialogScope) =>
    scope.kind === candidate.kind && ("id" in scope && "id" in candidate ? scope.id === candidate.id : true) ? "is-checked" : "";
  const item = (key: string, target: DialogScope, icon: ReactNode, label: string, count: number) => ({
    key,
    label: <button type="button" className={checked(target)} onClick={() => setScope(target)}>{icon}<span>{label}</span><small>{count}</small></button>,
  });
  const head = (key: string, label: string) => ({ key, type: "group" as const, label });
  const items = [
    item("all", { kind: "all" }, <Icon name="inbox" size={15} />, t("profile.all_conversations"), counters.all),
    ...(counters.groups.length > 0
      ? [
          head("groups-head", t("common.groups")),
          ...counters.groups.map((group) => item(`group-${group.id}`, { kind: "group", id: group.id, label: group.name }, <i className="scope-dot" style={{ background: groupColorOf(group.id, group.color) }} />, group.name, group.count)),
          item("ungrouped", { kind: "ungrouped" }, <i className="scope-dot is-muted" />, t("common.no_group"), counters.ungrouped),
        ]
      : []),
    ...(counters.agents.length > 0
      ? [
          head("agents-head", t("common.agents")),
          ...counters.agents.map((agent) => {
            const color = agentColorOf(agent.id);
            return item(`agent-${agent.id}`, { kind: "agent", id: agent.id, label: agent.name }, <span className="scope-agent" style={{ color, background: `color-mix(in srgb, ${color} 16%, var(--surface-card))` }}><Icon name="robot" size={11} /></span>, agent.name, agent.count);
          }),
        ]
      : []),
    ...(counters.assignees.length > 0
      ? [
          head("assignees-head", t("common.assignee")),
          ...counters.assignees.map((assignee) => item(`assignee-${assignee.id}`, { kind: "assignee", id: assignee.id, label: assignee.name }, <span className={`scope-avatar ${assignee.avatarUrl ? "has-photo" : ""}`}>{assignee.avatarUrl ? <img src={assignee.avatarUrl} alt="" /> : initialsOf(assignee.name)}</span>, assignee.id === viewerId ? `${assignee.name}${t("common.you_suffix")}` : assignee.name, assignee.count)),
        ]
      : []),
  ];
  return (
    <Dropdown menu={{ items }} trigger={["click"]} placement="bottomLeft" overlayClassName="app-dropdown scope-dropdown">
      <button className="sales-scope-switcher" type="button">
        <h2 className="sales-dialog-list-title">{heading}<small>{total}</small></h2>
        <Icon name="chevron" size={14} />
      </button>
    </Dropdown>
  );
}

function initialsOf(name: string): string {
  return name.split(/\s+/).map((part) => part[0] ?? "").join("").slice(0, 2).toUpperCase();
}
