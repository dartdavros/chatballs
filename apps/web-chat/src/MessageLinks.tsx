import type { ReactNode } from "react";

const links = /\[([^[\]\r\n]+)\]\(((?:https?:\/\/|www\.)(?:[^\s<>()]|\([^\s<>()]*\))+)\)|(?<![\p{L}\p{N}_@/:])((?:https?:\/\/|www\.)[^\s<>"'«»]+)/giu;

function trimUrlEnd(value: string): string {
  let url = value.replace(/[.,!?;:…]+$/u, "");
  for (const [opening, closing] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
    let excess = url.split(closing).length - url.split(opening).length;
    while (excess > 0 && url.endsWith(closing)) {
      url = url.slice(0, -1);
      excess -= 1;
    }
  }
  return url;
}

function linkHref(value: string): string | undefined {
  try {
    const url = new URL(/^www\./i.test(value) ? "https://" + value : value);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}

export function MessageLinks({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(links)) {
    const [original, label, markdownUrl, bareUrl] = match;
    const url = markdownUrl ?? trimUrlEnd(bareUrl);
    const href = linkHref(url);
    if (!href) continue;
    parts.push(text.slice(end, match.index));
    parts.push(<a key={match.index} className="cb-message-link" href={href} target="_blank" rel="noopener noreferrer">{label ?? url}</a>);
    if (bareUrl) parts.push(bareUrl.slice(url.length));
    end = match.index + original.length;
  }
  parts.push(text.slice(end));
  return <>{parts}</>;
}
