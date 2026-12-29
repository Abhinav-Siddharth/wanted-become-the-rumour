import { ThemeIdSchema, type ThemeId, type ThemePack } from "../schemas.js";
import { v1MedievalTheme } from "./v1-medieval.js";
import { v2EdoYokaiTheme } from "./v2-edo-yokai.js";
import { v3GaslightTheme } from "./v3-gaslight.js";
import { v4Atomic57Theme } from "./v4-atomic-57.js";
import { v5MasqueradeTheme } from "./v5-masquerade.js";

export const THEMES: Record<ThemeId, ThemePack> = {
  "v1-medieval": v1MedievalTheme,
  "v2-edo-yokai": v2EdoYokaiTheme,
  "v3-gaslight": v3GaslightTheme,
  "v4-atomic-57": v4Atomic57Theme,
  "v5-masquerade": v5MasqueradeTheme,
};

export const THEME_IDS: readonly ThemeId[] = ThemeIdSchema.options;

export function getThemePack(themeId: string | undefined | null): ThemePack {
  const parsed = ThemeIdSchema.safeParse(themeId);
  if (parsed.success) {
    return THEMES[parsed.data];
  }
  return THEMES["v1-medieval"];
}

export function resolveThemeId(
  themeId: string | undefined | null,
  fallback: ThemeId = "v1-medieval",
): ThemeId {
  const parsed = ThemeIdSchema.safeParse(themeId);
  return parsed.success ? parsed.data : fallback;
}
