import { setCurrentLanguage } from "@chatballs/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OriginalPayment } from "./OriginalPayment";
import { RefundResult } from "./RefundResult";
import { selectedRequest, type PaymentRefund } from "./refund";
import { availableStep } from "./RefundDialog";
import { readSelection } from "./refundNavigation";
import type { SubscriptionPayment } from "./model";

const payment: SubscriptionPayment = {
  id: 8, order_id: "order", provider: "local_training", amount: 3980, currency: "RUB",
  recorded_at: "2026-12-10T12:00:00Z", kind: "first", plan: "team", plan_name: "Команда",
  seats: 2, period_start: null, period_end: null, confirmed_by: "", confirmed_at: null,
  refund_status: null, refund: null,
};

describe("customer refund", () => {
  it("keeps unavailable and ambiguous payment links separate from a real receipt", () => {
    expect(readSelection("?dialog=payment&payment=8")).toEqual({ step: "payment", id: 8 });
    for (const search of ["", "&payment=-8", "&payment=8&payment=9", "&payment=9007199254740993"])
      expect(readSelection("?dialog=payment" + search)?.id).toBeNull();
    expect(readSelection("?payment=8")).toBeNull();
  });
  it("restores the form or the persisted review without allowing a second submission", () => {
    expect(availableStep("refund-status", payment)).toBe("refund");
    const receipt = { id: "request", payment_id: 8, category: "early", comment: "", status: "requested" } as const;
    expect(availableStep("refund", { ...payment, refund_status: "requested", refund: receipt })).toBe("refund-status");
    const denied = { ...receipt, status: "rejected" } as const;
    expect(availableStep("refund-status", { ...payment, refund_status: "rejected", refund: denied })).toBe("refund-status");
  });
  it("renders the original amount, change and actual payment method", () => {
    setCurrentLanguage("ru");
    const first = renderToStaticMarkup(<OriginalPayment payment={payment} />);
    expect(first).toContain("Первый месяц на тарифе «Команда»");
    expect(first).not.toMatch(/СБП|Банковская карта|Счёт для юрлиц|local_training/);
    const topup = renderToStaticMarkup(<OriginalPayment payment={{ ...payment, kind: "upgrade", provider: "tochka",
      previous_terms: { plan_name: "Команда", seats: 1 } }} />);
    expect(topup).toContain("Добавление одного места");
    expect(topup).toContain("Счёт для юрлиц");
  });
  it("pins a link to its request and does not substitute another decision", () => {
    const id = "5bb4b05e-095d-4c64-8758-e75846545bad";
    const r = { id, payment_id: 8, status: "rejected", category: "early", comment: "" } as const;
    const p = { ...payment, refunds: [r, { ...r, id: "another", status: "requested" } as const] };
    expect(readSelection("?dialog=refund-status&payment=8&request=" + id)?.request).toBe(id);
    expect(readSelection("?dialog=refund-status&payment=8&request=invalid")?.id).toBeNull();
    expect(selectedRequest(p, id)).toEqual(r);
    expect(selectedRequest(p, "foreign")).toBeUndefined();
    expect(selectedRequest(p)?.status).toBe("requested");
  });
  it("separates the access deadline, refusal, and confirmed kopecks", () => {
    setCurrentLanguage("ru");
    const decision: PaymentRefund = { id: "a", payment_id: 8, status: "confirmed", category: "early", comment: "",
      amount: 9000, access_ends_at: "2026-12-20T09:00:00Z", access_applied_at: null,
      payout: { status: "partial", confirmed: "4000.50", remaining: "4999.50", executed_at: null } };
    const render = (r: PaymentRefund) => renderToStaticMarkup(<RefundResult refund={r} pilot={false}
      onClose={() => {}} onPayment={() => {}}/>).replaceAll(/\s/g," ");
    const partial = render(decision);
    for (const text of ["Частично подтверждена", "4 000,50 ₽", "4 999,50 ₽", "12:00 МСК", "9 000 ₽"])
      expect(partial).toContain(text);
    const denied = render({ ...decision, status: "rejected" });
    expect(denied).toContain("Не предусмотрена");
    expect(denied).not.toContain("12:00");
    expect(denied).not.toContain("9 000 ₽");
  });
});
