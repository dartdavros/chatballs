import path from "node:path";
import { expect, test } from "@playwright/test";

// Opt in with an existing local demo widget. This scenario sends a real PDF.
test("mobile reply retains the file and caption when the connection drops", async ({ page, context, baseURL }, info) => {
  const widgetKey = process.env.CHATBALLS_TEST_WIDGET_KEY;
  test.skip(info.project.name !== "web-chat-mobile" || !widgetKey, "Requires a local demo widget");
  expect(new URL(baseURL!).hostname).toBe("localhost");
  const filename = "north-wind-catalogue-ru.pdf";
  const pdf = path.resolve("apps/backend/chatballs/identity/demo_seed/data/media", filename);
  const source = "Проверка мобильного ответа";
  const caption = "Каталог с ответом на сообщение";

  await page.goto("/chat/?" + new URLSearchParams({ widgetKey: widgetKey! }));
  await page.getByRole("button", { name: "Принять и начать чат" }).tap();
  const editor = page.getByRole("textbox", { name: "Напишите сообщение…" });
  const send = page.getByRole("button", { name: "Отправить", exact: true });
  await editor.fill(source);
  await send.tap();

  const original = page.locator("[data-message-author=client]").filter({ hasText: source });
  await original.getByText(source, { exact: true }).tap();
  const reply = original.getByRole("button", { name: "Ответить" });
  await expect(reply).toHaveCSS("opacity", "1");
  await reply.tap();
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Прикрепить файл" }).tap();
  await (await picker).setFiles(pdf);
  await editor.fill(caption);

  try {
    await context.setOffline(true);
    await send.tap();
    await expect(page.getByRole("alert")).toContainText("Не удалось отправить файл");
    await expect(editor).toHaveValue(caption);
    await expect(page.getByRole("button", { name: "Убрать файл" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Отменить ответ" })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  await send.tap();
  await expect(editor).toHaveValue("");
  await page.reload();
  await expect(page.getByText(filename, { exact: true })).toHaveCount(1);
  await expect(page.locator("[data-message-author=client]").filter({ hasText: caption })).toHaveCount(1);
  await expect(page.locator("blockquote").filter({ hasText: source })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
