import { t } from "../../i18n";
import { LogoSpinner } from "../../shared/icons";

export function QuotePending({ failed, forSeats }: {failed: boolean; forSeats?: boolean}) {
  return <section className={forSeats ? "seats-quote" : "plan-change-summary"} aria-live="polite"
    aria-busy={!failed} style={{minHeight: forSeats ? "11rem" : "16rem", display: "grid", placeItems: "center"}}>
    {failed ? <p className="order-error" role="alert">{t("subscription.manage_failed")}</p> : <LogoSpinner />}
  </section>;
}
