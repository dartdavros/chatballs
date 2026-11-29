import { t } from "../i18n";
import { ACCENT_SCALES, accentProperties, type AccentPreset } from "@chatballs/ui";

export { DEFAULT_ACCENT } from "@chatballs/ui";

export type UiTheme = "LIGHT" | "DARK" | "SYSTEM";

export const ACCENT_PRESETS = (Object.keys(ACCENT_SCALES) as AccentPreset[]).map(name =>
  [ACCENT_SCALES[name][500], t(`profile.accent_family.${name}`)] as const,
);

const media = typeof window !== "undefined" && window.matchMedia
  ? window.matchMedia("(prefers-color-scheme: dark)")
  : null;

export function systemThemeIsDark(): boolean {
  return Boolean(media?.matches);
}

export function subscribeToSystemTheme(onChange: () => void) {
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

export function applyAppearance(dark: boolean, accent: string): void {
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  for (const [name, value] of Object.entries(accentProperties(dark, accent))) {
    root.style.setProperty(name, value);
  }
}
