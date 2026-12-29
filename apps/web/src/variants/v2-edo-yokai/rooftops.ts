import type { DecorationSpec, VillageMapData } from "../../engine/types.js";

export interface RooftopZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  elevation: number;
  style: "gable" | "veranda" | "stall";
}

export const TIER_1_ELEVATION = 46;

/**
 * Single source of truth for Kurokawa's two-tier Edo rooftop vs alleyway verticality.
 * Aligns directly with the architectural structures in `engine/map.ts`.
 */
export const KUROKAWA_ROOFTOP_ZONES: RooftopZone[] = [
  { id: "bakery_eave", x: 118, y: 88, w: 224, h: 120, elevation: 52, style: "gable" },
  { id: "inn_veranda_n", x: 794, y: 56, w: 78, h: 214, elevation: 50, style: "veranda" },
  { id: "inn_veranda_s", x: 794, y: 416, w: 78, h: 182, elevation: 50, style: "veranda" },
  { id: "market_roof_l", x: 158, y: 572, w: 248, h: 64, elevation: 44, style: "veranda" },
  { id: "market_roof_r", x: 572, y: 572, w: 280, h: 64, elevation: 44, style: "veranda" },
  { id: "forge_roof_l", x: 830, y: 572, w: 284, h: 64, elevation: 44, style: "veranda" },
  { id: "forge_roof_r", x: 1284, y: 572, w: 226, h: 64, elevation: 44, style: "veranda" },
  { id: "market_deck_1", x: 236, y: 736, w: 142, h: 70, elevation: 38, style: "stall" },
  { id: "market_deck_2", x: 536, y: 790, w: 138, h: 68, elevation: 38, style: "stall" },
  { id: "barracks_roof", x: 1178, y: 112, w: 238, h: 132, elevation: 56, style: "gable" },
  { id: "courtyard_catwalk", x: 568, y: 146, w: 164, h: 48, elevation: TIER_1_ELEVATION, style: "veranda" },
];

export interface ToriiSpec {
  id: string;
  x: number;
  y: number;
  rotationY: number;
  span: number;
  height: number;
}

export const KUROKAWA_TORII_GATES: ToriiSpec[] = [
  { id: "torii_central", x: 832, y: 342, rotationY: Math.PI / 2, span: 158, height: 118 },
  { id: "torii_west", x: 96, y: 254, rotationY: Math.PI / 2, span: 116, height: 96 },
  { id: "torii_east_gate", x: 1554, y: 262, rotationY: Math.PI / 2, span: 118, height: 98 },
  { id: "torii_south_alley", x: 248, y: 978, rotationY: 0, span: 112, height: 92 },
];

export interface FestivalTreeSpec {
  id: string;
  x: number;
  y: number;
  scale: number;
}

export const KUROKAWA_SAKURA_TREES: FestivalTreeSpec[] = [
  { id: "sakura_nw", x: 388, y: 120, scale: 1.05 },
  { id: "sakura_courtyard_e", x: 758, y: 140, scale: 0.92 },
  { id: "sakura_market_w", x: 130, y: 690, scale: 1.0 },
  { id: "sakura_gate_n", x: 940, y: 122, scale: 0.95 },
  { id: "sakura_forge_se", x: 1500, y: 970, scale: 1.1 },
  { id: "sakura_market_s", x: 745, y: 985, scale: 0.9 },
];

export function getKurokawaElevationAt(x: number, y: number): 0 | 1 {
  for (const zone of KUROKAWA_ROOFTOP_ZONES) {
    if (x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h) {
      return 1;
    }
  }
  return 0;
}

export function getKurokawaRoofHeightAt(x: number, y: number): number {
  for (const zone of KUROKAWA_ROOFTOP_ZONES) {
    if (x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h) {
      return zone.elevation;
    }
  }
  return 0;
}

export function getKurokawaDecorations(mapData: unknown): DecorationSpec[] {
  const decs: DecorationSpec[] = [];

  for (const gate of KUROKAWA_TORII_GATES) {
    decs.push({
      id: gate.id,
      kind: "torii_gate",
      x: gate.x,
      y: gate.y,
      z: 0,
      scale: gate.span / 120,
      color: "#d6453a",
    });
  }

  for (const roof of KUROKAWA_ROOFTOP_ZONES) {
    decs.push({
      id: `eave_${roof.id}`,
      kind: "edo_rooftop_eave",
      x: roof.x + roof.w / 2,
      y: roof.y + roof.h / 2,
      z: roof.elevation,
      scale: Math.max(roof.w, roof.h) / 160,
      color: "#22293e",
    });
  }

  for (const tree of KUROKAWA_SAKURA_TREES) {
    decs.push({
      id: tree.id,
      kind: "sakura_lantern_tree",
      x: tree.x,
      y: tree.y,
      z: 0,
      scale: tree.scale,
      color: "#e8a0ab",
    });
  }

  const map = mapData as Partial<VillageMapData> | null | undefined;
  if (map?.lanterns) {
    for (const lamp of map.lanterns) {
      decs.push({
        id: `chochin_${lamp.id}`,
        kind: "paper_lantern",
        x: lamp.x,
        y: lamp.y,
        z: 36,
        scale: 0.9,
        color: "#efa147",
      });
    }
  }

  return decs;
}
