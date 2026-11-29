import { PROVIDERS, type IntegrationKind, type IntegrationProvider } from "./model";

export function integrationProviderOptions(kind: IntegrationKind, allowedProviders?: readonly IntegrationProvider[]): Array<[string, string]> {
  return (allowedProviders ?? Object.keys(PROVIDERS) as IntegrationProvider[])
    .filter(provider => (PROVIDERS[provider].kind === kind
      || kind === "LLM_PROVIDER" && PROVIDERS[provider].kind === "SPEECH_PROVIDER"))
    .map(provider => [provider, PROVIDERS[provider].label]);
}
