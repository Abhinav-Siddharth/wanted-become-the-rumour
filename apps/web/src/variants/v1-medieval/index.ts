import type { NpcId, ThemePack } from "@wanted/shared";
import type {
  RendererCallbacks,
  VariantHooks,
  WorldRenderer,
  WorldSnapshot,
} from "../../engine/types.js";
import { createMedievalThreeRenderer } from "./threeMedievalRenderer.js";

/**
 * Elevated stone parapet & belfry ledges (grafted from v2-edo-yokai verticality)
 * where Flight or leaping grants reduced Hunter detection and clear sightlines.
 */
const OAKHAVEN_ELEVATED_LEDGES = [
  { x: 385, y: 20, w: 155, h: 72 },   // North Belfry Parapet
  { x: 120, y: 88, w: 220, h: 118 },  // Bakery Roof Eaves
  { x: 1180, y: 115, w: 235, h: 125 }, // Guardhouse Rampart Steps
] as const;

/**
 * Town-Crier Acoustic Hubs (grafted from v4-atomic-57 gossip relay):
 * Gossip near the Courtyard Bell or Market Cross carries 1.45x farther.
 */
const RUMOUR_ECHO_HUBS = [
  { x: 642, y: 316, radius: 220 }, // Town Square Bell
  { x: 490, y: 790, radius: 210 }, // Market Cross Well
] as const;

/**
 * Oakhaven (v1-medieval) — Flagship 2.5D Three.js perspective storybook diorama
 * combining the strongest mechanics from all 5 Arena variants:
 * - v1: 2.5D Three.js moonlit street diorama, sunrise double gates, oak Wanted Noticeboard
 * - v2: Elevated parapet/roof ledges for Flight stealth advantage
 * - v3: Wall-occluded raycast lantern & Hunter sight cones + 1.22x cobble echo rings
 * - v4: Town-Bell & Market Cross 1.45x gossip relay amplification
 * - v5: Tavern & Market crowd-blend stealth clusters (0.55x Hunter detection)
 */
export const v1MedievalHooks: VariantHooks = {
  createRenderer(theme: ThemePack, callbacks?: RendererCallbacks): WorldRenderer {
    return createMedievalThreeRenderer(theme, callbacks);
  },

  getAcousticRingScale(): number {
    return 1.22;
  },

  getElevationAt(x: number, y: number): 0 | 1 {
    for (const ledge of OAKHAVEN_ELEVATED_LEDGES) {
      if (x >= ledge.x && x <= ledge.x + ledge.w && y >= ledge.y && y <= ledge.y + ledge.h) {
        return 1;
      }
    }
    return 0;
  },

  getGossipRelayMultiplier(dist: number, _fromId: NpcId, _toId: NpcId): number {
    // Boost gossip reach when villagers cluster near the Bell or Market Cross
    return dist <= 220 ? 1.45 : 1.15;
  },

  getCrowdStealthFactor(x: number, y: number, state: WorldSnapshot): number {
    const clusters = state.map?.crowdClusters ?? [];
    for (const c of clusters) {
      if (Math.hypot(x - c.x, y - c.y) <= c.radius) {
        return 0.55;
      }
    }
    return 1.0;
  },

  renderOverlay(ctxOrStage: unknown, state: WorldSnapshot): void {
    if (!ctxOrStage || typeof (ctxOrStage as CanvasRenderingContext2D).createRadialGradient !== "function") {
      return;
    }
    const ctx = ctxOrStage as CanvasRenderingContext2D;
    const t = state.elapsedMs / 1000;
    const lanterns = state.map?.lanterns ?? [];

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const lamp of lanterns) {
      const flicker =
        0.9 +
        Math.sin(t * 5.2 + lamp.phase) * 0.065 +
        Math.cos(t * 10.7 + lamp.phase * 1.9) * 0.035;
      const r = lamp.radius * 0.72 * flicker;
      const grad = ctx.createRadialGradient(lamp.x, lamp.y, 4, lamp.x, lamp.y, r);
      grad.addColorStop(0, "rgba(255, 224, 152, 0.28)");
      grad.addColorStop(0.42, "rgba(232, 155, 60, 0.14)");
      grad.addColorStop(0.76, "rgba(182, 92, 34, 0.05)");
      grad.addColorStop(1, "rgba(232, 155, 60, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const hub of RUMOUR_ECHO_HUBS) {
      const pulse = 0.12 + 0.08 * Math.sin(t * 2.4);
      ctx.strokeStyle = `rgba(232, 155, 60, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(hub.x, hub.y, 48 + Math.sin(t * 2.4) * 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  },
};
