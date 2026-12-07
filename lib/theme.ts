import type { Theme } from "./types";

export const DEFAULT_THEME_VARS: Record<string, string> = {
  "--green": "#123B34",
  "--on-green": "#FFFFFF",
  "--gold-soft": "#EBDDB6",
  "--gold": "#B8892B",
  "--ivory": "#FBFAF6",
  "--ink": "#1C1B18",
  "--muted": "#6B685F",
  "--line": "#E7E2D3",
  "--radius": "12px",
};

const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RADIUS = /^\d+(?:\.\d+)?(?:rem|px)$/;

// backend theme key -> CSS variable
const COLOR_MAP: Record<string, string> = {
  primary: "--green",
  primaryForeground: "--on-green",
  secondary: "--gold-soft",
  accent: "--gold",
  background: "--ivory",
  foreground: "--ink",
  muted: "--muted",
  border: "--line",
};

export function isColor(v: unknown): v is string {
  return typeof v === "string" && COLOR.test(v.trim());
}

export function isRadius(v: unknown): v is string {
  return typeof v === "string" && RADIUS.test(v.trim());
}

/** Validated CSS variables for the <html> element; bad values fall back to the reference defaults. */
export function sanitizeTheme(theme: Theme | null | undefined): Record<string, string> {
  const out: Record<string, string> = { ...DEFAULT_THEME_VARS };
  if (!theme || typeof theme !== "object") return out;
  for (const [key, cssVar] of Object.entries(COLOR_MAP)) {
    const v = theme[key];
    if (isColor(v)) out[cssVar] = v.trim();
  }
  if (isRadius(theme.radius)) out["--radius"] = theme.radius.trim();
  return out;
}
