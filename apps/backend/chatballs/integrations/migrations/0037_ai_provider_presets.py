from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("integrations", "0036_web_schema_generation")]

    operations = [
        migrations.AlterField(
            model_name="integration",
            name="provider",
            field=models.CharField(
                max_length=16,
                choices=[
                    ("YANDEX_SPEECHKIT", "Yandex SpeechKit"),
                    ("CHATROUTER", "ChatRouter"),
                    ("OPENAI", "OpenAI"),
                    ("OPENROUTER", "OpenRouter"),
                    ("ANTHROPIC", "Anthropic"),
                    ("GEMINI", "Gemini"),
                    ("GROQ", "Groq"),
                    ("CUSTOM", "Custom (OpenAI-compatible)"),
                    ("DEMO", "Демо-провайдер (без ключа)"),
                    ("MAX", "MAX"),
                    ("TELEGRAM", "Telegram"),
                    ("VK", "ВКонтакте"),
                    ("WEB", "Web-виджет"),
                    ("EMAIL", "Email (IMAP/SMTP)"),
                    ("MCP", "MCP-сервер"),
                    ("HTTP", "HTTP-запрос"),
                    ("ADAPTER", "Адаптер сервиса"),
                ],
            ),
        ),
        migrations.AddField(
            model_name="integration",
            name="provider_balance",
            field=models.JSONField(blank=True, editable=False, null=True),
        ),
    ]
