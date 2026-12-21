<p align="center">
  <a href="https://chatballs.ru/"><img src=".github/assets/sunset-logo.svg" alt="Chatballs" width="90" height="48"></a>
</p>

<h1 align="center">Chatballs</h1>

<p align="center"><strong>ИИ-платформа для связи с клиентами</strong></p>

<p align="center">
  <a href="https://chatballs.ru/">Сайт</a> ·
  <a href="https://chatballs.ru/demo/">Онлайн-демо</a> ·
  <a href="https://help.chatballs.ru/">Центр помощи</a> ·
  <a href="https://t.me/chatballs_sales">Telegram</a>
</p>

В Chatballs сотрудники отвечают в одном окне на сообщения из Telegram, MAX, ВКонтакте, почты и чата на сайте. ИИ-агент берёт на себя типовые вопросы и отвечает по вашей базе знаний. Если он не уверен в ответе или клиент просит позвать человека, агент передаёт диалог сотруднику.

<p align="center">
  <a href="https://chatballs.ru/assets/video/chatballs-demo.mp4">
    <img src=".github/assets/chatballs-demo.webp" alt="Смотреть видео «Как работает Chatballs»" width="800">
  </a>
  <br>
  <a href="https://chatballs.ru/assets/video/chatballs-demo.mp4"><strong>Смотреть видео «Как работает Chatballs»</strong> (6:11)</a>
</p>

## Установка на свой сервер

Понадобятся Linux (x86_64), Docker с плагином Docker Compose и открытые порты 80 и 443. Домен можно подключить позже.

В пустом каталоге на сервере выполните обе команды.

```bash
curl -fsSL https://github.com/dartdavros/chatballs/releases/latest/download/compose.yaml -o compose.yaml
docker compose up -d --wait
```

Откройте `http://<IP-адрес сервера>/` и следуйте подсказкам мастера. Затем подключите ИИ-модель, создайте агента и выберите, где он будет отвечать клиентам.

[Первый запуск](https://help.chatballs.ru/articles/pervyj-zapusk/) · [Установка за nginx](docs/deployment-overrides.ru.md) · [Лицензия AGPL-3.0](LICENSE)
