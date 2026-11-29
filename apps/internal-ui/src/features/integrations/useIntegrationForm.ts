import { useState } from "react";
import { api } from "../../api/client";
import { t } from "../../i18n";
import { EMAIL_CONFIG_DEFAULTS, emailConfigFromIntegration, emailConfigPayload } from "./EmailFields";
import { connectionGroupSettings, formatAllowedOrigins, invalidAllowedOrigin, parseAllowedOrigins, PROVIDERS, webWidgetSnippet,
  type Integration, type IntegrationKind, type IntegrationProvider } from "./model";
import { integrationProviderOptions } from "./integrationFormModel";

export function useIntegrationForm({ initial, kind, allowedProviders, selectedProvider, onSaved }: {
  initial: Integration | null; kind: IntegrationKind; allowedProviders?: readonly IntegrationProvider[];
  selectedProvider?: IntegrationProvider; onSaved: () => void;
}) {
  const isEdit = initial !== null;
  const options = integrationProviderOptions(kind, allowedProviders);
  const initialProvider = initial?.provider ?? selectedProvider ?? (options[0]?.[0] as IntegrationProvider | undefined) ?? "CHATROUTER";
  const [provider, updateProvider] = useState<IntegrationProvider>(initialProvider);
  const [name, setName] = useState(initial?.name ?? "");
  const [secret, setSecret] = useState("");
  const [baseUrl, setBaseUrl] = useState(initial?.config.baseUrl ??
    (initialProvider === "OPENAI" || (selectedProvider && selectedProvider !== "OPENROUTER") ? PROVIDERS[initialProvider].defaultBaseUrl : ""));
  const [defaultModel, setDefaultModel] = useState(initial?.config.defaultModel ?? PROVIDERS[initialProvider].defaultModel ?? "");
  const [proxyUrl, setProxyUrl] = useState(initial?.config.proxyUrl ?? "");
  const [allowedOrigins, setAllowedOrigins] = useState(formatAllowedOrigins(initial?.config.allowedOrigins ?? []));
  const [emailConfig, setEmailConfig] = useState(initial ? emailConfigFromIntegration(initial.config) : EMAIL_CONFIG_DEFAULTS);
  const [channelId, setChannelId] = useState(initial?.channel ? String(initial.channel.id) : "");
  const [isNotifier, setIsNotifier] = useState(initial?.config.purpose === "notifications");
  const [groupId, setGroupId] = useState(initial?.channel?.groupId ? String(initial.channel.groupId) : "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const meta = PROVIDERS[provider];
  const isMessenger = meta.kind === "MESSENGER";
  const isWeb = provider === "WEB";
  const isEmail = provider === "EMAIL";
  const isDemo = provider === "DEMO";
  const widgetSnippet = isWeb && initial?.webChatWidget
    ? webWidgetSnippet(initial.webChatWidget.publicKey)
    : "";

  function setProvider(next: IntegrationProvider) {
    // Do not submit one provider's endpoint/model (or API key) to another.
    if (isEdit || next === provider) return;
    updateProvider(next);
    setSecret("");
    setBaseUrl(next === "OPENAI" ? PROVIDERS.OPENAI.defaultBaseUrl : "");
    setDefaultModel(PROVIDERS[next].defaultModel ?? "");
    setError(null);
  }

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(widgetSnippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const modelRequired = meta.hasModel && provider !== "OPENAI" && provider !== "OPENROUTER";
  const modelReady = (!modelRequired || Boolean(defaultModel.trim())) && (provider !== "CUSTOM" || Boolean(baseUrl.trim()));
  const emailReady = !isEmail || Boolean(emailConfig.email.trim() && emailConfig.imapHost.trim() && emailConfig.smtpHost.trim());
  // Без доменов виджет сохранится, но на сайте покажет «Чат временно недоступен»:
  // origin_allowed на пустом списке запрещает всё. Поэтому поле обязательное.
  const originList = parseAllowedOrigins(allowedOrigins);
  const badOrigin = isWeb ? invalidAllowedOrigin(originList) : undefined;
  const webReady = !isWeb || (originList.length > 0 && !badOrigin);
  const ready = options.some(([option]) => option === provider) && name.trim().length > 0
    && modelReady && emailReady && webReady && (isEdit || !meta.testable || secret.trim().length > 0);

  async function submit() {
    if (!ready) return;
    setSubmitting(true);
    setError(null);
    const config = isEmail
      ? emailConfigPayload(emailConfig)
      : isWeb
        ? {
            allowedOrigins: originList,
            title: initial?.config.title ?? "",
            accent: initial?.config.accent ?? "",
            greeting: initial?.config.greeting ?? "",
            quickReplies: initial?.config.quickReplies ?? [],
            consentText: initial?.config.consentText ?? "",
            consentVersion: initial?.config.consentVersion ?? "",
          }
        : { baseUrl: baseUrl.trim(), defaultModel: defaultModel.trim(), proxyUrl: proxyUrl.trim(), purpose: isNotifier ? "notifications" : "" };
    // Сервисный бот уведомлений не привязывается к каналу продаж.
    const channel = isMessenger ? { channelId: channelId && !isNotifier ? Number(channelId) : null, ...(!isNotifier ? connectionGroupSettings(initial, channelId, groupId) : {}) } : {};
    try {
      if (isEdit) {
        await api(`/api/v1/integrations/${initial.id}/`, {
          method: "PATCH",
          body: JSON.stringify({ name, config, ...channel, ...(secret.trim() ? { secret } : {}) }),
        });
      } else {
        await api("/api/v1/integrations/", {
          method: "POST",
          body: JSON.stringify({ provider, name, secret, config, ...channel }),
        });
      }
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("common.could_not_save"));
    } finally {
      setSubmitting(false);
    }
  }

  return { isEdit, options, provider, setProvider, name, setName, secret, setSecret, baseUrl, setBaseUrl, defaultModel, setDefaultModel, proxyUrl, setProxyUrl, allowedOrigins, setAllowedOrigins, emailConfig, setEmailConfig, channelId, setChannelId, groupId, setGroupId, isNotifier, setIsNotifier, submitting, error, copied, meta, isMessenger, isWeb, isEmail, isDemo, widgetSnippet, copySnippet, badOrigin, ready, submit };
}
