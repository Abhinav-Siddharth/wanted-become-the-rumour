import type {
  DecorationSpec,
  VariantHooks,
  VillageMapData,
  WallRect,
  WorldSnapshot,
} from "../../engine/types.js";

interface Point2D {
  x: number;
  y: number;
}

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface GrateSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  phase: number;
}

interface CachedGeometry {
  mapRef: VillageMapData | null;
  wallCount: number;
  segments: Segment[];
  lampPolys: Map<string, Point2D[]>;
}

const FOG_SCALE = 0.25; // 420x280 offscreen buffer for 1680x1120 world

const WHARF_GRATES: readonly GrateSpec[] = [
  { x: 432, y: 318, w: 46, h: 24, phase: 0.2 },
  { x: 642, y: 416, w: 42, h: 22, phase: 1.7 },
  { x: 356, y: 696, w: 48, h: 24, phase: 2.9 },
  { x: 960, y: 678, w: 54, h: 26, phase: 4.1 },
  { x: 1188, y: 586, w: 46, h: 24, phase: 5.0 },
  { x: 1094, y: 274, w: 44, h: 22, phase: 0.9 },
];

// Fixed-size fog bank descriptors drifting across Blackfriars Wharf
const FOG_BANKS = Array.from({ length: 16 }, (_, idx) => ({
  baseX: ((idx * 193) % 1680),
  baseY: ((idx * 137) % 1120),
  rx: 170 + (idx % 4) * 58,
  ry: 95 + (idx % 3) * 38,
  speedX: 11 + (idx % 5) * 4.5,
  driftY: 16 + (idx % 3) * 8,
  phase: idx * 1.13,
  alpha: 0.12 + (idx % 3) * 0.045,
}));

// Reusable bounded offscreen fog layer (never re-allocated per frame)
let fogCanvas: HTMLCanvasElement | null = null;
let fogCtx: CanvasRenderingContext2D | null = null;

// Single-map cached raycast segments & static gas-lamp polygons
const geometryCache: CachedGeometry = {
  mapRef: null,
  wallCount: -1,
  segments: [],
  lampPolys: new Map(),
};

function getFogSurface(worldW: number, worldH: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === "undefined") return null;
  const targetW = Math.max(64, Math.round(worldW * FOG_SCALE));
  const targetH = Math.max(64, Math.round(worldH * FOG_SCALE));
  if (!fogCanvas) {
    fogCanvas = document.createElement("canvas");
    fogCanvas.width = targetW;
    fogCanvas.height = targetH;
    fogCtx = fogCanvas.getContext("2d");
  } else if (fogCanvas.width !== targetW || fogCanvas.height !== targetH) {
    fogCanvas.width = targetW;
    fogCanvas.height = targetH;
    fogCtx = fogCanvas.getContext("2d");
  }
  if (!fogCtx) return null;
  return { canvas: fogCanvas, ctx: fogCtx };
}

function buildWallSegments(walls: WallRect[], excludePoint?: Point2D): Segment[] {
  const segs: Segment[] = [];
  for (const w of walls) {
    if (!w.blocksSight) continue;
    // Skip a wall that strictly contains a lamp mounted on its face (e.g. forge furnace)
    if (
      excludePoint &&
      excludePoint.x >= w.x &&
      excludePoint.x <= w.x + w.w &&
      excludePoint.y >= w.y &&
      excludePoint.y <= w.y + w.h
    ) {
      continue;
    }
    const x1 = w.x;
    const y1 = w.y;
    const x2 = w.x + w.w;
    const y2 = w.y + w.h;
    segs.push(
      { ax: x1, ay: y1, bx: x2, by: y1, minX: x1, maxX: x2, minY: y1, maxY: y1 },
      { ax: x2, ay: y1, bx: x2, by: y2, minX: x2, maxX: x2, minY: y1, maxY: y2 },
      { ax: x2, ay: y2, bx: x1, by: y2, minX: x1, maxX: x2, minY: y2, maxY: y2 },
      { ax: x1, ay: y2, bx: x1, by: y1, minX: x1, maxX: x1, minY: y1, maxY: y2 },
    );
  }
  return segs;
}

function castRay(
  ox: number,
  oy: number,
  angle: number,
  maxDist: number,
  segments: Segment[],
): Point2D {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let closest = maxDist;

  for (let i = 0; i < segments.length; i += 1) {
    const s = segments[i];
    // Fast AABB reject
    if (
      s.maxX < ox - closest ||
      s.minX > ox + closest ||
      s.maxY < oy - closest ||
      s.minY > oy + closest
    ) {
      continue;
    }

    const sx = s.bx - s.ax;
    const sy = s.by - s.ay;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-6) continue;

    const qpx = s.ax - ox;
    const qpy = s.ay - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    if (t < 0 || t >= closest) continue;

    const u = (qpx * dy - qpy * dx) / denom;
    if (u >= 0 && u <= 1) {
      closest = t;
    }
  }

  return { x: ox + dx * closest, y: oy + dy * closest };
}

function computeRadialVisibilityPolygon(
  ox: number,
  oy: number,
  radius: number,
  segments: Segment[],
  baseSamples = 40,
): Point2D[] {
  const angles: number[] = [];
  for (let i = 0; i < baseSamples; i += 1) {
    angles.push(-Math.PI + (i / baseSamples) * Math.PI * 2);
  }

  const rSq = radius * radius * 1.15;
  for (let i = 0; i < segments.length; i += 1) {
    const s = segments[i];
    const ddx = s.ax - ox;
    const ddy = s.ay - oy;
    if (ddx * ddx + ddy * ddy <= rSq) {
      const a = Math.atan2(ddy, ddx);
      angles.push(a - 0.004, a + 0.004);
    }
  }

  angles.sort((a, b) => a - b);
  const poly: Point2D[] = [];
  // Deduplicate near-identical angles to cap ray count smoothly
  let prev = -999;
  for (let i = 0; i < angles.length; i += 1) {
    const a = angles[i];
    if (a - prev < 0.015) continue;
    prev = a;
    poly.push(castRay(ox, oy, a, radius, segments));
  }
  return poly;
}

function computeConePolygon(
  ox: number,
  oy: number,
  dirX: number,
  dirY: number,
  halfAngleRad: number,
  range: number,
  segments: Segment[],
  rays = 24,
): Point2D[] {
  const baseAngle = Math.atan2(dirY, dirX);
  const poly: Point2D[] = [{ x: ox, y: oy }];
  for (let i = 0; i <= rays; i += 1) {
    const a = baseAngle - halfAngleRad + (i / rays) * (halfAngleRad * 2);
    poly.push(castRay(ox, oy, a, range, segments));
  }
  return poly;
}

function ensureGeometryCache(map: VillageMapData): CachedGeometry {
  if (geometryCache.mapRef !== map || geometryCache.wallCount !== map.walls.length) {
    geometryCache.mapRef = map;
    geometryCache.wallCount = map.walls.length;
    geometryCache.segments = buildWallSegments(map.walls);
    geometryCache.lampPolys.clear();
    for (const lamp of map.lanterns) {
      const lampSegs = buildWallSegments(map.walls, { x: lamp.x, y: lamp.y });
      geometryCache.lampPolys.set(
        lamp.id,
        computeRadialVisibilityPolygon(
          lamp.x,
          lamp.y,
          lamp.radius * 1.12,
          lampSegs,
          36,
        ),
      );
    }
  }
  return geometryCache;
}

function tracePolygon(ctx: CanvasRenderingContext2D, poly: Point2D[], scale = 1): void {
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x * scale, poly[0].y * scale);
  for (let i = 1; i < poly.length; i += 1) {
    ctx.lineTo(poly[i].x * scale, poly[i].y * scale);
  }
  ctx.closePath();
}

export const v3GaslightHooks: VariantHooks = {
  getAcousticRingScale(): number {
    return 1.45;
  },

  getMapDecorations(mapData: unknown): DecorationSpec[] {
    const map = mapData as VillageMapData | undefined;
    const decs: DecorationSpec[] = WHARF_GRATES.map((gr, idx) => ({
      id: `v3_grate_${idx}`,
      kind: "iron_grate",
      x: gr.x + gr.w / 2,
      y: gr.y + gr.h / 2,
      scale: 0.72,
      color: "#2a3b40",
    }));

    const lanterns = map?.lanterns ?? [];
    for (let i = 0; i < lanterns.length; i += 1) {
      const lamp = lanterns[i];
      decs.push({
        id: `v3_gas_pad_${i}`,
        kind: "brass_post",
        x: lamp.x,
        y: lamp.y,
        scale: 0.58,
        color: "#d9a441",
      });
    }
    return decs;
  },

  renderUnderlay(ctxOrStage: unknown, _state: WorldSnapshot): void {
    if (
      !ctxOrStage ||
      typeof (ctxOrStage as CanvasRenderingContext2D).createRadialGradient !== "function"
    ) {
      return;
    }
    const ctx = ctxOrStage as CanvasRenderingContext2D;

    // Cast-iron wharf steam grates & riveted cobble plates below Y-sorted sprites
    ctx.save();
    for (const gr of WHARF_GRATES) {
      ctx.fillStyle = "rgba(17, 24, 26, 0.58)";
      ctx.strokeStyle = "rgba(176, 150, 92, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(gr.x, gr.y, gr.w, gr.h, 3);
      ctx.fill();
      ctx.stroke();

      // Slotted iron bars
      ctx.strokeStyle = "rgba(42, 59, 64, 0.78)";
      ctx.lineWidth = 2;
      for (let bx = gr.x + 8; bx < gr.x + gr.w - 4; bx += 7) {
        ctx.beginPath();
        ctx.moveTo(bx, gr.y + 3);
        ctx.lineTo(bx, gr.y + gr.h - 3);
        ctx.stroke();
      }
      // Corner brass rivets
      ctx.fillStyle = "rgba(217, 164, 65, 0.65)";
      const rx1 = gr.x + 3;
      const rx2 = gr.x + gr.w - 3;
      const ry1 = gr.y + 3;
      const ry2 = gr.y + gr.h - 3;
      for (const [rx, ry] of [
        [rx1, ry1],
        [rx2, ry1],
        [rx1, ry2],
        [rx2, ry2],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  },

  renderOverlay(ctxOrStage: unknown, state: WorldSnapshot): void {
    if (
      !ctxOrStage ||
      typeof (ctxOrStage as CanvasRenderingContext2D).createRadialGradient !== "function"
    ) {
      return;
    }
    const ctx = ctxOrStage as CanvasRenderingContext2D;
    const map = state.map;
    if (!map) return;

    const t = state.elapsedMs / 1000;
    const cache = ensureGeometryCache(map);

    // 1. Drifting volumetric Thames fog surface punched by true raycast light polygons (capped <= 0.34)
    const fogSurf = getFogSurface(map.width, map.height);
    if (fogSurf) {
      const fctx = fogSurf.ctx;
      const fw = fogSurf.canvas.width;
      const fh = fogSurf.canvas.height;

      fctx.globalCompositeOperation = "source-over";
      fctx.clearRect(0, 0, fw, fh);

      // Balanced soot-teal river haze (keeps barks and silhouettes crisp, <= 0.28 base)
      fctx.fillStyle = "rgba(21, 34, 38, 0.26)";
      fctx.fillRect(0, 0, fw, fh);

      // Drifting volumetric teal fog banks (soft alpha keeps total haze <= 0.36)
      for (const bank of FOG_BANKS) {
        const bx = ((bank.baseX + t * bank.speedX) % (map.width + bank.rx * 2)) - bank.rx;
        const by = bank.baseY + Math.sin(t * 0.45 + bank.phase) * bank.driftY;
        const sx = bx * FOG_SCALE;
        const sy = by * FOG_SCALE;
        const sr = Math.max(bank.rx, bank.ry) * FOG_SCALE;
        const bankAlpha = Math.min(0.11, bank.alpha * 0.65);
        const grad = fctx.createRadialGradient(sx, sy, sr * 0.1, sx, sy, sr);
        grad.addColorStop(0, `rgba(42, 59, 64, ${bankAlpha.toFixed(3)})`);
        grad.addColorStop(0.6, `rgba(26, 40, 44, ${(bankAlpha * 0.52).toFixed(3)})`);
        grad.addColorStop(1, "rgba(26, 40, 44, 0)");
        fctx.fillStyle = grad;
        fctx.beginPath();
        fctx.arc(sx, sy, sr, 0, Math.PI * 2);
        fctx.fill();
      }

      // Carve raycast gas-lamp cones directly out of the fog layer
      fctx.globalCompositeOperation = "destination-out";
      for (const lamp of map.lanterns) {
        const poly = cache.lampPolys.get(lamp.id);
        if (!poly) continue;
        const flicker =
          0.93 +
          Math.sin(t * 4.4 + lamp.phase) * 0.045 +
          Math.cos(t * 9.3 + lamp.phase * 1.4) * 0.025;
        const r = lamp.radius * 1.12 * flicker * FOG_SCALE;
        const lx = lamp.x * FOG_SCALE;
        const ly = lamp.y * FOG_SCALE;
        const cut = fctx.createRadialGradient(lx, ly, r * 0.06, lx, ly, r);
        cut.addColorStop(0, "rgba(0,0,0,0.96)");
        cut.addColorStop(0.55, "rgba(0,0,0,0.72)");
        cut.addColorStop(1, "rgba(0,0,0,0)");

        fctx.save();
        tracePolygon(fctx, poly, FOG_SCALE);
        fctx.clip();
        fctx.fillStyle = cut;
        fctx.beginPath();
        fctx.arc(lx, ly, r, 0, Math.PI * 2);
        fctx.fill();
        fctx.restore();
      }

      // Carve live raycast bullseye searchlight for the Hunter
      const hunter = state.hunter;
      if (hunter) {
        const coneRange = hunter.sightRange * 1.12;
        const conePoly = computeConePolygon(
          hunter.x,
          hunter.y,
          hunter.facingX,
          hunter.facingY,
          hunter.sightHalfAngleRad * 1.05,
          coneRange,
          cache.segments,
          24,
        );
        fctx.save();
        tracePolygon(fctx, conePoly, FOG_SCALE);
        fctx.clip();
        const hx = hunter.x * FOG_SCALE;
        const hy = hunter.y * FOG_SCALE;
        const hGrad = fctx.createRadialGradient(hx, hy, 4, hx, hy, coneRange * FOG_SCALE);
        hGrad.addColorStop(0, "rgba(0,0,0,0.95)");
        hGrad.addColorStop(1, "rgba(0,0,0,0)");
        fctx.fillStyle = hGrad;
        fctx.beginPath();
        fctx.arc(hx, hy, coneRange * FOG_SCALE, 0, Math.PI * 2);
        fctx.fill();
        fctx.restore();
      }

      // Carve close readability halo around the player gremlin
      const px = state.player.x * FOG_SCALE;
      const py = state.player.y * FOG_SCALE;
      const pr = 185 * FOG_SCALE;
      const pCut = fctx.createRadialGradient(px, py, pr * 0.12, px, py, pr);
      pCut.addColorStop(0, "rgba(0,0,0,0.95)");
      pCut.addColorStop(0.65, "rgba(0,0,0,0.58)");
      pCut.addColorStop(1, "rgba(0,0,0,0)");
      fctx.fillStyle = pCut;
      fctx.beginPath();
      fctx.arc(px, py, pr, 0, Math.PI * 2);
      fctx.fill();

      // Carve exit fog clearings when unlocked
      for (const ex of state.exits ?? []) {
        if (!ex.unlocked) continue;
        const exx = (ex.x + ex.w / 2) * FOG_SCALE;
        const exy = (ex.y + ex.h / 2) * FOG_SCALE;
        const exr = 140 * FOG_SCALE;
        const eCut = fctx.createRadialGradient(exx, exy, 6, exx, exy, exr);
        eCut.addColorStop(0, "rgba(0,0,0,0.9)");
        eCut.addColorStop(1, "rgba(0,0,0,0)");
        fctx.fillStyle = eCut;
        fctx.beginPath();
        fctx.arc(exx, exy, exr, 0, Math.PI * 2);
        fctx.fill();
      }

      ctx.drawImage(fogSurf.canvas, 0, 0, map.width, map.height);
    }

    // 3. Additive raycast gas-amber light shafts & volumetric beam scatter
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const lamp of map.lanterns) {
      const poly = cache.lampPolys.get(lamp.id);
      if (!poly) continue;
      const flicker =
        0.92 +
        Math.sin(t * 4.4 + lamp.phase) * 0.05 +
        Math.cos(t * 9.3 + lamp.phase * 1.4) * 0.03;
      const r = lamp.radius * 0.92 * flicker;

      ctx.save();
      tracePolygon(ctx, poly, 1);
      ctx.clip();
      const grad = ctx.createRadialGradient(lamp.x, lamp.y, 4, lamp.x, lamp.y, r);
      grad.addColorStop(0, "rgba(255, 222, 146, 0.25)");
      grad.addColorStop(0.38, "rgba(217, 164, 65, 0.14)");
      grad.addColorStop(0.75, "rgba(130, 108, 52, 0.05)");
      grad.addColorStop(1, "rgba(217, 164, 65, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Tiny bright mantle core pin
      ctx.fillStyle = "rgba(255, 232, 168, 0.55)";
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hunter raycast brass bullseye cone tint
    if (state.hunter) {
      const h = state.hunter;
      const coneRange = h.sightRange * 1.12;
      const conePoly = computeConePolygon(
        h.x,
        h.y,
        h.facingX,
        h.facingY,
        h.sightHalfAngleRad * 1.05,
        coneRange,
        cache.segments,
        24,
      );
      ctx.save();
      tracePolygon(ctx, conePoly, 1);
      ctx.clip();
      const hGrad = ctx.createRadialGradient(h.x, h.y, 6, h.x, h.y, coneRange);
      if (h.mode === "chase") {
        hGrad.addColorStop(0, "rgba(224, 109, 46, 0.34)");
        hGrad.addColorStop(1, "rgba(224, 109, 46, 0)");
      } else {
        hGrad.addColorStop(0, "rgba(217, 164, 65, 0.28)");
        hGrad.addColorStop(1, "rgba(217, 164, 65, 0)");
      }
      ctx.fillStyle = hGrad;
      ctx.beginPath();
      ctx.arc(h.x, h.y, coneRange, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 4. Rising steam wisps from cast-iron wharf grates
    ctx.save();
    for (const gr of WHARF_GRATES) {
      for (let p = 0; p < 3; p += 1) {
        const cycle = (t * 0.48 + gr.phase + p * 0.33) % 1;
        const sx = gr.x + gr.w * (0.28 + p * 0.22) + cycle * 26;
        const sy = gr.y + gr.h * 0.5 - cycle * 34;
        const rad = 6 + cycle * 16;
        const a = Math.sin(cycle * Math.PI) * 0.16;
        ctx.fillStyle = `rgba(182, 206, 210, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 5. Amplified cobble/iron-grate acoustic ring brass harmonics
    const rings = state.acousticRings ?? [];
    if (rings.length > 0) {
      ctx.save();
      for (const ring of rings) {
        const outer = ring.radius * 1.18;
        const inner = Math.max(8, ring.radius * 0.72);
        ctx.strokeStyle = `rgba(217, 164, 65, ${(ring.alpha * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, outer, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(91, 169, 188, ${(ring.alpha * 0.52).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 8]);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, inner, 0, Math.PI * 2);
        ctx.stroke();

        // Cardinal brass resonance ticks
        ctx.setLineDash([]);
        ctx.strokeStyle = `rgba(234, 225, 204, ${(ring.alpha * 0.55).toFixed(3)})`;
        for (let k = 0; k < 4; k += 1) {
          const ang = k * (Math.PI / 2) + Math.PI / 4;
          ctx.beginPath();
          ctx.moveTo(ring.x + Math.cos(ang) * (ring.radius - 6), ring.y + Math.sin(ang) * (ring.radius - 6));
          ctx.lineTo(ring.x + Math.cos(ang) * (ring.radius + 7), ring.y + Math.sin(ang) * (ring.radius + 7));
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 6. Subtle diagonal river mist drizzle & floating soot specks
    ctx.save();
    ctx.strokeStyle = "rgba(182, 206, 210, 0.14)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 18; i += 1) {
      const seed = i * 97.1;
      const rx = 100 + ((seed * 17 + t * (48 + (i % 4) * 14)) % (map.width - 200));
      const ry = 60 + ((seed * 23 + t * (78 + (i % 3) * 18)) % (map.height - 120));
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + 6, ry + 11);
      ctx.stroke();
    }
    ctx.restore();
  },
};
