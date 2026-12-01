import { useState, type ReactNode } from "react";

export interface MessageAvatarImageProps {
  url?: string;
  /** Existing localized initial or avatar fallback from the application. */
  fallback: ReactNode;
}

/** Optional content for MessageBubble's avatar slot; preserves the existing fallback. */
export function MessageAvatarImage({ url, fallback }: MessageAvatarImageProps) {
  const [failedUrl, setFailedUrl] = useState<string>();
  return url && url !== failedUrl
    ? <img src={url} alt="" onError={() => setFailedUrl(url)} />
    : <>{fallback}</>;
}
