import { Icon } from "../../../shared/icons";
import type { IntegrationProvider } from "../model";
import anthropicDark from "./brands/anthropic-dark.svg";
import anthropicLight from "./brands/anthropic-light.svg";
import chatrouter from "./brands/chatrouter.svg";
import gemini from "./brands/gemini.svg";
import groq from "./brands/groq.svg";
import openaiDark from "./brands/openai-dark.svg";
import openaiLight from "./brands/openai-light.svg";
import openrouterDark from "./brands/openrouter-dark.svg";
import openrouterLight from "./brands/openrouter-light.svg";
import speechKit from "./brands/yandex-speechkit.svg";
import "./provider-cards.css";

const logos: Partial<Record<IntegrationProvider, { light: string; dark?: string }>> = {
  CHATROUTER: { light: chatrouter },
  OPENROUTER: { light: openrouterLight, dark: openrouterDark },
  OPENAI: { light: openaiLight, dark: openaiDark },
  ANTHROPIC: { light: anthropicLight, dark: anthropicDark },
  GEMINI: { light: gemini },
  GROQ: { light: groq },
  YANDEX_SPEECHKIT: { light: speechKit },
};

export function ProviderLogo({ provider }: { provider: IntegrationProvider }) {
  const logo = logos[provider];
  return <span className="ai-provider-logo" data-provider={provider} aria-hidden="true">
    {logo ? <>
      <img src={logo.light} alt="" className={logo.dark ? "is-light" : undefined} />
      {logo.dark && <img src={logo.dark} alt="" className="is-dark" />}
    </> : <Icon name="sparkles" size={32} strokeWidth={1.65} />}
  </span>;
}
