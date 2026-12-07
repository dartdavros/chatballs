import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { setPreLoginLanguage } from "../../../i18n";
import { ServerHeaders } from "./ServerHeaders";
import type { ServerHeader } from "./types";

describe("telegram sender header hint", () => {
  beforeEach(() => setPreLoginLanguage("ru"));
  const render = (headers: ServerHeader[], mcp: boolean) =>
    renderToStaticMarkup(<ServerHeaders headers={headers} onChange={() => undefined} disabled={false} mcp={mcp} />);
  const sender: ServerHeader = { name: "X-Chatballs-Telegram-Sender", value: "{telegram_sender_id}", secret: false };

  it("explains the sender header on an HTTP tool", () => {
    expect(render([sender], false)).toContain("идентификатор клиента из личного чата Telegram");
  });

  it("keeps the explanation off ordinary headers and MCP connections", () => {
    const authorization: ServerHeader = { name: "Authorization", value: "Bearer token", secret: true };
    expect(render([authorization], false)).not.toContain("личного чата Telegram");
    expect(render([sender], true)).not.toContain("личного чата Telegram");
  });
});
