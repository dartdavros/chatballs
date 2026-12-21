import { setCurrentLanguage } from "@chatballs/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";

import type { Subscription, SubscriptionPayment } from "./model";
import { PaymentHistory } from "./PaymentHistory";
import { SubscriptionActions } from "./SubscriptionActions";

// Архитектура облака, раздел «Подписка»: история хранит сведения о том, кто и
// когда подтвердил изменение. Автор показывается аватаром и временем (кадр 20).
function subscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    organization_id: "0f1c2b3a-0000-0000-0000-000000000000",
    plan: "team",
    plan_name: "Команда",
    seats: 5,
    monthly_price: 9950,
    pending_plan: null,
    pending_plan_name: null,
    pending_seats: null,
    pending_memberships: null,
    pending_price: null,
    cancel_scheduled: false,
    changed_by: "",
    changed_at: null,
    period_start: "2026-12-03T12:00:00Z",
    period_end: "2027-01-03T12:00:00Z",
    terms_applied: true,
    grace_until: null,
    order_id: null,
    payments: [],
    invoices: [],
    ...overrides,
  };
}

function payment(overrides: Partial<SubscriptionPayment> = {}): SubscriptionPayment {
  return {
    id: 1,
    order_id: "0f1c2b3a-1111-2222-3333-444455556666",
    provider: "yookassa",
    amount: 9950,
    currency: "RUB",
    recorded_at: "2026-12-03T12:00:00Z",
    kind: "first",
    plan: "team",
    plan_name: "Команда",
    seats: 5,
    refund_status: null,
    refund: null,
    period_start: null,
    period_end: null,
    confirmed_by: "",
    confirmed_at: null,
    ...overrides,
  };
}

const noop = () => {};

describe("автор изменения в истории платежей", () => {
  beforeEach(() => setCurrentLanguage("ru"));

  it("сохраняет наименование плательщика из проекции счёта в истории", () => {
    const markup = renderToStaticMarkup(<PaymentHistory subscription={subscription({
      invoices: [{ id: "1", order_id: payment().order_id, number: "1", payer_display_name: "ООО «А»",
        amount: 9950, paid_at: null, created_at: "2026-12-03T12:00:00Z", price_revision: "", is_current: true }],
    })} onRefund={noop} />);
    expect(markup).toContain("1 · ООО «А»");
  });

  it("показывает, кто и когда подтвердил оплату", () => {
    const markup = renderToStaticMarkup(<PaymentHistory subscription={subscription({
      payments: [payment({ confirmed_by: "Иван Петров", confirmed_at: "2026-12-03T12:05:00Z" })],
    })} onRefund={noop} />);
    expect(markup).toContain("Подтвердил");
    expect(markup).toContain("Иван Петров");
    expect(markup).toContain("2026");
  });

  it("не показывает строку автора, пока подтверждения нет", () => {
    const markup = renderToStaticMarkup(<PaymentHistory subscription={subscription({
      payments: [payment()],
    })} onRefund={noop} />);
    expect(markup).not.toContain("Подтвердил");
  });
});

describe("автор запланированного изменения", () => {
  beforeEach(() => setCurrentLanguage("ru"));

  it("показывает, кто запланировал изменение условий", () => {
    const markup = renderToStaticMarkup(<SubscriptionActions subscription={subscription({
      pending_plan: "base", pending_plan_name: "База", pending_seats: 3, pending_price: 2970,
      changed_by: "Ольга Титова", changed_at: "2026-12-04T09:30:00Z",
    })} onChanged={noop} onUpgrade={noop} />);
    expect(markup).toContain("Запланировал");
    expect(markup).toContain("Ольга Титова");
  });

  it("показывает, кто отменил подписку", () => {
    const markup = renderToStaticMarkup(<SubscriptionActions subscription={subscription({
      cancel_scheduled: true, changed_by: "Сергей Крылов", changed_at: "2026-12-05T10:00:00Z",
    })} onChanged={noop} onUpgrade={noop} />);
    expect(markup).toContain("Отменил");
    expect(markup).toContain("Сергей Крылов");
  });
});
