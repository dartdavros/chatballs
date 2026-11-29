import { fmt, t } from "../../../i18n";
import { PROVIDERS, type AiProvider, type Integration } from "../model";

export const providerConnected = (item?: Integration) => item?.isActive === true && item.status === "OK";

export function providerBalance(item?: Integration): string | undefined {
  if (!item?.balance) return undefined;
  const amount = Number(item.balance.amount);
  return Number.isFinite(amount) ? fmt.number(amount, { style: "currency", currency: item.balance.currency }) : undefined;
}

export function providerCardConnection(items: Integration[], provider: AiProvider): Integration | undefined {
  const matches = items.filter(item => item.provider === provider);
  const connected = matches.filter(providerConnected);
  return connected.find(item => providerBalance(item) !== undefined) ?? connected[0] ?? matches[0];
}

export function providerCardDetails(provider: AiProvider) {
  return {
    label: provider === "CUSTOM" ? "Custom" : provider === "DEMO" ? t("navigation.provider_demo") : PROVIDERS[provider].label,
    description: provider === "CUSTOM" ? "OpenAI-compatible" : provider === "DEMO" ? t("navigation.provider_without_key") : undefined,
    requiresProxy: provider === "OPENROUTER" || provider === "OPENAI" || provider === "ANTHROPIC" || provider === "GEMINI" || provider === "GROQ",
  };
}
