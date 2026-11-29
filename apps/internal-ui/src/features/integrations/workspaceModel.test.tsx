import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it, vi } from "vitest";
import { fmt, t } from "../../i18n";
import { ConnectionsTable } from "./ConnectionsTable";
import { integrationProviderOptions } from "./integrationFormModel";
import { IntegrationWorkspacePage } from "./IntegrationWorkspacePage";
import { PROVIDERS, type Integration, type IntegrationProvider } from "./model";
import { ProvidersTable } from "./ProvidersTable";
import { ProviderCards } from "./provider-cards/ProviderCards";
import { ProviderConnectionHeader } from "./provider-cards/ProviderConnectionHeader";
import { StatusCell } from "./rows";
import { WebIntegrationHeader } from "./WebIntegrationHeader";
import { WORKSPACE_PROVIDERS, workspaceItems, type IntegrationWorkspaceMode } from "./workspaceModel";
import type { SessionUser } from "../../types";

vi.hoisted(() => {
  vi.stubGlobal("window", { location: { origin: "https://example.test" } });
});
afterAll(() => vi.unstubAllGlobals());

function integration(provider: IntegrationProvider, overrides: Partial<Integration> = {}): Integration {
  return {
    id: Object.keys(PROVIDERS).indexOf(provider) + 1, provider, kind: PROVIDERS[provider].kind, name: `Name ${provider}`,
    hasSecret: false, secretMasked: "", isActive: true, config: {} as Integration["config"],
    channel: null, status: "UNCHECKED", lastCheckedAt: null, lastError: "", createdAt: "", updatedAt: "",
    ...overrides,
  };
}
const rows = (Object.keys(PROVIDERS) as IntegrationProvider[]).map(provider => integration(provider));
const noop = () => undefined;
const handlers = { testingId: null, onTest: noop, onEdit: noop, onToggleActive: noop, onDelete: noop };

describe("independent connection workspaces", () => {
  it.each<[IntegrationWorkspaceMode, IntegrationProvider[]]>([
    ["providers", ["CHATROUTER", "OPENROUTER", "OPENAI", "ANTHROPIC", "GEMINI", "GROQ", "YANDEX_SPEECHKIT", "CUSTOM", "DEMO"]],
    ["widgets", ["WEB"]],
    ["messengers", ["TELEGRAM", "MAX", "VK"]],
    ["mail", ["EMAIL"]],
    ["servers", ["MCP", "HTTP"]],
  ])("keeps %s limited to its intended connection types", (mode, expected) => {
    expect(workspaceItems(rows, mode).map(item => item.provider).sort()).toEqual([...expected].sort());
    const kind = mode === "providers" ? "LLM_PROVIDER" : mode === "servers" ? "EXTERNAL_SERVER" : "MESSENGER";
    expect(integrationProviderOptions(kind, WORKSPACE_PROVIDERS[mode]).map(([provider]) => provider).sort()).toEqual([...expected].sort());
  });

  it("keeps notification bots and disconnected channels available for management", () => {
    const notifier = integration("TELEGRAM", { isActive: false, status: "ERROR", config: { purpose: "notifications" } as Integration["config"] });
    expect(workspaceItems([notifier], "messengers")).toEqual([notifier]);
    expect(workspaceItems([notifier], "widgets")).toEqual([]);
  });

  it("filters MCP and HTTP without exposing channels or providers", () => {
    expect(workspaceItems(rows, "servers", "MCP").map(item => item.provider)).toEqual(["MCP"]);
    expect(workspaceItems(rows, "servers", "HTTP").map(item => item.provider)).toEqual(["HTTP"]);
  });

  it("does not offer unrelated providers even if the caller supplies them", () => {
    expect(integrationProviderOptions("MESSENGER", ["OPENROUTER", "MCP", "WEB"]).map(([provider]) => provider)).toEqual(["WEB"]);
    expect(integrationProviderOptions("MESSENGER", [])).toEqual([]);
  });

  it.each(["EMPLOYEE", "SUPERVISOR"] as const)("does not expose management forms to %s", role => {
    const html = renderToStaticMarkup(<IntegrationWorkspacePage mode="widgets" user={{ role } as SessionUser}
      openWebIntegration={noop} openServer={noop} createServer={noop} />);
    expect(html).toContain(t("settings.settings_available_owner_administrators"));
    expect(html).not.toContain(t("navigation.add_widget"));
  });
});

describe("contextual connection presentation", () => {
  it("uses channel routing and omits server-specific help on widget and messenger tables", () => {
    const html = renderToStaticMarkup(<ConnectionsTable items={[integration("WEB")]} context="channels" {...handlers} />);
    expect(html).toContain(t("navigation.routing"));
    expect(html).not.toContain(t("servers.agent_tools"));
    expect(html).not.toContain(t("servers.list_note"));
  });

  it("keeps server tools and their help in the tools table", () => {
    const item = integration("MCP", { externalServer: { type: "mcp", url: "https://example.test/mcp", description: "", headers: [], tools: [] } });
    const html = renderToStaticMarkup(<ConnectionsTable items={[item]} context="servers" {...handlers} />);
    expect(html).toContain(t("ai.tools"));
    expect(html).toContain(t("servers.list_note"));
  });

  it("keeps SpeechKit visible with its connection configuration", () => {
    const item = integration("YANDEX_SPEECHKIT", { config: { folderId: "folder-demo" } as Integration["config"] });
    const html = renderToStaticMarkup(<ProvidersTable items={[item]} {...handlers} />);
    expect(html).toContain("Yandex SpeechKit");
    expect(html).toContain(t("navigation.speech_folder", { folder: "folder-demo" }));
  });

  it("does not describe a disabled speech provider as a stopped messenger", () => {
    const html = renderToStaticMarkup(<StatusCell integration={integration("YANDEX_SPEECHKIT", { isActive: false })} />);
    expect(html).toContain(t("navigation.provider_disabled"));
    expect(html).not.toContain(t("settings.receiving_sending_messages_stopped"));
  });

  it("returns a widget to Widgets instead of the old Settings/Integrations hierarchy", () => {
    const html = renderToStaticMarkup(<WebIntegrationHeader integration={integration("WEB")} onBack={noop} />);
    expect(html).toContain(t("navigation.widgets"));
    expect(html).not.toContain(t("common.settings"));
    expect(html).not.toContain(t("common.integrations"));
  });
});

describe("native OpenAI preset", () => {
  it("offers OpenAI as a first-class LLM provider with Responses-ready defaults", () => {
    expect(PROVIDERS.OPENAI.label).toBe("OpenAI");
    expect(PROVIDERS.OPENAI.kind).toBe("LLM_PROVIDER");
    expect(PROVIDERS.OPENAI.defaultBaseUrl).toBe("https://api.openai.com/v1");
    expect(PROVIDERS.OPENAI.defaultModel).toBe("gpt-6.1-sol");
    expect(PROVIDERS.OPENAI.testable).toBe(true);
    expect(PROVIDERS.OPENAI.checkable).toBe(true);
    expect(integrationProviderOptions("LLM_PROVIDER", WORKSPACE_PROVIDERS.providers)).toContainEqual(["OPENAI", "OpenAI"]);
  });

  it("shows saved OpenAI integrations in the providers table", () => {
    const item = integration("OPENAI", { config: { baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-6.1-sol" } as Integration["config"] });
    expect(workspaceItems([item], "providers")).toEqual([item]);
    const html = renderToStaticMarkup(<ProvidersTable items={[item]} {...handlers} />);
    expect(html).toContain("OpenAI");
    expect(html).toContain("gpt-6.1-sol");
  });
});

it("renders ordered provider cards with proxy guidance only on the five applicable cards", () => {
  const html = renderToStaticMarkup(<ProviderCards items={[]} pending={false} onSelect={noop} />);
  const cards = [...html.matchAll(/<button[^>]+data-provider="([^"]+)"[^>]*>(.*?)<\/button>/g)];
  expect(cards.map(([, provider]) => provider)).toEqual([
    "CHATROUTER", "OPENROUTER", "OPENAI", "ANTHROPIC", "GEMINI", "GROQ", "YANDEX_SPEECHKIT", "CUSTOM", "DEMO",
  ]);
  expect(cards.filter(([, , body]) => body.includes(t("navigation.provider_proxy_required"))).map(([, provider]) => provider))
    .toEqual(["OPENROUTER", "OPENAI", "ANTHROPIC", "GEMINI", "GROQ"]);
});

it("shares the reported balance between a connected card and its table row", () => {
  const item = integration("OPENROUTER", { status: "OK", balance: { amount: "0", currency: "USD" } });
  const cards = renderToStaticMarkup(<ProviderCards items={[item]} pending={false} onSelect={noop} />);
  const table = renderToStaticMarkup(<ProvidersTable items={[item]} {...handlers} />);
  expect(cards).toContain("ai-provider-connected");
  expect(cards).toContain("$");
  expect(table).toContain(t("navigation.provider_balance"));
  expect(table).toContain("$");
});

it("places the connected status before the provider name and links to its console in a new tab", () => {
  const item = integration("CHATROUTER", { status: "OK", balance: { amount: "0", currency: "RUB" } });
  const html = renderToStaticMarkup(<ProviderConnectionHeader provider="CHATROUTER" integration={item} />);
  expect(html.indexOf("ai-provider-connected")).toBeGreaterThan(-1);
  expect(html.indexOf("ai-provider-connected")).toBeLessThan(html.indexOf("<strong>ChatRouter</strong>"));
  expect(html).toContain(t("navigation.provider_balance"));
  expect(html).toContain(fmt.number(0, { style: "currency", currency: "RUB" }));
  expect(html).toContain('href="https://chatrouter.ru/dashboard" target="_blank" rel="noopener noreferrer"');
});

it("provides no console link for demo and custom connections", () => {
  const html = renderToStaticMarkup(<><ProviderConnectionHeader provider="DEMO" /><ProviderConnectionHeader provider="CUSTOM" /></>);
  expect(html).not.toContain("target=");
});
