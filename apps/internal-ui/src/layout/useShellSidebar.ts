import { useEffect, useState } from "react";
import { useMediaQuery } from "../shared/useMediaQuery";
import { usePanePreference } from "../shared/usePanePreference";

export function useShellSidebar(tourTarget?: string | null) {
  const [overlayOpen, setOverlayOpen] = usePanePreference("navigation.overlay", false);
  const [navigationOpen, setNavigationOpen] = usePanePreference("navigation", true);
  const [tourOpen, setTourOpen] = useState(false);
  const compact = useMediaQuery("(max-width: 1024px)");

  useEffect(() => {
    if (!compact || !tourTarget?.startsWith("nav-")) return;
    setTourOpen(true);
    return () => setTourOpen(false);
  }, [compact, tourTarget]);

  function setExpanded(next: boolean) {
    if (!next) setTourOpen(false);
    setOverlayOpen(next);
  }

  return {
    compact,
    expanded: compact && (overlayOpen || tourOpen),
    setExpanded,
    collapsed: !navigationOpen && !compact,
    collapse: () => compact ? setExpanded(false) : setNavigationOpen(false),
    expand: () => setNavigationOpen(true),
    openOverlay: () => setExpanded(true),
  };
}
