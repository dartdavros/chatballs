import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatHeader } from "./ChatHeader";
import { t } from "./i18n";

describe("available call actions", () => {
  it.each([[false, false], [false, true], [true, false], [true, true]])(
    "only renders enabled actions (audio %s, video %s)", (audioCalls, videoCalls) => {
      const props = { accent: "#126", title: "Chat", expanded: false, canExpand: true,
        onToggleExpand() {}, onClose() {}, onCall() {}, callFeatures: { audioCalls, videoCalls, voiceMessages: true } };
      const html = renderToStaticMarkup(<ChatHeader {...props} />);
      expect(html.includes(t("call.audio_call"))).toBe(audioCalls);
      expect(html.includes(t("chat.video_call"))).toBe(videoCalls);
      const closed = renderToStaticMarkup(<ChatHeader {...props} callDisabled />);
      expect(closed).not.toContain(t("call.audio_call"));
      expect(closed).not.toContain(t("chat.video_call"));
    });
});
