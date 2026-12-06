import type { IncomingUnavailableReason } from "./api";
import { t } from "./i18n";
import { widgetClasses } from "./widgetClasses";
import "./incoming-availability.css";

export function IncomingAvailability({ reason }: { reason: IncomingUnavailableReason | null }) {
  const reachedLimit = reason === "incoming_limit";
  return (
    <div className={widgetClasses.body}>
      {reason === null ? (
        <p className="contact-loading" role="status">{t("chat.loading")}</p>
      ) : (
        <section className="contact-unavailable" role="status" aria-labelledby="contact-title">
          <span className="contact-unavailable-symbol" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </span>
          <h2 id="contact-title">{t(reachedLimit ? "chat.incoming_limit_title" : "chat.unavailable_title")}</h2>
          <p>{t(reachedLimit ? "chat.incoming_limit_body" : "chat.unavailable_body")}</p>
        </section>
      )}
    </div>
  );
}
