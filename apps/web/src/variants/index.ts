import type { ThemeId } from "@wanted/shared";
import type { VariantHooks } from "../engine/types.js";
import { v1MedievalHooks } from "./v1-medieval/index.js";
import { v2EdoYokaiHooks } from "./v2-edo-yokai/index.js";
import { v3GaslightHooks } from "./v3-gaslight/index.js";
import { v4Atomic57Hooks } from "./v4-atomic-57/index.js";
import { v5MasqueradeHooks } from "./v5-masquerade/index.js";

export const VARIANT_HOOKS: Record<ThemeId, VariantHooks> = {
  "v1-medieval": v1MedievalHooks,
  "v2-edo-yokai": v2EdoYokaiHooks,
  "v3-gaslight": v3GaslightHooks,
  "v4-atomic-57": v4Atomic57Hooks,
  "v5-masquerade": v5MasqueradeHooks,
};

export function getVariantHooks(themeId: ThemeId): VariantHooks {
  return VARIANT_HOOKS[themeId] ?? v1MedievalHooks;
}
