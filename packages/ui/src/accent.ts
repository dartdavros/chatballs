// Tailwind CSS 4.3 theme.css, shades 400–800 in sRGB for CSS and Ant Design.
export const ACCENT_SCALES = {
  sky: { 400: "#00bcff", 500: "#00a6f4", 600: "#0084d1", 700: "#0069a8", 800: "#00598a" },
  emerald: { 400: "#00d492", 500: "#00bc7d", 600: "#009966", 700: "#007a55", 800: "#006045" },
  orange: { 400: "#ff8904", 500: "#ff6900", 600: "#f54900", 700: "#ca3500", 800: "#9f2d00" },
  yellow: { 400: "#fdc700", 500: "#f0b100", 600: "#d08700", 700: "#a65f00", 800: "#894b00" },
  fuchsia: { 400: "#ed6aff", 500: "#e12afb", 600: "#c800de", 700: "#a800b7", 800: "#8a0194" },
  pink: { 400: "#fb64b6", 500: "#f6339a", 600: "#e60076", 700: "#c6005c", 800: "#a3004c" },
  rose: { 400: "#ff637e", 500: "#ff2056", 600: "#ec003f", 700: "#c70036", 800: "#a50036" },
  slate: { 400: "#90a1b9", 500: "#62748e", 600: "#45556c", 700: "#314158", 800: "#1d293d" },
  zinc: { 400: "#9f9fa9", 500: "#71717b", 600: "#52525c", 700: "#3f3f46", 800: "#27272a" },
  olive: { 400: "#abab9c", 500: "#7c7c67", 600: "#5b5b4b", 700: "#474739", 800: "#2b2b22" },
} as const;

export type AccentPreset = keyof typeof ACCENT_SCALES;
export const DEFAULT_ACCENT = ACCENT_SCALES.sky[500];

function luminance(hex: string) {
  const linear = (offset: number) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}

export function onAccentSwatch(hex: string) {
  return luminance(hex) >= 0.179 ? "#000000" : "#ffffff";
}

export function resolveAccent(dark: boolean, accent: string) {
  const scale = Object.values(ACCENT_SCALES).find(value => value[500] === (accent || DEFAULT_ACCENT).toLowerCase());
  if (!scale) return undefined;
  const darkTextHover = (luminance(scale[500]) + 0.05) / (luminance("#1b1c1f") + 0.05) >= 4.5;
  const whiteTextOn600 = 1.05 / (luminance(scale[600]) + 0.05) >= 4.5;
  return {
    fill: scale[700],
    fillHover: dark && whiteTextOn600 ? scale[600] : scale[800],
    fillActive: scale[800],
    text: dark ? scale[400] : scale[700],
    textHover: dark ? scale[darkTextHover ? 500 : 400] : scale[800],
    focus: dark ? scale[400] : scale[700],
  };
}

export function accentProperties(dark: boolean, accent: string) {
  const colors = resolveAccent(dark, accent);
  return {
    "--accent": accent || DEFAULT_ACCENT,
    "--accent-fill": colors?.fill ?? "",
    "--accent-fill-hover": colors?.fillHover ?? "",
    "--accent-fill-active": colors?.fillActive ?? "",
    "--accent-text": colors?.text ?? "",
    "--accent-text-hover": colors?.textHover ?? "",
    "--accent-focus": colors?.focus ?? "",
  };
}
