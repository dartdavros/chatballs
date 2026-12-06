import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { applyWidgetLanguage } from "./i18n";
import { IncomingAvailability } from "./IncomingAvailability";

describe("the widget's new-conversation availability", () => {
  it("uses the approved quota message only for a reached limit", () => {
    applyWidgetLanguage("ru");
    const limited = renderToStaticMarkup(<IncomingAvailability reason="incoming_limit" />);
    const pending = renderToStaticMarkup(<IncomingAvailability reason="terms_pending" />);

    expect(limited).toContain("Новый диалог временно недоступен");
    expect(limited).toContain("Достигнут лимит новых обращений. Попробуйте позже.");
    expect(limited).not.toContain("<textarea");
    expect(pending).toContain("Чат временно недоступен");
    expect(pending).not.toContain("Достигнут лимит новых обращений");
  });
});
