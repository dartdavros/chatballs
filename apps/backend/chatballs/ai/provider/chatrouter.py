from chatballs.ai.provider.openrouter import OpenRouterProvider


class ChatRouterProvider(OpenRouterProvider):
    name = "chatrouter"
    # A timed-out POST can already have been metered by ChatRouter.
    retry_requests = False
