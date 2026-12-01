import { useLayoutEffect, useRef, type RefObject } from "react";
import type { MessageAuthor } from "./MessageReplyButton";

export interface UseContentFitOptions {
  enabled: boolean;
  text: string;
  author: MessageAuthor;
  playbackActive?: boolean;
}

interface TextRow {
  y: number;
  tokens: string[];
}

interface TextRows {
  width: number;
  signature: string;
}

/** The preview's Range algorithm, including its fractional wrap tolerance. */
function measureTextRows(bubble: HTMLElement): TextRows {
  const doc = bubble.ownerDocument;
  const box = bubble.getBoundingClientRect();
  const css = getComputedStyle(bubble);
  const cssWidth = parseFloat(css.width);
  const scale = box.width / cssWidth || 1;
  const rows: TextRow[] = [];
  let right = 0;
  let nodeIndex = 0;
  const walker = doc.createTreeWalker(bubble, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest(".wc-answer-audio, button, svg")
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode(), nodeIndex++) {
    const textNode = node as Text;
    for (const word of textNode.data.matchAll(/\S+/gu)) {
      const start = word.index ?? 0;
      const range = doc.createRange();
      range.setStart(textNode, start);
      range.setEnd(textNode, start + word[0].length);
      Array.from(range.getClientRects()).forEach((rect, fragment) => {
        if (!rect.width || !rect.height) return;
        const y = (rect.top + rect.bottom) / 2;
        let row = rows.find(item => Math.abs(item.y - y) < 1);
        if (!row) rows.push(row = { y, tokens: [] });
        row.tokens.push(`${nodeIndex}:${start}:${fragment}`);
        right = Math.max(right, (rect.right - box.left) / scale);
      });
      range.detach();
    }
  }
  const edge = parseFloat(css.paddingRight) + parseFloat(css.borderRightWidth);
  return {
    width: right ? right + edge : 0,
    signature: rows.sort((a, b) => a.y - b.y).map(row => row.tokens.join(",")).join("|")
  };
}

function fitTextBubble(bubble: HTMLElement, row: HTMLElement): void {
  const rowWidth = parseFloat(getComputedStyle(row).width);
  if (!rowWidth || !bubble.isConnected || !row.parentNode) return;
  const clone = row.cloneNode(true) as HTMLElement;
  const candidate = clone.querySelector<HTMLElement>("[data-fit-message-text]");
  if (!candidate) return;
  const copy: HTMLElement = candidate;
  clone.setAttribute("aria-hidden", "true");
  Object.assign(clone.style, {
    position: "absolute", left: "0", top: "0", width: `${rowWidth}px`,
    minWidth: "0", maxWidth: "none", margin: "0", visibility: "hidden", pointerEvents: "none"
  });
  // Reset only the measurement copy. The live paragraph is written once below.
  copy.style.removeProperty("width");
  row.parentNode.appendChild(clone);
  try {
    const sourceWidth = parseFloat(getComputedStyle(copy).width);
    const original = measureTextRows(copy);
    if (!sourceWidth || !original.width) return;
    let target = Math.min(sourceWidth, (Math.ceil(original.width * 64) + 1) / 64);
    function fits(width: number): boolean {
      copy.style.width = `${width}px`;
      return measureTextRows(copy).signature === original.signature
        && copy.scrollWidth <= copy.clientWidth + 1;
    }
    if (!fits(target)) {
      // Preserve text line breaks and room for the existing playback controls.
      let low = target;
      let high = sourceWidth;
      for (let step = 0; step < 14 && high - low > 1 / 64; step++) {
        const mid = (low + high) / 2;
        if (fits(mid)) high = mid;
        else low = mid;
      }
      target = Math.min(sourceWidth, Math.ceil(high * 64) / 64);
    }
    if (Math.abs(parseFloat(bubble.style.width) - target) > 1 / 128 || !bubble.style.width) {
      bubble.style.width = `${target}px`;
    }
  } finally {
    clone.remove();
  }
}

/** Use only for ordinary text; voice, attachments and prepared cards keep their layout. */
export function useContentFit({
  enabled, text, author, playbackActive = false
}: UseContentFitOptions): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bubble = ref.current;
    if (!enabled || !bubble) return;
    const row = bubble.closest<HTMLElement>(".cb-message-v2");
    if (!row) return;
    let disposed = false;
    let frame = 0;
    let lastWidth = parseFloat(getComputedStyle(row).width);
    const measure = () => {
      frame = 0;
      if (!disposed) fitTextBubble(bubble, row);
    };
    const schedule = () => {
      if (!disposed && !frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width;
      if (width != null && Math.abs(width - lastWidth) > 1 / 64) {
        lastWidth = width;
        schedule();
      }
    });
    observer.observe(row);
    const fonts = bubble.ownerDocument.fonts;
    void fonts?.ready.then(schedule);
    fonts?.addEventListener("loadingdone", schedule);
    return () => {
      disposed = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      fonts?.removeEventListener("loadingdone", schedule);
      bubble.style.removeProperty("width");
    };
  }, [enabled, text, author, playbackActive]);
  return ref;
}
