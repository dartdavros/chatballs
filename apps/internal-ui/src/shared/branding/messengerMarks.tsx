import maxMark from "./max.svg";
import telegramMark from "./telegram.svg";

function MessengerMark({ source, size }: { source: string; size: number }) {
  return <span aria-hidden="true" style={{
    display: "inline-block", width: size, height: size, flex: "none",
    backgroundColor: "currentColor", mask: `url("${source}") center / contain no-repeat`,
  }} />;
}

export function TelegramLogo({ size = 24 }: { size?: number }) {
  return <MessengerMark source={telegramMark} size={size} />;
}

export function MaxLogo({ size = 24 }: { size?: number }) {
  return <MessengerMark source={maxMark} size={size} />;
}
