import type { ThemePack } from "@wanted/shared";
import type { RendererCallbacks, VariantHooks, WorldRenderer } from "../../engine/types.js";
import { getKurokawaDecorations, getKurokawaElevationAt } from "./rooftops.js";
import { ThreeDioramaRenderer } from "./threeDioramaRenderer.js";

/**
 * Kurokawa (v2-edo-yokai) — Three.js Orthographic 2.5D Paper-Cutout Diorama
 * with two-tier Edo rooftop vs alleyway verticality, vermilion torii gates,
 * swaying chochin lanterns, and drifting petal/ember particles.
 */
export const v2EdoYokaiHooks: VariantHooks = {
  createRenderer(theme: ThemePack, callbacks?: RendererCallbacks): WorldRenderer {
    return new ThreeDioramaRenderer(theme, callbacks);
  },

  getElevationAt(x: number, y: number): 0 | 1 {
    return getKurokawaElevationAt(x, y);
  },

  getMapDecorations(mapData: unknown) {
    return getKurokawaDecorations(mapData);
  },
};
