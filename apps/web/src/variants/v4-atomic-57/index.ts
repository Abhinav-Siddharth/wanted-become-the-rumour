import type { DecorationSpec, VariantHooks, VillageMapData, WorldSnapshot } from "../../engine/types.js";

const DEFAULT_SPEAKER_POLES = [
  { id: "pa_courtyard", x: 620, y: 450 },
  { id: "pa_market", x: 499, y: 752 },
  { id: "pa_forge", x: 1309, y: 724 },
  { id: "pa_gate", x: 1124, y: 450 },
] as const;

const GAS_PUMP_ISLANDS = [
  { id: "pump_west", x: 185, y: 690 },
  { id: "pump_lot", x: 762, y: 175 },
  { id: "pump_highway", x: 1475, y: 185 },
] as const;

const AWNING_SPOTS = [
  { id: "awning_diner", x: 130, y: 170, w: 200, h: 32, color: "#e56b4e" },
  { id: "awning_patio_w", x: 245, y: 780, w: 125, h: 24, color: "#3ea5a0" },
  { id: "awning_patio_e", x: 545, y: 834, w: 120, h: 24, color: "#e56b4e" },
  { id: "awning_garage", x: 1280, y: 896, w: 115, h: 22, color: "#c9a66b" },
] as const;

function drawStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  rotation: number,
  fill: string,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStripedAwning(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  stripeColor: string,
): void {
  const stripes = Math.max(5, Math.round(w / 22));
  const sw = w / stripes;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.clip();

  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeColor : "#f1e3c6";
    ctx.fillRect(x + i * sw, y, sw + 0.5, h);
  }
  // Cel-shade lower shadow strip
  ctx.fillStyle = "rgba(22, 24, 34, 0.28)";
  ctx.fillRect(x, y + h - 7, w, 7);
  ctx.restore();

  // Crisp ink border + scalloped valance edge
  ctx.save();
  ctx.strokeStyle = "#161822";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.stroke();

  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeColor : "#f1e3c6";
    ctx.beginPath();
    ctx.arc(x + (i + 0.5) * sw, y + h, sw * 0.48, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawGasPump(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  phase: number,
): void {
  ctx.save();
  // Ground pad shadow
  ctx.fillStyle = "rgba(12, 14, 22, 0.48)";
  ctx.beginPath();
  ctx.ellipse(x, y + 10, 18, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rubber hose curl
  ctx.strokeStyle = "#161822";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 9, y - 8);
  ctx.quadraticCurveTo(x + 20, y - 2, x + 13, y + 8);
  ctx.stroke();

  // Enamel body (diner turquoise with coral stripe)
  ctx.fillStyle = "#3ea5a0";
  ctx.strokeStyle = "#161822";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(x - 10, y - 26, 20, 34, 5);
  ctx.fill();
  ctx.stroke();

  // Cream dial plate
  ctx.fillStyle = "#f1e3c6";
  ctx.fillRect(x - 7, y - 21, 14, 9);
  ctx.strokeStyle = "#e56b4e";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x - 7, y - 21, 14, 9);

  // Coral mid-band
  ctx.fillStyle = "#e56b4e";
  ctx.fillRect(x - 9, y - 6, 18, 5);

  // Glass globe topper with subtle electric hum glow
  const glowPulse = 0.72 + Math.sin(t * 3.1 + phase) * 0.14;
  ctx.fillStyle = `rgba(241, 227, 198, ${glowPulse.toFixed(3)})`;
  ctx.strokeStyle = "#161822";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y - 33, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Warm coral halo
  ctx.globalCompositeOperation = "lighter";
  const halo = ctx.createRadialGradient(x, y - 33, 2, x, y - 33, 30);
  halo.addColorStop(0, "rgba(229, 107, 78, 0.34)");
  halo.addColorStop(1, "rgba(229, 107, 78, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y - 33, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpeakerPole(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  phase: number,
  gossipActive: boolean,
): void {
  ctx.save();
  // Chrome mast shadow
  ctx.fillStyle = "rgba(12, 14, 22, 0.45)";
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 11, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Slender steel pole
  ctx.strokeStyle = "#161822";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, y + 4);
  ctx.lineTo(x, y - 42);
  ctx.stroke();
  ctx.strokeStyle = "#c9a66b";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Twin PA megaphone horns
  for (const dir of [-1, 1] as const) {
    ctx.fillStyle = "#f1e3c6";
    ctx.strokeStyle = "#161822";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y - 36);
    ctx.lineTo(x + dir * 13, y - 44);
    ctx.lineTo(x + dir * 13, y - 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = gossipActive ? "#e56b4e" : "#3ea5a0";
    ctx.beginPath();
    ctx.ellipse(x + dir * 13, y - 36, 2.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pulsing radio beacon bulb
  const blink = gossipActive
    ? 0.65 + 0.35 * Math.sin(t * 14 + phase)
    : 0.45 + 0.25 * Math.sin(t * 3.4 + phase);
  ctx.fillStyle = gossipActive ? "#e56b4e" : "#3ea5a0";
  ctx.globalAlpha = blink;
  ctx.beginPath();
  ctx.arc(x, y - 45, gossipActive ? 4.8 : 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Radiating PA / Walkie-Talkie radio wave arcs
  const ringCount = gossipActive ? 4 : 2;
  const speed = gossipActive ? 2.15 : 0.65;
  const maxR = gossipActive ? 132 : 58;
  for (let i = 0; i < ringCount; i++) {
    const progress = ((t * speed + phase + i / ringCount) % 1 + 1) % 1;
    const r = 12 + progress * maxR;
    const alpha = (1 - progress) * (gossipActive ? 0.68 : 0.28);
    ctx.strokeStyle = gossipActive
      ? i % 2 === 0
        ? `rgba(229, 107, 78, ${alpha.toFixed(3)})`
        : `rgba(241, 227, 198, ${alpha.toFixed(3)})`
      : `rgba(62, 165, 160, ${alpha.toFixed(3)})`;
    ctx.lineWidth = gossipActive ? 2.8 : 1.7;

    // Broadcast fan arcs left & right from PA horns
    ctx.beginPath();
    ctx.arc(x, y - 36, r, -0.78, 0.78);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y - 36, r, Math.PI - 0.78, Math.PI + 0.78);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHalftoneCorners(ctx: CanvasRenderingContext2D): void {
  const canvas = ctx.canvas;
  if (!canvas) return;
  const w = canvas.width;
  const h = canvas.height;
  if (w < 64 || h < 64) return;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const spacing = 18;
  const reachX = Math.min(280, w * 0.24);
  const reachY = Math.min(210, h * 0.26);

  // Mid-century pulp Ben-Day dusk dots tucked cleanly into all 4 screen corners
  const corners = [
    { ox: 0, oy: 0, sx: 1, sy: 1, tint: "rgba(229, 107, 78," },
    { ox: w, oy: 0, sx: -1, sy: 1, tint: "rgba(62, 165, 160," },
    { ox: 0, oy: h, sx: 1, sy: -1, tint: "rgba(241, 227, 198," },
    { ox: w, oy: h, sx: -1, sy: -1, tint: "rgba(229, 107, 78," },
  ] as const;

  for (const c of corners) {
    for (let gy = 0; gy < reachY; gy += spacing) {
      const rowOffset = ((gy / spacing) % 2) * (spacing * 0.5);
      for (let gx = 0; gx < reachX; gx += spacing) {
        const dx = (gx + rowOffset) / reachX;
        const dy = gy / reachY;
        const falloff = 1 - Math.hypot(dx, dy);
        if (falloff <= 0.08) continue;

        const px = c.ox + c.sx * (gx + rowOffset + 6);
        const py = c.oy + c.sy * (gy + 6);
        const radius = Math.max(1.1, falloff * 3.8);
        const alpha = Math.min(0.24, falloff * 0.26);

        ctx.fillStyle = `${c.tint} ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Crisp subtle pulp comic panel framing rule around viewport edge
  ctx.strokeStyle = "rgba(241, 227, 198, 0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.restore();
}

/**
 * Sundown Flats, 1957 (v4-atomic-57)
 * Mid-century pulp comic cel-shaded finish + 1.6x Diner PA / Walkie-Talkie fast gossip relays.
 */
export const v4Atomic57Hooks: VariantHooks = {
  getGossipRelayMultiplier(): number {
    return 1.6;
  },

  getMapDecorations(mapData: unknown): DecorationSpec[] {
    const map = mapData as Partial<VillageMapData> | undefined;
    const kiosks = map?.kiosks ?? [];
    const decorations: DecorationSpec[] = [];

    if (kiosks.length > 0) {
      for (const k of kiosks) {
        decorations.push({
          id: `pa_pole_${k.id}`,
          kind: "pa-speaker-pole",
          x: k.x + 34,
          y: k.y + 4,
          scale: 0.72,
          color: "#3ea5a0",
        });
      }
    } else {
      for (const p of DEFAULT_SPEAKER_POLES) {
        decorations.push({
          id: p.id,
          kind: "pa-speaker-pole",
          x: p.x,
          y: p.y,
          scale: 0.72,
          color: "#3ea5a0",
        });
      }
    }

    for (const pump of GAS_PUMP_ISLANDS) {
      decorations.push({
        id: pump.id,
        kind: "gas-pump",
        x: pump.x,
        y: pump.y,
        scale: 0.85,
        color: "#e56b4e",
      });
    }

    for (const awning of AWNING_SPOTS) {
      decorations.push({
        id: awning.id,
        kind: "diner-awning",
        x: awning.x + awning.w / 2,
        y: awning.y + awning.h / 2,
        scale: 0.65,
        color: awning.color,
      });
    }

    return decorations;
  },

  renderUnderlay(ctxOrStage: unknown, state: WorldSnapshot): void {
    if (!ctxOrStage || typeof (ctxOrStage as CanvasRenderingContext2D).createRadialGradient !== "function") {
      return;
    }
    const ctx = ctxOrStage as CanvasRenderingContext2D;
    const t = state.elapsedMs / 1000;

    // Ground chrome highway / diner lot chevron decals + awnings + gas pumps sit BELOW Y-sorted sprites
    ctx.save();
    ctx.strokeStyle = "rgba(241, 227, 198, 0.14)";
    ctx.lineWidth = 4;
    ctx.setLineDash([22, 18]);
    ctx.beginPath();
    ctx.moveTo(490, 355);
    ctx.lineTo(1235, 355);
    ctx.moveTo(490, 355);
    ctx.lineTo(490, 755);
    ctx.lineTo(1205, 755);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Striped mid-century Route-66 diner awnings
    for (const a of AWNING_SPOTS) {
      drawStripedAwning(ctx, a.x, a.y, a.w, a.h, a.color);
    }

    // Vintage turquoise gas pumps along lot lanes
    for (let i = 0; i < GAS_PUMP_ISLANDS.length; i++) {
      const pump = GAS_PUMP_ISLANDS[i];
      drawGasPump(ctx, pump.x, pump.y, t, i * 1.4);
    }
  },

  renderOverlay(ctxOrStage: unknown, state: WorldSnapshot): void {
    if (!ctxOrStage || typeof (ctxOrStage as CanvasRenderingContext2D).createRadialGradient !== "function") {
      return;
    }
    const ctx = ctxOrStage as CanvasRenderingContext2D;
    const t = state.elapsedMs / 1000;
    const lanterns = state.map?.lanterns ?? [];
    const kiosks = state.map?.kiosks ?? [];
    const npcs = state.npcs ?? [];
    const gossipActive =
      Boolean(state.inFlightGossip) ||
      (state.activeWhispers?.length ?? 0) > 0 ||
      npcs.some((n) => n.mode === "gossip");

    // 1. Alternating coral & turquoise neon tube glow pools (steady electric hum, subtle above sprites)
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < lanterns.length; i++) {
      const lamp = lanterns[i];
      const hum = 0.94 + Math.sin(t * 9.5 + lamp.phase) * 0.035;
      const r = lamp.radius * 0.65 * hum;
      const isTurquoise = i % 3 === 1;
      const grad = ctx.createRadialGradient(lamp.x, lamp.y, 4, lamp.x, lamp.y, r);
      if (isTurquoise) {
        grad.addColorStop(0, "rgba(182, 236, 230, 0.16)");
        grad.addColorStop(0.45, "rgba(62, 165, 160, 0.08)");
        grad.addColorStop(1, "rgba(62, 165, 160, 0)");
      } else {
        grad.addColorStop(0, "rgba(255, 224, 186, 0.18)");
        grad.addColorStop(0.45, "rgba(229, 107, 78, 0.09)");
        grad.addColorStop(1, "rgba(229, 107, 78, 0)");
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. PA speaker / walkie-talkie relay poles with radiating radio waves
    const poles =
      kiosks.length > 0
        ? kiosks.map((k, idx) => ({ x: k.x + 34, y: k.y + 4, phase: idx * 0.7 }))
        : DEFAULT_SPEAKER_POLES.map((p, idx) => ({ x: p.x, y: p.y, phase: idx * 0.7 }));

    for (const pole of poles) {
      drawSpeakerPole(ctx, pole.x, pole.y, t, pole.phase, gossipActive);
    }

    // Dashed live radio beam between whispering speaker and listener during active gossip
    if (state.inFlightGossip) {
      const speaker = npcs.find((n) => n.id === state.inFlightGossip?.speakerId);
      const listener = npcs.find((n) => n.id === state.inFlightGossip?.listenerId);
      if (speaker && listener) {
        ctx.save();
        ctx.strokeStyle = "rgba(241, 227, 198, 0.78)";
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = -t * 72;
        ctx.beginPath();
        ctx.moveTo(speaker.x, speaker.y - 24);
        ctx.lineTo(listener.x, listener.y - 24);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Mid-century chrome starburst glints on kiosks, unlocked exits, and player chrome/ray state
    for (let i = 0; i < poles.length; i++) {
      const p = poles[i];
      const pulse = Math.sin(t * 2.8 + i * 1.7);
      if (pulse > 0.2) {
        drawStarburst(
          ctx,
          p.x - 16,
          p.y - 44,
          10 * pulse,
          2.6 * pulse,
          0.12 * Math.sin(t + i),
          i % 2 === 0 ? "#f1e3c6" : "#e56b4e",
          0.85 * pulse,
        );
      }
    }

    for (const ex of state.exits ?? []) {
      if (!ex.unlocked) continue;
      const cx = ex.x + ex.w / 2;
      const cy = ex.y + ex.h / 2;
      const pulse = 0.65 + 0.35 * Math.sin(t * 4.4);
      drawStarburst(ctx, cx, cy - 18, 15 * pulse, 3.8 * pulse, t * 0.5, "#f1e3c6", 0.9);
    }

    if (state.player.activePower === "ARMOUR" || state.player.activePower === "FLIGHT") {
      const glint = Math.max(0, Math.sin(t * 5.2));
      if (glint > 0.25) {
        drawStarburst(
          ctx,
          state.player.x + 12,
          state.player.y - 24,
          11 * glint,
          2.5 * glint,
          0.3,
          state.player.activePower === "FLIGHT" ? "#3ea5a0" : "#f1e3c6",
          0.85 * glint,
        );
      }
    }

    // Subtle coral & cream dust flecks drifting across the desert asphalt
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const seed = i * 83.7;
      const mx = 140 + ((seed * 17 + t * (16 + (i % 3) * 5)) % 1400);
      const my = 120 + ((seed * 29 + Math.sin(t * 0.9 + i) * 18) % 860);
      const alpha = 0.22 + 0.22 * Math.sin(t * 2.4 + i);
      ctx.fillStyle =
        i % 3 === 0
          ? `rgba(229, 107, 78, ${alpha.toFixed(3)})`
          : `rgba(241, 227, 198, ${(alpha * 0.8).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, i % 4 === 0 ? 2.0 : 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 6. Screen-space pulp comic Ben-Day halftone dusk corners
    drawHalftoneCorners(ctx);
  },
};
