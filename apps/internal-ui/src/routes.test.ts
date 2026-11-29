import { setCurrentLanguage } from "@chatballs/shared";
import { afterEach, describe, expect, it } from "vitest";

import { t } from "./i18n";
import { routeFromPath } from "./router";
import { routeTitle, routes } from "./routes";
import { documentTitle } from "./shared/useDocumentTitle";

afterEach(() => { setCurrentLanguage("ru"); });

describe("workspace document titles", () => {
  it("names the chats tab separately from the unchanged sidebar label", () => {
    setCurrentLanguage("ru");
    expect(documentTitle(routeTitle("chat"), "Северный ветер")).toBe("Чаты · Северный ветер");
    expect(t("common.chat")).toBe("Чат");
    setCurrentLanguage("en");
    expect(documentTitle(routeTitle("chat"), "North Wind")).toBe("Chats · North Wind");
    expect(t("common.chat")).toBe("Chat");
  });

  it("resolves names at render time for every route on both languages", () => {
    for (const language of ["ru", "en"]) {
      setCurrentLanguage(language);
      for (const route of Object.keys(routes) as Array<keyof typeof routes>) {
        expect(routeTitle(route)).not.toMatch(/^(navigation|common|page_titles|shared|scenarios)\./);
        expect(routeTitle(route).length).toBeGreaterThan(0);
        expect(documentTitle(routeTitle(route), "North Wind")).toMatch(/ · North Wind$/);
      }
    }
  });

  it("uses the same route title for a direct URL and restored history entries", () => {
    setCurrentLanguage("ru");
    const titles = ["/chat", "/scenarios?scenario=demo", "/widgets", "/chat"].map(path => {
      const url = new URL(path, "https://example.test");
      return documentTitle(routeTitle(routeFromPath(url.pathname, url.search).route), "Северный ветер");
    });
    expect(titles).toEqual(["Чаты · Северный ветер", "Сценарии · Северный ветер", "Виджеты · Северный ветер", "Чаты · Северный ветер"]);
  });

  it("falls back to the product title when there is no organization name", () => {
    expect(documentTitle("")).toBe("Chatballs");
    expect(documentTitle("Chats", " ")).toBe("Chats · Chatballs");
    expect(documentTitle("", "North Wind")).toBe("North Wind");
  });
});
