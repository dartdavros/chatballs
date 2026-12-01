import { t, tn } from "../i18n";
import { formatBytes } from "../chatFormat";
import { SpeechIcon } from "./SpeechIcon";
import type { useDictation } from "./useDictation";

export type ComposerDictation = ReturnType<typeof useDictation>;

export function DictationStatus({ dictation, tooLong }: { dictation: ComposerDictation; tooLong: boolean }) {
  if (!dictation.notice) return null;
  const notice = tooLong && !dictation.busy ? "tooLong" : dictation.notice;
  const error = ["tooLong", "emptySpeech", "unsupported", "denied", "limitError", "formatError", "networkError", "providerError", "timeoutError"].includes(notice);
  if (!error && !(notice === "recognizing" && dictation.limit)) return null;
  const label = notice === "recognizing" && dictation.limit
    ? dictation.limit === "duration"
      ? tn("speech.durationLimit", dictation.maxSeconds)
      : t("speech.sizeLimit", { size: formatBytes(dictation.maxBytes) })
    : t(`speech.${notice}`);
  return <div className={`wc-dictation-status ${error ? "is-error" : ""}`} role="status" aria-live="polite">
    <div className="wc-dictation-copy"><div className="wc-dictation-heading">
      <span>{label}</span>
    </div></div>
    <div className="wc-dictation-actions">
      {dictation.retryable && <button className="wc-icon-button cb-composer-button" onClick={dictation.retry} aria-label={t("speech.retry")}><SpeechIcon name="refresh" /></button>}
      {error && !dictation.retryable && <button className="wc-icon-button cb-composer-button" onClick={dictation.start} aria-label={t("speech.recordAgain")}><SpeechIcon name="mic" /></button>}
      <button className="wc-icon-button cb-composer-button" onClick={dictation.cancel} aria-label={t("speech.cancel")}><SpeechIcon name="close" /></button>
    </div>
  </div>;
}
