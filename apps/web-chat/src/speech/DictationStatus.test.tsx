import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { t } from "../i18n";
import { ChatComposer } from "../ChatComposer";
import { DictationStatus, type ComposerDictation } from "./DictationStatus";

function dictation(notice: ComposerDictation["notice"]): ComposerDictation {
  return {
    notice, recording: notice === "recording", busy: ["permission", "recording", "recognizing"].includes(notice ?? ""),
    seconds: 2, limit: null, retryable: false, available: true, maxSeconds: 60, maxBytes: 10485760,
    start: vi.fn(), stop: vi.fn(), cancel: vi.fn(), retry: vi.fn(),
  };
}

describe("dictation panel visibility", () => {
  it("keeps a closed panel hidden even when the retained draft exceeds the send limit", () => {
    for (const tooLong of [false, true]) {
      expect(renderToStaticMarkup(<DictationStatus dictation={dictation(null)} tooLong={tooLong} />)).toBe("");
    }
  });

  it.each(["permission", "recording", "recognizing", "result", "cancelled"] as const)(
    "keeps the old panel hidden in the %s state", (notice) => {
      expect(renderToStaticMarkup(<DictationStatus dictation={dictation(notice)} tooLong={false} />)).toBe("");
    },
  );

  it.each(["denied", "networkError"] as const)(
    "offers close in the %s state", (notice) => {
      const html = renderToStaticMarkup(<DictationStatus dictation={dictation(notice)} tooLong={false} />);
      expect(html).toContain('role="status"');
      expect(html).toContain(`aria-label="${t("speech.cancel")}"`);
      expect(html).not.toContain("wc-dictation-stop");
    },
  );

  it("allows sending a typed draft while microphone permission is pending", () => {
    const html = renderToStaticMarkup(<ChatComposer accent="#1677ff" input="Draft" onInput={() => {}} onSend={() => {}}
      dictation={dictation("permission")} />);
    const action = html.match(/<button[^>]*data-primary-action[^>]*>/)?.[0];
    expect(action).toContain(`aria-label="${t("chat.send")}"`);
    expect(action).not.toContain("disabled");
  });

  it.each([["recording", "speech.stop"], ["recognizing", "speech.recognizing"]] as const)(
    "keeps one primary action during %s", (notice, label) => {
      const html = renderToStaticMarkup(<ChatComposer accent="#1677ff" input="" onInput={() => {}} onSend={() => {}}
        dictation={dictation(notice)} />);
      expect(html.match(/data-primary-action/g)).toHaveLength(1);
      expect(html).toContain(`aria-label="${t(label)}"`);
      expect(html).not.toContain("wc-dictation-status");
    },
  );
});
