import { expect, it } from "vitest";
import { setCurrentLanguage } from "@chatballs/shared";
import { summarizeVisitor } from "./visitorState";
import { visitorDuration } from "./visitorDuration";
import type { VisitorObservation, VisitorState } from "./emailTypes";
const tab = (values: Partial<VisitorObservation>) => ({ widget: "closed", page: "visible", connection: "connected", ...values }) as VisitorObservation;
const state = (...tabs: VisitorObservation[]) => ({ sessions: [{ tabs }] }) as VisitorState;

it("uses actual visible tabs without allowing old lost documents to hide an open widget", () => {
  expect(summarizeVisitor(state(tab({ connection: "lost" }), tab({ widget: "open" })))).toMatchObject({ kind: "open" });
  expect(summarizeVisitor(state(tab({}), tab({ page: "hidden" })))).toMatchObject({ kind: "closed" });
  expect(summarizeVisitor(state(tab({ page: "hidden" }), tab({ page: "hidden" })))).toMatchObject({ kind: "hidden" });
});
it("reads the page shown after a navigation instead of the document that left the screen", () => {
  const left = tab({ widget: "open", page: "pagehide" });
  expect(summarizeVisitor(state(left, tab({})))).toMatchObject({ kind: "closed" });
  expect(summarizeVisitor(state(left, tab({ page: "hidden" })))).toMatchObject({ kind: "hidden" });
  expect(summarizeVisitor(state(left, tab({ page: "frozen" })))).toMatchObject({ kind: "unknown" });
  expect(summarizeVisitor(state(left))).toMatchObject({ kind: "unknown" });
});
it("keeps lifecycle and incomplete observations uncertain", () => {
  for (const page of ["pagehide", "pageshow", "resumed", "frozen", "unknown"] as const) {
    expect(summarizeVisitor(state(tab({ page })))).toMatchObject({ kind: "unknown" });
  }
  expect(summarizeVisitor(state(tab({ connection: "lost" }), tab({ connection: "unknown" })))).toMatchObject({ kind: "unknown" });
  expect(summarizeVisitor(state(tab({ widget: "unknown" })))).toMatchObject({ kind: "unknown" });
  expect(summarizeVisitor(null)).toMatchObject({ kind: "unknown" });
});

it("formats elapsed visitor time with localized calendar units", () => {
  setCurrentLanguage("ru");
  expect(visitorDuration("2026-11-01T00:00:00Z", Date.parse("2026-11-05T15:24:00Z"))).toBe("4 дня 15 часов 24 минуты");
  expect(visitorDuration("2024-02-29T00:00:00Z", Date.parse("2025-03-31T01:01:00Z"))).toBe("1 год 1 месяц 2 дня 1 час 1 минута");
  expect(visitorDuration("2024-01-01T00:00:00Z", Date.parse("2026-11-17T00:00:00Z"))).toBe("2 года 10 месяцев 2 недели 2 дня");
  expect(visitorDuration("invalid", Date.parse("2026-11-01T00:00:00Z"))).toBe("");
  setCurrentLanguage("en");
  expect(visitorDuration("2026-01-31T13:00:00Z", Date.parse("2026-02-28T14:00:00Z"))).toBe("1 month 1 hour");
  setCurrentLanguage("ru");
});
