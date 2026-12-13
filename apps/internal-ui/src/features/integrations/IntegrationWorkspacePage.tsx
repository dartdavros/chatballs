import { useState } from "react";
import { isManager } from "../../auth/access";
import { t } from "../../i18n";
import { ListEmptyState } from "../../shared/ListEmptyState";
import { EmptyState } from "../../shared/ui";
import { Button, UnderlineTabs } from "../../shared/ui-controls";
import type { SessionUser } from "../../types";
import { useIntegrations } from "../settings/useIntegrations";
import { AddIntegrationButton } from "./AddIntegrationButton";
import { IntegrationForm } from "./IntegrationForm";
import { IntegrationList } from "./IntegrationList";
import { IntegrationWorkspaceLayout } from "./IntegrationWorkspaceLayout";
import type { ServerKind } from "./external/types";
import type { AiProvider, Integration, IntegrationKind } from "./model";
import { ProviderCards } from "./provider-cards/ProviderCards";
import { providerCardConnection } from "./provider-cards/details";
import { ServerListEmptyState } from "./ServerListEmptyState";
import { SpeechSettingsContent } from "./speech/SpeechSettingsContent";
import { useChatRouterBalances } from "./useChatRouterBalances";
import { WORKSPACE_PROVIDERS, workspaceItems, workspaceLabels, type IntegrationWorkspaceMode, type ServerFilter } from "./workspaceModel";
import "./styles.css";
import "./integrations-tabs.css";

const channelIcons = { widgets: "messageCircle", messengers: "messagesSquare", mail: "mail" } as const;

type Props = {
  mode: IntegrationWorkspaceMode;
  user: SessionUser;
  openWebIntegration: (id: number) => void;
  openServer: (id: number) => void;
  createServer: (kind: ServerKind) => void;
};

export function IntegrationWorkspacePage(props: Props) {
  if (!isManager(props.user)) return <EmptyState title={t("settings.settings_available_owner_administrators")} />;
  return <WorkspaceContent key={`${props.user.organizationPublicId}:${props.mode}`} {...props} />;
}

function WorkspaceContent({ mode, openWebIntegration, openServer, createServer }: Props) {
  const integrations = useIntegrations(true);
  const liveIntegrations = useChatRouterBalances(integrations.items, mode === "providers");
  const [form, setForm] = useState<{ kind: IntegrationKind; initial: Integration | null; provider?: AiProvider } | null>(null);
  const [serverFilter, setServerFilter] = useState<ServerFilter>("all");
  const labels = workspaceLabels(mode);
  const items = workspaceItems(liveIntegrations, mode, serverFilter);
  const newForm = () => setForm({ kind: "MESSENGER", initial: null });
  const selectProvider = (provider: AiProvider) => setForm({
    kind: provider === "YANDEX_SPEECHKIT" ? "SPEECH_PROVIDER" : "LLM_PROVIDER", provider, initial: null,
  });
  const onEdit = (item: Integration) => {
    if (item.provider === "WEB") openWebIntegration(item.id);
    else if (item.kind === "EXTERNAL_SERVER") openServer(item.id);
    else setForm({ kind: item.kind, initial: item });
  };

  return <IntegrationWorkspaceLayout>
    {form?.kind === "SPEECH_PROVIDER"
      ? <SpeechSettingsContent key={form.initial?.id ?? "new"} initial={form.initial}
        onBack={() => setForm(null)} onSaved={integrations.reload} />
      : <>
        <header className="settings-head">
          <div><h2>{labels.title}</h2><p>{labels.lead}</p></div>
          {mode === "servers" && <AddIntegrationButton onServer={createServer} label={labels.add} />}
          {mode !== "servers" && mode !== "providers" &&
            <Button variant="primary" icon="plus" onClick={newForm}>{labels.add}</Button>}
        </header>
        {mode === "providers" && <ProviderCards items={items} pending={integrations.loading || integrations.failed}
          onSelect={selectProvider} />}
        {mode === "servers" && <UnderlineTabs className="integrations-tabs is-surface-wide" value={serverFilter} onChange={setServerFilter}
          items={[{ key: "all", label: t("common.all") }, { key: "MCP", label: t("navigation.mcp_servers") },
            { key: "HTTP", label: t("navigation.http_requests") }]} />}
        <IntegrationList items={items} providers={mode === "providers"} servers={mode === "servers"}
          loading={integrations.loading} failed={integrations.failed}
          empty={mode === "servers"
            ? <ServerListEmptyState filter={serverFilter} title={labels.empty} createServer={createServer} />
            : mode === "providers" ? <EmptyState title={labels.empty} />
            : <ListEmptyState icon={channelIcons[mode]} title={labels.empty} text={labels.lead}
              action={<Button variant="primary" icon="plus" onClick={newForm}>{labels.add}</Button>} />}
          reload={integrations.reload} onEdit={onEdit} />
      </>}
    {form && form.kind !== "SPEECH_PROVIDER" && <IntegrationForm key={form.initial?.id ?? form.provider ?? "new"}
      initial={form.initial} kind={form.kind} allowedProviders={WORKSPACE_PROVIDERS[mode]}
      selectedProvider={form.provider} providerInfo={form.initial
        ? items.find(item => item.id === form.initial?.id)
        : form.provider && providerCardConnection(items, form.provider)}
      title={form.initial ? labels.edit : labels.add}
      onClose={() => setForm(null)} onSaved={() => { setForm(null); integrations.reload(); }} />}
  </IntegrationWorkspaceLayout>;
}
