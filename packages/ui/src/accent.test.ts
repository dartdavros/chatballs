import { describe, expect, it } from "vitest";
import { ACCENT_SCALES, DEFAULT_ACCENT, accentProperties, onAccentSwatch, resolveAccent } from "./accent";
import { buildTheme } from "./theme";

function contrast(first: string, second: string) {
  const luminance = (color: string) => {
    const rgb = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16) / 255);
    const [red, green, blue] = rgb.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe("accent palettes", () => {
  it("uses Sky when a profile does not specify an accent", () => {
    expect(DEFAULT_ACCENT).toBe(ACCENT_SCALES.sky[500]);
    expect(resolveAccent(false, "")?.text).toBe(ACCENT_SCALES.sky[700]);
    expect(resolveAccent(true, "")?.text).toBe(ACCENT_SCALES.sky[400]);
  });

  it.each(Object.entries(ACCENT_SCALES))("%s uses its own shades in CSS and Ant Design", (_, scale) => {
    const accent = scale[500];
    expect(contrast(accent, onAccentSwatch(accent))).toBeGreaterThanOrEqual(4.5);
    for (const dark of [false, true]) {
      const colors = resolveAccent(dark, accent)!;
      const css = accentProperties(dark, accent);
      const antd = buildTheme(dark, accent).token;
      const surface = dark ? "#1b1c1f" : "#f5f6f8";
      for (const shade of Object.values(colors)) expect(Object.values(scale)).toContain(shade);
      for (const fill of [colors.fill, colors.fillHover, colors.fillActive]) {
        expect(contrast(fill, "#ffffff")).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(colors.text, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.textHover, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.focus, surface)).toBeGreaterThanOrEqual(3);
      expect(antd?.colorPrimary).toBe(css["--accent-fill"]);
      expect(antd?.colorPrimaryHover).toBe(css["--accent-fill-hover"]);
      expect(antd?.colorPrimaryText).toBe(css["--accent-text"]);
    }
  });

  it("keeps a stored custom HEX and clears preset properties", () => {
    expect(accentProperties(true, "#1677ff")).toMatchObject({
      "--accent": "#1677ff",
      "--accent-text": "",
      "--accent-fill": "",
    });
    expect(buildTheme(true, "#1677ff").token?.colorPrimary).toBe("#1677ff");
  });
});
