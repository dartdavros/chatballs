import { isCategory, type RefundDraft } from "./refund";

export const MAX_REFUND_COMMENT = 1000;
export function draftKey(org: string, accountId: number, paymentId: number) {
  return `chatballs.refund.draft.${org}.${accountId}.${paymentId}`;
}
export function readDraft(key: string): RefundDraft {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) || "null");
    if (draft && (draft.category === "" || isCategory(draft.category)) && typeof draft.comment === "string")
      return { category: draft.category, comment: draft.comment.slice(0, MAX_REFUND_COMMENT) };
  } catch { /* Storage can be disabled. Editing remains available. */ }
  return { category: "", comment: "" };
}
export function saveDraft(key: string, draft: RefundDraft | null) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
  } catch { /* The submitted request is always stored by the server. */ }
}
