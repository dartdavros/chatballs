from chatballs.integrations.models import IntegrationProvider

COMPATIBLE_PRESETS = {
    IntegrationProvider.CHATROUTER: "https://chatrouter.ru/v1",
    IntegrationProvider.ANTHROPIC: "https://api.anthropic.com/v1",
    IntegrationProvider.GEMINI: "https://generativelanguage.googleapis.com/v1beta/openai",
    IntegrationProvider.GROQ: "https://api.groq.com/openai/v1",
}
