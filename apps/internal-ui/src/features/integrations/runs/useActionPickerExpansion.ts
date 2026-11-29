import { useState } from "react";

const STORAGE_KEY = "chatballs.ui.action-picker.expanded";

function readExpandedGroups(): Set<string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const saved: unknown = raw === null ? null : JSON.parse(raw);
    return new Set(Array.isArray(saved) ? saved.filter((key): key is string => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}

function toggleGroup(groups: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(groups);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function useActionPickerExpansion(searching: boolean) {
  const [expanded, setExpanded] = useState(readExpandedGroups);
  const [collapsedSearch, setCollapsedSearch] = useState<Set<string>>(() => new Set());

  function toggle(key: string) {
    if (searching) {
      setCollapsedSearch(current => toggleGroup(current, key));
      return;
    }
    const next = toggleGroup(expanded, key);
    setExpanded(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
    } catch {
      // Expansion remains available while the picker is open.
    }
  }

  return { expanded, collapsedSearch, toggle, resetSearchExpansion: () => setCollapsedSearch(new Set()) };
}
