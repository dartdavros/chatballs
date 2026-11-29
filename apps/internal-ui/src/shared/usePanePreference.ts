import { useCallback, useState } from "react";

export function usePanePreference(pane: string, fallback: boolean) {
  const key = `chatballs.ui.pane.${pane}`;
  const [visible, setVisible] = useState(() => {
    try {
      const value = window.localStorage.getItem(key);
      return value === "true" ? true : value === "false" ? false : fallback;
    } catch {
      return fallback;
    }
  });

  const setPreference = useCallback((next: boolean) => {
    setVisible(next);
    try {
      window.localStorage.setItem(key, String(next));
    } catch {
      // The panel still works when browser storage is unavailable.
    }
  }, [key]);
  return [visible, setPreference] as const;
}
