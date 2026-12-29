import type {
  DecorationSpec,
  VariantHooks,
  VillageMapData,
  WorldSnapshot,
} from "../../engine/types.js";

interface CanalBridgeSpec {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: "ns" | "ew";
  label: string;
}

interface CanalWaterStrip {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface MooringPoleSpec {
  id: string;
  x: number;
  y: number;
  tilt: number;
}

const CANAL_STRIPS: readonly CanalWaterStrip[] = [
  // East-west central canal band tucked along the divider wall line
  { id: "canal_west_run", x: 64, y: 580, w: 342, h: 48 },
  { id: "canal_mid_run", x: 576, y: 580, w: 530, h: 48 },
  { id: "canal_east_run", x: 1292, y: 580, w: 322, h: 48 },
  // South lagoon slip framing the Bell Quay mundane exit
  { id: "canal_quay_slip", x: 158, y: 1012, w: 184, h: 44 },
  // Narrow eastern mooring channel beside Velvet & Foundry gates
  { id: "canal_east_apron", x: 1582, y: 316, w: 34, h: 438 },
];

const CANAL_BRIDGES: readonly CanalBridgeSpec[] = [
  {
    id: "bridge_ponte_farina",
    x: 398,
    y: 562,
    w: 184,
    h: 82,
    orientation: "ns",
    label: "Ponte Farina",
  },
  {
    id: "bridge_ponte_bronzo",
    x: 1102,
    y: 562,
    w: 192,
    h: 82,
    orientation: "ns",
    label: "Ponte Bronzo",
  },
  {
    id: "bridge_quay_step",
    x: 198,
    y: 998,
    w: 102,
    h: 58,
    orientation: "ns",
    label: "Bell Quay Footbridge",
  },
];

const MOORING_POLES: readonly MooringPoleSpec[] = [
  { id: "pole_c1", x: 376, y: 582, tilt: -0.07 },
  { id: "pole_c2", x: 602, y: 582, tilt: 0.06 },
  { id: "pole_c3", x: 878, y: 626, tilt: -0.05 },
  { id: "pole_c4", x: 1082, y: 582, tilt: 0.08 },
  { id: "pole_c5", x: 1320, y: 626, tilt: -0.06 },
  { id: "pole_c6", x: 1534, y: 584, tilt: 0.05 },
  { id: "pole_q1", x: 172, y: 1018, tilt: -0.08 },
  { id: "pole_q2", x: 328, y: 1018, tilt: 0.07 },
  { id: "pole_e1", x: 1584, y: 382, tilt: -0.06 },
  { id: "pole_e2", x: 1584, y: 518, tilt: 0.05 },
  { id: "pole_e3", x: 1584, y: 696, tilt: -0.04 },
];

const REVELLER_OFFSETS: ReadonlyArray<{ dx: number; dy: number; phase: number; cloak: string }> = [
  { dx: -26, dy: -18, phase: 0.4, cloak: "#3B1E2B" },
  { dx: 24, dy: -22, phase: 1.7, cloak: "#2A1B27" },
  { dx: -34, dy: 16, phase: 2.9, cloak: "#472130" },
  { dx: 18, dy: 24, phase: 4.1, cloak: "#241925" },
  { dx: 4, dy: -36, phase: 5.2, cloak: "#522836" },
];

function isCanvas2dContext(value: unknown): value is CanvasRenderingContext2D {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as CanvasRenderingContext2D).createRadialGradient === "function" &&
    typeof (value as CanvasRenderingContext2D).setLineDash === "function"
  );
}

function drawLagoonWater(ctx: CanvasRenderingContext2D, t: number): void {
  for (const strip of CANAL_STRIPS) {
    // Deep lagoon slate body with dark masonry curb shadow
    const waterGrad = ctx.createLinearGradient(strip.x, strip.y, strip.x, strip.y + strip.h);
    waterGrad.addColorStop(0, "rgba(16, 23, 28, 0.88)");
    waterGrad.addColorStop(0.5, "rgba(29, 42, 48, 0.82)");
    waterGrad.addColorStop(1, "rgba(13, 18, 22, 0.92)");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(strip.x, strip.y, strip.w, strip.h);

    // Subtle stone canal coping highlights
    ctx.strokeStyle = "rgba(212, 175, 90, 0.24)";
    ctx.lineWidth = 1.25;
    ctx.strokeRect(strip.x + 0.5, strip.y + 0.5, strip.w - 1, strip.h - 1);

    // Animated gilt-gold & ivory water shimmer ripples clipped inside strip
    ctx.save();
    ctx.beginPath();
    ctx.rect(strip.x + 2, strip.y + 2, strip.w - 4, strip.h - 4);
    ctx.clip();

    const rippleCount = Math.max(4, Math.floor((strip.w + strip.h) / 38));
    for (let i = 0; i < rippleCount; i++) {
      const seed = i * 47.3;
      const horizontal = strip.w >= strip.h;
      const drift = Math.sin(t * 1.4 + seed * 0.13) * 14;
      if (horizontal) {
        const rx = strip.x + ((seed * 13 + t * 18) % strip.w) + drift * 0.2;
        const ry = strip.y + 8 + ((seed * 7) % Math.max(8, strip.h - 16));
        const rw = 16 + (i % 4) * 9;
        const alpha = 0.16 + 0.14 * Math.sin(t * 2.6 + seed);
        ctx.strokeStyle =
          i % 3 === 0
            ? `rgba(237, 226, 200, ${alpha.toFixed(3)})`
            : `rgba(212, 175, 90, ${(alpha * 1.15).toFixed(3)})`;
        ctx.lineWidth = i % 3 === 0 ? 1.1 : 1.6;
        ctx.beginPath();
        ctx.moveTo(rx - rw * 0.5, ry);
        ctx.quadraticCurveTo(rx, ry + Math.sin(t * 2.2 + i) * 1.8, rx + rw * 0.5, ry);
        ctx.stroke();
      } else {
        const rx = strip.x + 6 + ((seed * 5) % Math.max(6, strip.w - 12));
        const ry = strip.y + ((seed * 11 + t * 14) % strip.h);
        const alpha = 0.18 + 0.14 * Math.sin(t * 2.3 + seed);
        ctx.strokeStyle = `rgba(212, 175, 90, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(rx - 6, ry);
        ctx.lineTo(rx + 6, ry + Math.sin(t * 2.0 + i) * 1.2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawTorchReflections(
  ctx: CanvasRenderingContext2D,
  state: WorldSnapshot,
  t: number,
): void {
  const lanterns = state.map?.lanterns ?? [];
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const strip of CANAL_STRIPS) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(strip.x + 1, strip.y + 1, strip.w - 2, strip.h - 2);
    ctx.clip();

    for (const lamp of lanterns) {
      const nearestX = Math.max(strip.x, Math.min(lamp.x, strip.x + strip.w));
      const nearestY = Math.max(strip.y, Math.min(lamp.y, strip.y + strip.h));
      const dist = Math.hypot(lamp.x - nearestX, lamp.y - nearestY);
      if (dist > 260) continue;

      const falloff = 1 - dist / 260;
      const shimmer = 0.8 + 0.2 * Math.sin(t * 4.8 + lamp.phase);
      const r = 34 + falloff * 52;
      const grad = ctx.createRadialGradient(nearestX, nearestY, 2, nearestX, nearestY, r);
      grad.addColorStop(0, `rgba(237, 226, 200, ${(0.26 * falloff * shimmer).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(212, 175, 90, ${(0.22 * falloff * shimmer).toFixed(3)})`);
      grad.addColorStop(1, "rgba(212, 175, 90, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(nearestX, nearestY, r * 1.1, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Thin horizontal reflection bars flickering under nearby lamps
      for (let b = 0; b < 3; b++) {
        const by = Math.min(strip.y + strip.h - 6, Math.max(strip.y + 6, nearestY + (b - 1) * 10));
        const sway = Math.sin(t * 3.9 + lamp.phase + b * 1.8) * 7;
        const bw = (18 + b * 8) * falloff * shimmer;
        ctx.strokeStyle = `rgba(212, 175, 90, ${(0.32 * falloff).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(nearestX + sway - bw, by);
        ctx.lineTo(nearestX + sway + bw, by);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawStoneBridges(ctx: CanvasRenderingContext2D, t: number): void {
  for (const br of CANAL_BRIDGES) {
    // Drop shadow over canal water under arch
    ctx.fillStyle = "rgba(8, 5, 9, 0.48)";
    ctx.fillRect(br.x - 4, br.y + 6, br.w + 8, br.h - 4);

    // Arched marble deck gradient (lighter crown at center for height illusion)
    const deck = ctx.createLinearGradient(br.x, br.y, br.x, br.y + br.h);
    deck.addColorStop(0, "rgba(62, 48, 44, 0.86)");
    deck.addColorStop(0.5, "rgba(116, 98, 82, 0.82)");
    deck.addColorStop(1, "rgba(52, 40, 38, 0.88)");
    ctx.fillStyle = deck;
    ctx.fillRect(br.x + 8, br.y + 4, br.w - 16, br.h - 8);

    // Transverse arched stone steps
    ctx.strokeStyle = "rgba(237, 226, 200, 0.16)";
    ctx.lineWidth = 1.1;
    const stepCount = 5;
    for (let s = 1; s < stepCount; s++) {
      const sy = br.y + (br.h * s) / stepCount;
      ctx.beginPath();
      ctx.moveTo(br.x + 12, sy);
      ctx.lineTo(br.x + br.w - 12, sy);
      ctx.stroke();
    }

    // Side curved stone balustrades with gilt-gold coping
    const railW = 9;
    const drawRail = (rx: number) => {
      ctx.fillStyle = "rgba(42, 27, 32, 0.94)";
      ctx.fillRect(rx, br.y, railW, br.h);
      ctx.strokeStyle = "rgba(212, 175, 90, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx + 0.5, br.y + 0.5, railW - 1, br.h - 1);

      // Baluster keystone dots
      ctx.fillStyle = "rgba(237, 226, 200, 0.52)";
      ctx.beginPath();
      ctx.arc(rx + railW / 2, br.y + br.h / 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    };
    drawRail(br.x);
    drawRail(br.x + br.w - railW);

    // Corner bridge sconce glow
    const glowPulse = 0.78 + 0.22 * Math.sin(t * 4.4 + br.x * 0.02);
    const corners = [
      { cx: br.x + 4, cy: br.y + 5 },
      { cx: br.x + br.w - 4, cy: br.y + 5 },
      { cx: br.x + 4, cy: br.y + br.h - 5 },
      { cx: br.x + br.w - 4, cy: br.y + br.h - 5 },
    ];
    for (const c of corners) {
      const g = ctx.createRadialGradient(c.cx, c.cy, 1, c.cx, c.cy, 16);
      g.addColorStop(0, `rgba(237, 226, 200, ${(0.72 * glowPulse).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(212, 175, 90, ${(0.34 * glowPulse).toFixed(3)})`);
      g.addColorStop(1, "rgba(212, 175, 90, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, 16, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawMooringPoles(ctx: CanvasRenderingContext2D): void {
  for (const pole of MOORING_POLES) {
    ctx.save();
    ctx.translate(pole.x, pole.y);
    ctx.rotate(pole.tilt);

    // Dark base shadow in water
    ctx.fillStyle = "rgba(10, 8, 12, 0.55)";
    ctx.beginPath();
    ctx.ellipse(0, 4, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Striped timber pole (pali da casada)
    ctx.fillStyle = "#5B1F2E";
    ctx.fillRect(-3.5, -24, 7, 28);
    ctx.fillStyle = "#D4AF5A";
    ctx.fillRect(-3.5, -19, 7, 5);
    ctx.fillRect(-3.5, -9, 7, 5);

    // Brass finial knob
    ctx.fillStyle = "#EDE2C8";
    ctx.beginPath();
    ctx.arc(0, -25, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCrowdBlendClusters(
  ctx: CanvasRenderingContext2D,
  state: WorldSnapshot,
  t: number,
): void {
  const clusters = state.map?.crowdClusters ?? [];
  const px = state.player.x;
  const py = state.player.y;

  for (const cc of clusters) {
    const dist = Math.hypot(px - cc.x, py - cc.y);
    const active = state.player.inCrowdBlend && dist <= cc.radius * 1.1;

    // Soft velvet-wine stealth pool
    const pool = ctx.createRadialGradient(cc.x, cc.y, 10, cc.x, cc.y, cc.radius);
    if (active) {
      pool.addColorStop(0, "rgba(212, 175, 90, 0.22)");
      pool.addColorStop(0.65, "rgba(140, 108, 163, 0.14)");
      pool.addColorStop(1, "rgba(26, 16, 20, 0)");
    } else {
      pool.addColorStop(0, "rgba(40, 23, 30, 0.28)");
      pool.addColorStop(0.7, "rgba(212, 175, 90, 0.08)");
      pool.addColorStop(1, "rgba(26, 16, 20, 0)");
    }
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(cc.x, cc.y, cc.radius, 0, Math.PI * 2);
    ctx.fill();

    // Warm rotating dashed blending ring
    ctx.save();
    ctx.translate(cc.x, cc.y);
    ctx.rotate(t * (active ? 0.36 : 0.14));
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = active ? 2.4 : 1.6;
    ctx.strokeStyle = active
      ? "rgba(237, 226, 200, 0.85)"
      : "rgba(212, 175, 90, 0.48)";
    ctx.beginPath();
    ctx.arc(0, 0, cc.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Secondary inner dotted contour when actively blending
    if (active) {
      ctx.setLineDash([3, 7]);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = "rgba(212, 175, 90, 0.72)";
      ctx.beginPath();
      ctx.arc(0, 0, cc.radius - 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Stylized masked reveller silhouettes swaying within the ring
    for (const rev of REVELLER_OFFSETS) {
      const swayX = Math.sin(t * 1.1 + rev.phase) * 3.5;
      const swayY = Math.cos(t * 0.9 + rev.phase) * 2.5;
      const rx = cc.x + rev.dx + swayX;
      const ry = cc.y + rev.dy + swayY;

      // Cloak silhouette
      ctx.fillStyle = rev.cloak;
      ctx.beginPath();
      ctx.ellipse(rx, ry + 5, 9.5, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(212, 175, 90, 0.32)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Ivory masquerade mask hint
      ctx.fillStyle = "rgba(237, 226, 200, 0.78)";
      ctx.beginPath();
      ctx.ellipse(rx, ry - 4, 5.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      // Eye slits
      ctx.fillStyle = "#1A1014";
      ctx.fillRect(rx - 3, ry - 5, 1.8, 1.2);
      ctx.fillRect(rx + 1.2, ry - 5, 1.8, 1.2);
    }

    if (active) {
      ctx.font = "600 10px Cinzel, Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(237, 226, 200, 0.92)";
      ctx.fillText("MASKED CROWD", cc.x, cc.y - cc.radius - 8);
    }
  }
}

function drawChiaroscuroGlow(
  ctx: CanvasRenderingContext2D,
  state: WorldSnapshot,
  t: number,
): void {
  const lanterns = state.map?.lanterns ?? [];
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const lamp of lanterns) {
    const flicker =
      0.92 +
      Math.sin(t * 4.4 + lamp.phase) * 0.05 +
      Math.cos(t * 8.9 + lamp.phase * 1.6) * 0.03;
    const r = lamp.radius * 0.68 * flicker;
    const grad = ctx.createRadialGradient(lamp.x, lamp.y, 4, lamp.x, lamp.y, r);
    grad.addColorStop(0, "rgba(237, 226, 200, 0.24)");
    grad.addColorStop(0.38, "rgba(212, 175, 90, 0.14)");
    grad.addColorStop(0.75, "rgba(90, 32, 46, 0.05)");
    grad.addColorStop(1, "rgba(212, 175, 90, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drifting gilt-gold candlelight motes above lagoon water
  for (let i = 0; i < 12; i++) {
    const seed = i * 83.7;
    const mx = 160 + ((seed * 17 + t * (7 + (i % 3) * 3)) % 1360);
    const my = 110 + ((seed * 29 - t * (9 + (i % 4) * 2) + 12000) % 890);
    const alpha = 0.22 + 0.22 * Math.sin(t * 2.5 + i);
    ctx.fillStyle =
      i % 2 === 0
        ? `rgba(212, 175, 90, ${alpha.toFixed(3)})`
        : `rgba(237, 226, 200, ${(alpha * 0.85).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(mx, my, i % 3 === 0 ? 1.9 : 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Isola delle Ombre (v5-masquerade) hooks:
 * - crowd-blending stealth clusters that sharply reduce Hunter sight range
 * - canal water shimmer strips, arched marble bridges, striped mooring poles,
 *   gilt-gold torchlight reflections, and rotating dashed crowd-blend rings
 */
export const v5MasqueradeHooks: VariantHooks = {
  getCrowdStealthFactor(x: number, y: number, state: WorldSnapshot): number {
    const clusters = state.map?.crowdClusters;
    if (!clusters || clusters.length === 0) return 1.0;

    let bestFactor = 1.0;
    for (const cc of clusters) {
      const dist = Math.hypot(x - cc.x, y - cc.y);
      if (dist <= cc.radius) {
        const normalized = dist / Math.max(1, cc.radius);
        const factor = 0.22 + normalized * 0.23; // 0.22 core -> 0.45 rim
        if (factor < bestFactor) bestFactor = factor;
      } else if (dist <= cc.radius * 1.18) {
        const t = (dist - cc.radius) / (cc.radius * 0.18);
        const factor = 0.45 + t * 0.55;
        if (factor < bestFactor) bestFactor = factor;
      }
    }
    return bestFactor;
  },

  renderUnderlay(ctxOrStage: unknown, state: WorldSnapshot): void {
    if (!isCanvas2dContext(ctxOrStage)) return;
    const ctx = ctxOrStage;
    const t = state.elapsedMs / 1000;

    // Ground-level lagoon canals, reflections, arched stone bridges, mooring poles, & crowd clusters sit BELOW Y-sorted sprites
    ctx.save();
    drawLagoonWater(ctx, t);
    drawTorchReflections(ctx, state, t);
    drawStoneBridges(ctx, t);
    drawMooringPoles(ctx);
    drawCrowdBlendClusters(ctx, state, t);
    ctx.restore();
  },

  renderOverlay(ctxOrStage: unknown, state: WorldSnapshot): void {
    if (!isCanvas2dContext(ctxOrStage)) return;
    const ctx = ctxOrStage;
    const t = state.elapsedMs / 1000;

    // Subtle chiaroscuro lantern bloom & drifting candlelight motes only above sprites
    ctx.save();
    drawChiaroscuroGlow(ctx, state, t);
    ctx.restore();
  },

  getMapDecorations(mapData: unknown): DecorationSpec[] {
    const map = mapData as VillageMapData | undefined;
    const decs: DecorationSpec[] = [];

    // Bridge abutment markers
    for (const br of CANAL_BRIDGES) {
      decs.push(
        {
          id: `${br.id}_pier_w`,
          kind: "bridge_pier",
          x: br.x + 6,
          y: br.y + br.h * 0.5,
          scale: 0.65,
          color: "#5C473C",
        },
        {
          id: `${br.id}_pier_e`,
          kind: "bridge_pier",
          x: br.x + br.w - 6,
          y: br.y + br.h * 0.5,
          scale: 0.65,
          color: "#5C473C",
        },
      );
    }

    // Gondola mooring pole footings
    for (const pole of MOORING_POLES) {
      decs.push({
        id: `${pole.id}_base`,
        kind: "mooring_pole",
        x: pole.x,
        y: pole.y,
        scale: 0.38,
        color: "#D4AF5A",
      });
    }

    // Masked reveller cluster anchor shadow pools
    for (const cc of map?.crowdClusters ?? []) {
      decs.push({
        id: `${cc.id}_revellers`,
        kind: "masked_cluster",
        x: cc.x,
        y: cc.y,
        scale: 0.9,
        color: "#3B1E2B",
      });
    }

    return decs;
  },
};
