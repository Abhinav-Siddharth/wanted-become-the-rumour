import {
  DEFAULT_DISTRICT_PROP_SOCKETS,
  OPENING_PROP_SOCKETS,
  type NpcId,
  type PatrolPreset,
  type ProceduralVillageSeed,
  type PropId,
  type ThemePack,
} from "@wanted/shared";
import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type CounterRackState,
  type DifficultyId,
  type DistrictZone,
  type ExitState,
  type HunterArchetype,
  type MapPropState,
  type SceneId,
  type VillageMapData,
  type WallRect,
} from "./types.js";

export interface HunterSpawnSpec {
  id: string;
  archetype: HunterArchetype;
  x: number;
  y: number;
  waypoints: Array<{ x: number; y: number }>;
}

export interface PatrolRoute {
  points: Array<{ x: number; y: number }>;
  speed: number;
  sightRange: number;
  sightHalfAngleRad: number;
  districtId: DistrictZone["id"];
}

export const DISTRICTS: DistrictZone[] = [
  {
    id: "courtyard",
    label: "Bakery Square",
    x: 60,
    y: 60,
    w: 780,
    h: 530,
    ambientHex: "#2e241b",
  },
  {
    id: "square",
    label: "Watchtower Walk",
    x: 60,
    y: 60,
    w: 240,
    h: 530,
    ambientHex: "#27211d",
  },
  {
    id: "market",
    label: "Market Cross",
    x: 60,
    y: 590,
    w: 780,
    h: 470,
    ambientHex: "#291f1a",
  },
  {
    id: "forge",
    label: "Forge Alley",
    x: 840,
    y: 590,
    w: 780,
    h: 470,
    ambientHex: "#2d1d16",
  },
  {
    id: "gate",
    label: "Gatehouse Ramparts",
    x: 840,
    y: 60,
    w: 780,
    h: 530,
    ambientHex: "#232124",
  },
];

// World coordinates (1m = 42px). Total playable interior inside perimeter walls.
export const BASE_WALLS: WallRect[] = [
  // Outer perimeter (leaving exit openings)
  { id: "perim_n_left", x: 0, y: 0, w: 400, h: 62, kind: "stone", blocksSight: true },
  { id: "perim_n_right", x: 525, y: 0, w: 1155, h: 62, kind: "stone", blocksSight: true },
  { id: "perim_n_belfry", x: 400, y: 0, w: 125, h: 56, kind: "low_hedge", blocksSight: false, blocksFlight: false, label: "Belfry Parapet" },
  { id: "perim_s_left", x: 0, y: 1058, w: 195, h: 62, kind: "stone", blocksSight: true },
  { id: "perim_s_right", x: 305, y: 1058, w: 1375, h: 62, kind: "stone", blocksSight: true },
  { id: "perim_w_top", x: 0, y: 0, w: 62, h: 195, kind: "stone", blocksSight: true },
  { id: "perim_w_bot", x: 0, y: 315, w: 62, h: 805, kind: "stone", blocksSight: true },
  { id: "perim_e_top", x: 1618, y: 0, w: 62, h: 205, kind: "stone", blocksSight: true },
  { id: "perim_e_mid", x: 1618, y: 315, w: 62, h: 445, kind: "stone", blocksSight: true },
  { id: "perim_e_bot", x: 1618, y: 870, w: 62, h: 250, kind: "stone", blocksSight: true },

  // Opening hay-cart alcove shelter (blocks sight from south, soft low cover)
  { id: "hay_cart_shelter", x: 358, y: 500, w: 104, h: 42, kind: "cart", blocksSight: true, blocksFlight: false, label: "Hay Cart" },

  // Bakery gable (top-left of courtyard)
  { id: "bakery_house", x: 130, y: 100, w: 200, h: 98, kind: "timber", blocksSight: true },

  // Inn gable (dividing courtyard & gatehouse with wide central archway)
  { id: "inn_wall_top", x: 806, y: 62, w: 54, h: 198, kind: "timber", blocksSight: true },
  { id: "inn_wall_mid", x: 806, y: 425, w: 54, h: 165, kind: "timber", blocksSight: true },

  // Central Market divider (wide doorway north-south at x: 420..560)
  { id: "market_wall_l", x: 170, y: 584, w: 225, h: 40, kind: "roof", blocksSight: true },
  { id: "market_wall_r", x: 585, y: 584, w: 255, h: 40, kind: "roof", blocksSight: true },

  // Gatehouse <-> Forge divider (wide doorway at x: 1120..1285)
  { id: "forge_wall_l", x: 840, y: 584, w: 265, h: 40, kind: "stone", blocksSight: true },
  { id: "forge_wall_r", x: 1295, y: 584, w: 205, h: 40, kind: "stone", blocksSight: true },

  // Market stalls & Forge pillars for rich stealth sightlines
  { id: "market_stall_1", x: 245, y: 745, w: 125, h: 52, kind: "timber", blocksSight: true },
  { id: "market_stall_2", x: 545, y: 800, w: 120, h: 50, kind: "timber", blocksSight: true },
  { id: "market_well", x: 425, y: 830, w: 60, h: 56, kind: "low_hedge", blocksSight: false, blocksFlight: false },

  { id: "forge_furnace", x: 1005, y: 775, w: 126, h: 86, kind: "stone", blocksSight: true },
  { id: "forge_bench", x: 1280, y: 865, w: 115, h: 48, kind: "timber", blocksSight: true },

  { id: "guard_barracks", x: 1190, y: 125, w: 215, h: 108, kind: "stone", blocksSight: true },
  { id: "gate_pillar_a", x: 1140, y: 405, w: 46, h: 46, kind: "stone", blocksSight: true },
  { id: "gate_pillar_b", x: 1350, y: 405, w: 46, h: 46, kind: "stone", blocksSight: true },
];

export const PROP_SOCKET_LAYOUT: Array<{
  socketId: (typeof DEFAULT_DISTRICT_PROP_SOCKETS)[number];
  x: number;
  y: number;
  districtId: DistrictZone["id"];
  defaultPropId: PropId;
  isOpeningProp: boolean;
}> = [
  // Opening 45s courtyard sockets (< 4m = 168px from spawn (410, 455))
  { socketId: "courtyard_lantern_socket", x: 492, y: 408, districtId: "courtyard", defaultPropId: "OIL_LANTERN", isOpeningProp: true },
  { socketId: "courtyard_flour_socket", x: 326, y: 404, districtId: "courtyard", defaultPropId: "FLOUR_SACK_STACK", isOpeningProp: true },
  { socketId: "courtyard_awning_socket", x: 642, y: 210, districtId: "courtyard", defaultPropId: "CLOTH_AWNING_SPRING", isOpeningProp: false },

  // Market Cross
  { socketId: "market_firework_socket", x: 205, y: 855, districtId: "market", defaultPropId: "FIREWORK_CRATE", isOpeningProp: false },
  { socketId: "market_brazier_socket", x: 500, y: 710, districtId: "market", defaultPropId: "SMOKE_BRAZIER", isOpeningProp: false },
  { socketId: "market_barrel_socket", x: 705, y: 865, districtId: "market", defaultPropId: "IRON_BARREL_RAMP", isOpeningProp: false },

  // Forge Alley
  { socketId: "forge_anvil_socket", x: 1185, y: 745, districtId: "forge", defaultPropId: "ANVIL_HOIST", isOpeningProp: false },
  { socketId: "forge_brazier_socket", x: 935, y: 745, districtId: "forge", defaultPropId: "SMOKE_BRAZIER", isOpeningProp: false },
  { socketId: "forge_barrel_socket", x: 1410, y: 755, districtId: "forge", defaultPropId: "IRON_BARREL_RAMP", isOpeningProp: false },

  // Gatehouse Ramparts
  { socketId: "gate_lantern_socket", x: 990, y: 430, districtId: "gate", defaultPropId: "OIL_LANTERN", isOpeningProp: false },
  { socketId: "gate_flour_socket", x: 1245, y: 440, districtId: "gate", defaultPropId: "FLOUR_SACK_STACK", isOpeningProp: false },
  { socketId: "gate_anvil_socket", x: 1445, y: 365, districtId: "gate", defaultPropId: "ANVIL_HOIST", isOpeningProp: false },

  // Watchtower / Bakery Square flanks
  { socketId: "square_awning_socket", x: 175, y: 345, districtId: "square", defaultPropId: "CLOTH_AWNING_SPRING", isOpeningProp: false },
  { socketId: "square_firework_socket", x: 145, y: 495, districtId: "square", defaultPropId: "FIREWORK_CRATE", isOpeningProp: false },
  { socketId: "square_brazier_socket", x: 245, y: 248, districtId: "square", defaultPropId: "SMOKE_BRAZIER", isOpeningProp: false },

  // Connecting alleys
  { socketId: "alley_lantern_socket", x: 740, y: 495, districtId: "courtyard", defaultPropId: "OIL_LANTERN", isOpeningProp: false },
  { socketId: "alley_flour_socket", x: 905, y: 890, districtId: "forge", defaultPropId: "FLOUR_SACK_STACK", isOpeningProp: false },
  { socketId: "alley_barrel_socket", x: 380, y: 955, districtId: "market", defaultPropId: "IRON_BARREL_RAMP", isOpeningProp: false },
];

export const EXIT_POSITIONS: Record<
  string,
  { x: number; y: number; w: number; h: number }
> = {
  // v1 + fallback slot matching by index when theme exit IDs differ
  "briar-gate": { x: 1580, y: 215, w: 62, h: 92 },
  "belfry-wall": { x: 405, y: 26, w: 112, h: 52 },
  portcullis: { x: 1580, y: 768, w: 62, h: 94 },
  "watch-arch": { x: 26, y: 205, w: 58, h: 98 },
  "bell-alley": { x: 200, y: 1030, w: 98, h: 56 },
};

const EXIT_SLOT_FALLBACKS: Array<{ x: number; y: number; w: number; h: number }> = [
  { x: 1580, y: 215, w: 62, h: 92 },
  { x: 405, y: 26, w: 112, h: 52 },
  { x: 1580, y: 768, w: 62, h: 94 },
  { x: 26, y: 205, w: 58, h: 98 },
  { x: 200, y: 1030, w: 98, h: 56 },
];

export const NPC_PATROL_ROUTES: Record<NpcId, PatrolRoute> = {
  // Baker, merchant, and child cross paths in Bakery Square within 8-12s!
  baker: {
    districtId: "courtyard",
    speed: 44,
    sightRange: 235,
    sightHalfAngleRad: 0.72,
    points: [
      { x: 255, y: 315 },
      { x: 445, y: 350 },
      { x: 565, y: 350 },
      { x: 675, y: 285 },
      { x: 425, y: 265 },
    ],
  },
  child: {
    districtId: "courtyard",
    speed: 52,
    sightRange: 225,
    sightHalfAngleRad: 0.85,
    points: [
      { x: 515, y: 180 },
      { x: 515, y: 345 },
      { x: 410, y: 375 },
      { x: 350, y: 270 },
      { x: 590, y: 220 },
    ],
  },
  merchant: {
    districtId: "courtyard",
    speed: 38,
    sightRange: 230,
    sightHalfAngleRad: 0.7,
    points: [
      { x: 755, y: 365 },
      { x: 565, y: 365 },
      { x: 470, y: 340 },
      { x: 495, y: 690 },
      { x: 710, y: 720 },
      { x: 745, y: 495 },
    ],
  },
  guard: {
    districtId: "gate",
    speed: 46,
    sightRange: 265,
    sightHalfAngleRad: 0.65,
    points: [
      { x: 1020, y: 340 },
      { x: 1295, y: 335 },
      { x: 1470, y: 260 },
      { x: 1455, y: 485 },
      { x: 960, y: 495 },
    ],
  },
  blacksmith: {
    districtId: "forge",
    speed: 36,
    sightRange: 220,
    sightHalfAngleRad: 0.72,
    points: [
      { x: 1185, y: 685 },
      { x: 1360, y: 705 },
      { x: 1405, y: 905 },
      { x: 1140, y: 920 },
      { x: 925, y: 825 },
    ],
  },
  innkeeper: {
    districtId: "market",
    speed: 40,
    sightRange: 225,
    sightHalfAngleRad: 0.76,
    points: [
      { x: 350, y: 690 },
      { x: 645, y: 705 },
      { x: 695, y: 930 },
      { x: 315, y: 945 },
      { x: 165, y: 745 },
    ],
  },
};

const PERIMETER_WALLS: WallRect[] = [
  { id: "perim_n_left", x: 0, y: 0, w: 400, h: 62, kind: "stone", blocksSight: true },
  { id: "perim_n_right", x: 525, y: 0, w: 1155, h: 62, kind: "stone", blocksSight: true },
  { id: "perim_n_belfry", x: 400, y: 0, w: 125, h: 56, kind: "low_hedge", blocksSight: false, blocksFlight: false, label: "Belfry Parapet" },
  { id: "perim_s_left", x: 0, y: 1058, w: 195, h: 62, kind: "stone", blocksSight: true },
  { id: "perim_s_right", x: 305, y: 1058, w: 1375, h: 62, kind: "stone", blocksSight: true },
  { id: "perim_w_top", x: 0, y: 0, w: 62, h: 195, kind: "stone", blocksSight: true },
  { id: "perim_w_bot", x: 0, y: 315, w: 62, h: 805, kind: "stone", blocksSight: true },
  { id: "perim_e_top", x: 1618, y: 0, w: 62, h: 205, kind: "stone", blocksSight: true },
  { id: "perim_e_mid", x: 1618, y: 315, w: 62, h: 445, kind: "stone", blocksSight: true },
  { id: "perim_e_bot", x: 1618, y: 870, w: 62, h: 250, kind: "stone", blocksSight: true },
];

export const SCENE_2_WALLS: WallRect[] = [
  ...PERIMETER_WALLS,
  // Opening hay-cart alcove shelter
  { id: "hay_cart_shelter", x: 358, y: 500, w: 104, h: 42, kind: "cart", blocksSight: true, blocksFlight: false, label: "Hay Cart" },
  // Key buildings
  { id: "bakery_house", x: 130, y: 100, w: 200, h: 98, kind: "timber", blocksSight: true },
  { id: "inn_wall_top", x: 806, y: 62, w: 54, h: 198, kind: "timber", blocksSight: true },
  { id: "inn_wall_mid", x: 806, y: 425, w: 54, h: 140, kind: "timber", blocksSight: true },
  { id: "guard_barracks", x: 1190, y: 125, w: 215, h: 108, kind: "stone", blocksSight: true },

  // Soot-Forge Canal (y: 572, h: 48) — clear sightlines & Flying leaps right over;
  // narrow stone bridge choke-points at x: 410..550 and x: 1120..1260
  { id: "canal_west", x: 62, y: 572, w: 348, h: 48, kind: "low_hedge", blocksSight: false, blocksFlight: false, label: "Soot Canal" },
  { id: "canal_mid", x: 550, y: 572, w: 570, h: 48, kind: "low_hedge", blocksSight: false, blocksFlight: false, label: "Soot Canal" },
  { id: "canal_east", x: 1260, y: 572, w: 358, h: 48, kind: "low_hedge", blocksSight: false, blocksFlight: false, label: "Soot Canal" },

  // Market & Forge cover blocks for tight bridge pincers
  { id: "market_stall_1", x: 245, y: 745, w: 125, h: 52, kind: "timber", blocksSight: true },
  { id: "market_stall_2", x: 545, y: 800, w: 120, h: 50, kind: "timber", blocksSight: true },
  { id: "market_cover_s2", x: 635, y: 685, w: 90, h: 42, kind: "cart", blocksSight: true, blocksFlight: false, label: "Cargo Crate" },
  { id: "market_well", x: 425, y: 830, w: 60, h: 56, kind: "low_hedge", blocksSight: false, blocksFlight: false },
  { id: "forge_furnace", x: 1005, y: 775, w: 126, h: 86, kind: "stone", blocksSight: true },
  { id: "forge_cover_s2", x: 1345, y: 650, w: 96, h: 38, kind: "stone", blocksSight: true, label: "Slag Wall" },
  { id: "forge_bench", x: 1280, y: 865, w: 115, h: 48, kind: "timber", blocksSight: true },
  { id: "gate_pillar_a", x: 1140, y: 405, w: 46, h: 46, kind: "stone", blocksSight: true },
  { id: "gate_pillar_b", x: 1350, y: 405, w: 46, h: 46, kind: "stone", blocksSight: true },
];

export const SCENE_3_WALLS: WallRect[] = [
  ...PERIMETER_WALLS,
  // Safe spawn cover & anchor buildings
  { id: "hay_cart_shelter", x: 358, y: 500, w: 104, h: 42, kind: "cart", blocksSight: true, blocksFlight: false, label: "Supply Cart" },
  { id: "bakery_house", x: 130, y: 100, w: 200, h: 98, kind: "timber", blocksSight: true },
  { id: "guard_barracks", x: 1190, y: 125, w: 215, h: 108, kind: "stone", blocksSight: true },

  // Fortified outer bailey rampart cover framing the central killing ground
  { id: "bailey_watch_plinth", x: 816, y: 476, w: 48, h: 48, kind: "stone", blocksSight: true, label: "Watchtower Base" },
  { id: "bailey_nw", x: 640, y: 340, w: 64, h: 64, kind: "stone", blocksSight: true },
  { id: "bailey_ne", x: 1010, y: 340, w: 64, h: 64, kind: "stone", blocksSight: true },
  { id: "bailey_sw", x: 635, y: 695, w: 72, h: 72, kind: "stone", blocksSight: true },
  { id: "bailey_se", x: 1005, y: 695, w: 72, h: 72, kind: "stone", blocksSight: true },
  { id: "bailey_west_wall", x: 250, y: 545, w: 145, h: 42, kind: "stone", blocksSight: true },
  { id: "bailey_east_wall", x: 1320, y: 545, w: 155, h: 42, kind: "stone", blocksSight: true },
  { id: "bailey_north_parapet", x: 790, y: 120, w: 110, h: 44, kind: "stone", blocksSight: true },
  { id: "bailey_south_parapet", x: 795, y: 925, w: 115, h: 42, kind: "stone", blocksSight: true },
  { id: "market_well", x: 425, y: 830, w: 60, h: 56, kind: "low_hedge", blocksSight: false, blocksFlight: false },
  { id: "forge_furnace_s3", x: 1280, y: 845, w: 120, h: 64, kind: "stone", blocksSight: true },
];

export function getHunterPatrolPoints(preset: PatrolPreset): Array<{ x: number; y: number }> {
  if (preset === "GATE_HEAVY") {
    return [
      { x: 1100, y: 310 },
      { x: 1445, y: 280 },
      { x: 1220, y: 495 },
      { x: 965, y: 360 },
    ];
  }
  if (preset === "MARKET_PINCER") {
    return [
      { x: 940, y: 360 },
      { x: 755, y: 690 },
      { x: 475, y: 935 },
      { x: 1180, y: 700 },
    ];
  }
  // CLOCKWISE_SWEEP
  return [
    { x: 1090, y: 320 },
    { x: 1235, y: 660 },
    { x: 950, y: 880 },
    { x: 520, y: 925 },
    { x: 705, y: 465 },
  ];
}

export function getHunterSpawnList(
  preset: PatrolPreset,
  scene: SceneId,
  difficulty: DifficultyId,
): HunterSpawnSpec[] {
  if (scene === 1) {
    const captainWaypoints = getHunterPatrolPoints(preset);
    const list: HunterSpawnSpec[] = [
      {
        id: "hunter_captain",
        archetype: "captain",
        x: captainWaypoints[0]?.x ?? 1090,
        y: captainWaypoints[0]?.y ?? 320,
        waypoints: captainWaypoints,
      },
      {
        id: "hunter_trapper",
        archetype: "trapper",
        x: 1235,
        y: 690,
        waypoints: [
          { x: 1235, y: 690 },
          { x: 955, y: 895 },
          { x: 520, y: 925 },
          { x: 755, y: 690 },
        ],
      },
    ];
    if (difficulty === "nightmare") {
      list.push({
        id: "hunter_sentinel",
        archetype: "sentinel",
        x: 1445,
        y: 290,
        waypoints: [
          { x: 1445, y: 290 },
          { x: 1455, y: 495 },
          { x: 990, y: 495 },
          { x: 1085, y: 330 },
        ],
      });
    }
    return list;
  }

  if (scene === 2) {
    const captainWaypoints =
      preset === "GATE_HEAVY"
        ? [
            { x: 1090, y: 320 },
            { x: 1445, y: 290 },
            { x: 1190, y: 490 },
            { x: 965, y: 345 },
          ]
        : [
            { x: 1090, y: 320 },
            { x: 1190, y: 470 },
            { x: 1190, y: 695 },
            { x: 1200, y: 900 },
            { x: 955, y: 880 },
            { x: 485, y: 920 },
            { x: 485, y: 690 },
            { x: 485, y: 470 },
            { x: 950, y: 340 },
          ];
    const list: HunterSpawnSpec[] = [
      {
        id: "hunter_captain",
        archetype: "captain",
        x: captainWaypoints[0].x,
        y: captainWaypoints[0].y,
        waypoints: captainWaypoints,
      },
      {
        id: "hunter_trapper",
        archetype: "trapper",
        x: 1205,
        y: 700,
        waypoints: [
          { x: 1205, y: 700 },
          { x: 925, y: 885 },
          { x: 485, y: 920 },
          { x: 485, y: 690 },
        ],
      },
      {
        id: "hunter_sentinel",
        archetype: "sentinel",
        x: 1445,
        y: 305,
        waypoints: [
          { x: 1445, y: 305 },
          { x: 1455, y: 495 },
          { x: 1190, y: 490 },
          { x: 965, y: 335 },
        ],
      },
    ];
    if (difficulty === "nightmare") {
      list.push({
        id: "hunter_trapper_2",
        archetype: "trapper",
        x: 510,
        y: 930,
        waypoints: [
          { x: 510, y: 930 },
          { x: 205, y: 925 },
          { x: 205, y: 680 },
          { x: 485, y: 695 },
        ],
      });
    }
    return list;
  }

  // Scene 3: Citadel Outer Bailey
  const list: HunterSpawnSpec[] = [
    {
      id: "hunter_captain",
      archetype: "captain",
      x: 1090,
      y: 320,
      waypoints: [
        { x: 1090, y: 320 },
        { x: 1440, y: 310 },
        { x: 1440, y: 740 },
        { x: 1140, y: 890 },
        { x: 720, y: 890 },
        { x: 945, y: 500 },
      ],
    },
    {
      id: "hunter_trapper",
      archetype: "trapper",
      x: 1215,
      y: 710,
      waypoints: [
        { x: 1215, y: 710 },
        { x: 960, y: 865 },
        { x: 520, y: 905 },
        { x: 745, y: 635 },
      ],
    },
    {
      id: "hunter_sentinel",
      archetype: "sentinel",
      x: 1460,
      y: 460,
      waypoints: [
        { x: 1460, y: 460 },
        { x: 1455, y: 290 },
        { x: 1120, y: 295 },
        { x: 935, y: 355 },
        { x: 1160, y: 500 },
      ],
    },
  ];
  if (difficulty === "witch_hunt" || difficulty === "nightmare") {
    list.push({
      id: "hunter_trapper_2",
      archetype: "trapper",
      x: 530,
      y: 920,
      waypoints: [
        { x: 530, y: 920 },
        { x: 185, y: 855 },
        { x: 195, y: 665 },
        { x: 515, y: 685 },
        { x: 735, y: 835 },
      ],
    });
  }
  return list;
}

export function buildVillageMap(theme: ThemePack, scene: SceneId = 1): VillageMapData {
  const racks: CounterRackState[] = [
    {
      id: "rack_fire",
      power: "FIRE_BREATH",
      counterId: theme.counters.FIRE_BREATH.id,
      label: theme.counters.FIRE_BREATH.label,
      x: 924,
      y: 256,
      armed: false,
    },
    {
      id: "rack_flight",
      power: "FLIGHT",
      counterId: theme.counters.FLIGHT.id,
      label: theme.counters.FLIGHT.label,
      x: 992,
      y: 256,
      armed: false,
    },
    {
      id: "rack_armour",
      power: "ARMOUR",
      counterId: theme.counters.ARMOUR.id,
      label: theme.counters.ARMOUR.label,
      x: 1060,
      y: 256,
      armed: false,
    },
    {
      id: "rack_invisibility",
      power: "INVISIBILITY",
      counterId: theme.counters.INVISIBILITY.id,
      label: theme.counters.INVISIBILITY.label,
      x: 1128,
      y: 256,
      armed: false,
    },
  ];

  const exitSpecs = theme.exits.map((ex, idx) => {
    const pos = EXIT_POSITIONS[ex.id] ?? EXIT_SLOT_FALLBACKS[idx] ?? EXIT_SLOT_FALLBACKS[0];
    return {
      id: ex.id,
      districtId: ex.districtId,
      x: pos.x,
      y: pos.y,
      w: pos.w,
      h: pos.h,
    };
  });

  const walls = scene === 2 ? SCENE_2_WALLS : scene === 3 ? SCENE_3_WALLS : BASE_WALLS;

  const sceneTitle =
    scene === 1
      ? "Ward I · Whispering Bakery"
      : scene === 2
        ? "Ward II · Forge Canal"
        : "Ward III · Citadel Bailey";

  const sceneSubtitle =
    scene === 1
      ? "Startle the square, shatter the Ward Seal, and breach the outer gate."
      : scene === 2
        ? "Cross the narrow stone bridges. Shatter both seals while Hunters pincer."
        : "Evade the sweeping watchtower beam and shatter all three Citadel seals.";

  const sealSpecs =
    scene === 1
      ? [{ id: "seal_courtyard", label: "Courtyard Seal", x: 965, y: 315 }]
      : scene === 2
        ? [
            { id: "seal_market", label: "Market Seal", x: 505, y: 765 },
            { id: "seal_forge", label: "Forge Seal", x: 1215, y: 765 },
          ]
        : [
            { id: "seal_west", label: "West Rampart Seal", x: 265, y: 310 },
            { id: "seal_forge_obelisk", label: "Chain Obelisk", x: 1180, y: 765 },
            { id: "seal_east", label: "Gatehouse Seal", x: 1445, y: 330 },
          ];

  const hideoutSpecs: NonNullable<VillageMapData["hideoutSpecs"]> =
    scene === 1
      ? [
          { id: "hide_hay_cart", kind: "hay_cart", label: "Hay Cart", x: 332, y: 492 },
          { id: "hide_bakery_barrel", kind: "barrel", label: "Flour Barrel", x: 185, y: 270 },
          { id: "hide_market_stall", kind: "stall", label: "Market Tent", x: 310, y: 815 },
          { id: "hide_forge_barrel", kind: "barrel", label: "Forge Barrel", x: 1255, y: 795 },
        ]
      : scene === 2
        ? [
            { id: "hide_s2_cart", kind: "hay_cart", label: "Bridge Cart", x: 375, y: 475 },
            { id: "hide_s2_barrel_n", kind: "barrel", label: "Watch Barrel", x: 935, y: 465 },
            { id: "hide_s2_stall_s", kind: "stall", label: "Canal Stall", x: 300, y: 825 },
            { id: "hide_s2_barrel_f", kind: "barrel", label: "Quench Barrel", x: 1295, y: 810 },
          ]
        : [
            { id: "hide_s3_cart", kind: "hay_cart", label: "Supply Cart", x: 395, y: 470 },
            { id: "hide_s3_west", kind: "barrel", label: "Powder Barrel", x: 175, y: 405 },
            { id: "hide_s3_south", kind: "stall", label: "Siege Tent", x: 340, y: 805 },
            { id: "hide_s3_east", kind: "barrel", label: "Chain Barrel", x: 1315, y: 735 },
          ];

  const brassKeyPos =
    scene === 1
      ? { x: 1185, y: 245 }
      : scene === 2
        ? { x: 1410, y: 720 }
        : { x: 960, y: 880 };

  const baseLanterns = [
    { id: "l_spawn", x: 492, y: 398, radius: 225, color: theme.palette.accent, intensity: 1.0, phase: 0.2 },
    { id: "l_bakery", x: 255, y: 215, radius: 205, color: theme.palette.accent, intensity: 0.85, phase: 1.4 },
    { id: "l_bell", x: 642, y: 316, radius: 200, color: theme.palette.accent, intensity: 0.85, phase: 2.3 },
    { id: "l_arch_mid", x: 830, y: 342, radius: 220, color: theme.palette.accent, intensity: 0.95, phase: 0.8 },
    { id: "l_watch", x: 120, y: 250, radius: 175, color: theme.palette.invisibility, intensity: 0.72, phase: 3.1 },
    { id: "l_market_w", x: 255, y: 690, radius: 190, color: theme.palette.accent, intensity: 0.78, phase: 4.0 },
    { id: "l_market_c", x: 490, y: 790, radius: 210, color: theme.palette.fire, intensity: 0.82, phase: 5.1 },
    { id: "l_forge", x: 1070, y: 790, radius: 250, color: theme.palette.fire, intensity: 1.1, phase: 1.8 },
    { id: "l_forge_gate", x: 1525, y: 815, radius: 185, color: theme.palette.armour, intensity: 0.8, phase: 2.7 },
    { id: "l_gate_yard", x: 1085, y: 255, radius: 220, color: theme.palette.accent, intensity: 0.9, phase: 0.4 },
    { id: "l_gate_east", x: 1530, y: 265, radius: 195, color: theme.palette.fire, intensity: 0.85, phase: 3.8 },
    { id: "l_belfry", x: 462, y: 98, radius: 165, color: theme.palette.flight, intensity: 0.7, phase: 4.6 },
  ];

  if (scene === 2) {
    baseLanterns.push(
      { id: "l_bridge_w", x: 480, y: 596, radius: 190, color: theme.palette.accent, intensity: 0.92, phase: 1.1 },
      { id: "l_bridge_e", x: 1190, y: 596, radius: 195, color: theme.palette.fire, intensity: 0.96, phase: 2.9 },
    );
  } else if (scene === 3) {
    baseLanterns.push(
      { id: "l_bailey_center", x: 840, y: 500, radius: 245, color: theme.palette.fire, intensity: 1.0, phase: 0.6 },
    );
  }

  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    spawn: { x: 410, y: 455 },
    districts: DISTRICTS,
    walls,
    kiosks: [
      { id: "kiosk_courtyard", x: 586, y: 446, districtId: "courtyard" },
      { id: "kiosk_market", x: 465, y: 748, districtId: "market" },
      { id: "kiosk_forge", x: 1275, y: 720, districtId: "forge" },
      { id: "kiosk_gate", x: 1090, y: 446, districtId: "gate" },
    ],
    racks,
    bell: { x: 642, y: 316, districtId: "courtyard" },
    lanterns: baseLanterns,
    crowdClusters: [
      { id: "crowd_courtyard", x: 525, y: 340, radius: 74 },
      { id: "crowd_market", x: 455, y: 805, radius: 78 },
      { id: "crowd_gate", x: 1245, y: 335, radius: 68 },
    ],
    propSockets: PROP_SOCKET_LAYOUT,
    exitSpecs,
    scene,
    sceneTitle,
    sceneSubtitle,
    sealSpecs,
    hideoutSpecs,
    brassKeyPos,
    hasCanal: scene === 2,
    hasWatchtower: scene === 3,
  };
}

export function buildPropsFromSeed(
  map: VillageMapData,
  theme: ThemePack,
  seed?: ProceduralVillageSeed | null,
): MapPropState[] {
  const seedLookup = new Map<string, PropId>();
  if (seed) {
    for (const entry of seed.districtPropLoadout) {
      seedLookup.set(entry.socketId, entry.propId);
    }
  }

  // Always pin openingProps to the two dedicated courtyard sockets post-seed
  const pinnedA = theme.setup.openingProps[0] ?? "OIL_LANTERN";
  const pinnedB = theme.setup.openingProps[1] ?? "FLOUR_SACK_STACK";
  seedLookup.set(OPENING_PROP_SOCKETS[0], pinnedA);
  seedLookup.set(OPENING_PROP_SOCKETS[1], pinnedB);

  return map.propSockets.map((sock) => {
    const propId = seedLookup.get(sock.socketId) ?? sock.defaultPropId;
    const def = theme.props[propId];
    return {
      socketId: sock.socketId,
      propId,
      label: def.label,
      sensoryTags: [...def.sensoryTags],
      x: sock.x,
      y: sock.y,
      districtId: sock.districtId,
      toppled: false,
      toppledAtMs: 0,
      cooldownRemainingMs: 0,
      shakeTimer: 0,
      isOpeningProp: sock.isOpeningProp,
    };
  });
}

export function buildExits(map: VillageMapData, theme: ThemePack): ExitState[] {
  return theme.exits.map((ex, idx) => {
    const spec = map.exitSpecs[idx];
    return {
      id: ex.id,
      label: ex.label,
      requiredPower: ex.requiredPower,
      districtId: ex.districtId,
      x: spec.x,
      y: spec.y,
      w: spec.w,
      h: spec.h,
      unlocked: false,
      mundaneWindowMs: 0,
    };
  });
}

export function getDistrictAt(x: number, y: number): DistrictZone["id"] {
  if (x < 280 && y < 590) return "square";
  if (x < 840 && y < 590) return "courtyard";
  if (x < 840) return "market";
  if (y < 590) return "gate";
  return "forge";
}

export function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rect: { x: number; y: number; w: number; h: number },
): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rect: { x: number; y: number; w: number; h: number },
): boolean {
  const steps = 10;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    if (
      px >= rect.x &&
      px <= rect.x + rect.w &&
      py >= rect.y &&
      py <= rect.y + rect.h
    ) {
      return true;
    }
  }
  return false;
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  walls: WallRect[],
): boolean {
  for (const wall of walls) {
    if (!wall.blocksSight) continue;
    if (segmentIntersectsRect(x1, y1, x2, y2, wall)) {
      return false;
    }
  }
  return true;
}

export interface SolidRectObstacle {
  x: number;
  y: number;
  w: number;
  h: number;
  blocksFlight: boolean;
}

export interface SolidCircleObstacle {
  x: number;
  y: number;
  r: number;
  blocksFlight: boolean;
}

export interface ObstacleSet {
  rects: SolidRectObstacle[];
  circles: SolidCircleObstacle[];
}

const DECORATIVE_BARREL_CRATES: ReadonlyArray<[number, number, number]> = [
  [118, 222, 11],
  [350, 214, 12],
  [564, 112, 11],
  [786, 128, 12],
  [784, 540, 11],
  [888, 122, 11],
  [1140, 134, 12],
  [1440, 148, 11],
  [212, 748, 11],
  [965, 765, 12],
];

const CITADEL_TURRETS: ReadonlyArray<[number, number, number]> = [
  [150, 42, 32],
  [1480, 42, 32],
  [1626, 145, 32],
  [1626, 945, 32],
  [42, 145, 32],
];

export function collectStaticObstacles(map: VillageMapData): ObstacleSet {
  const rects: SolidRectObstacle[] = [];
  const circles: SolidCircleObstacle[] = [];

  for (const w of map.walls) {
    const isDivider = w.id.startsWith("market_wall_") || w.id.startsWith("forge_wall_");
    const isPerim = w.id.startsWith("perim_");
    const isHouse = !isDivider && !isPerim && (w.kind === "timber" || w.kind === "roof") && w.w >= 110;
    const blocksFlight = w.blocksFlight !== false;
    if (isHouse) {
      // Pad slightly for visible eave/windowbox trim so characters never clip into facades
      rects.push({ x: w.x - 4, y: w.y, w: w.w + 8, h: w.h + 3, blocksFlight });
    } else {
      rects.push({ x: w.x, y: w.y, w: w.w, h: w.h, blocksFlight });
    }
  }

  // Bakery Hearth Oven & Bread Counter (matching buildBakeryCourtyardDetails in threeMedievalRenderer.ts)
  rects.push({ x: 272, y: 191, w: 52, h: 30, blocksFlight: true });
  rects.push({ x: 140, y: 204, w: 44, h: 20, blocksFlight: false });

  // Stone Village Wells (courtyard & market)
  circles.push({ x: 642, y: 146, r: 26, blocksFlight: false });
  circles.push({ x: 455, y: 858, r: 26, blocksFlight: false });

  // Noticeboard Kiosks
  for (const k of map.kiosks) {
    rects.push({ x: k.x - 26, y: k.y - 8, w: 52, h: 16, blocksFlight: false });
  }

  // Hunter Counter Racks
  for (const r of map.racks) {
    rects.push({ x: r.x - 17, y: r.y - 8, w: 34, h: 16, blocksFlight: false });
  }

  // Courtyard Warning Bell stand
  rects.push({ x: map.bell.x - 19, y: map.bell.y - 7, w: 38, h: 14, blocksFlight: false });

  // Decorative barrels and crates
  for (const [bx, bz, br] of DECORATIVE_BARREL_CRATES) {
    circles.push({ x: bx, y: bz, r: br, blocksFlight: false });
  }

  // Street lantern poles
  for (const l of map.lanterns) {
    if (l.id === "l_bell") continue;
    circles.push({ x: l.x, y: l.y, r: 4.5, blocksFlight: false });
  }

  // Scene 3 Watchtower bastion & corner turrets
  if (map.hasWatchtower) {
    circles.push({ x: 840, y: 54, r: 44, blocksFlight: true });
    for (const [tx, tz, tr] of CITADEL_TURRETS) {
      circles.push({ x: tx, y: tz, r: tr, blocksFlight: true });
    }
  }

  return { rects, circles };
}

function pushOutCircleVsRect(
  px: number,
  py: number,
  radius: number,
  rect: SolidRectObstacle,
): { x: number; y: number; hit: boolean } {
  const closestX = Math.max(rect.x, Math.min(px, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(py, rect.y + rect.h));
  const dx = px - closestX;
  const dy = py - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { x: px, y: py, hit: false };
  }

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return {
      x: px + (dx / dist) * push,
      y: py + (dy / dist) * push,
      hit: true,
    };
  }

  // Center lies strictly inside rect: push out along minimum penetration edge
  const left = px - rect.x;
  const right = rect.x + rect.w - px;
  const top = py - rect.y;
  const bottom = rect.y + rect.h - py;
  const minEdge = Math.min(left, right, top, bottom);
  if (minEdge === left) return { x: rect.x - radius, y: py, hit: true };
  if (minEdge === right) return { x: rect.x + rect.w + radius, y: py, hit: true };
  if (minEdge === top) return { x: px, y: rect.y - radius, hit: true };
  return { x: px, y: rect.y + rect.h + radius, hit: true };
}

function pushOutCircleVsCircle(
  px: number,
  py: number,
  radius: number,
  circle: SolidCircleObstacle,
): { x: number; y: number; hit: boolean } {
  const dx = px - circle.x;
  const dy = py - circle.y;
  const minDist = radius + circle.r;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) {
    return { x: px, y: py, hit: false };
  }
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = minDist - dist;
    return {
      x: px + (dx / dist) * push,
      y: py + (dy / dist) * push,
      hit: true,
    };
  }
  return { x: circle.x + minDist, y: circle.y, hit: true };
}

export function resolveWorldCollision(
  x: number,
  y: number,
  radius: number,
  staticObs: ObstacleSet,
  dynamicObs: ObstacleSet | null,
  opts: { flying: boolean; mapW: number; mapH: number },
): { x: number; y: number; collided: boolean } {
  let px = x;
  let py = y;
  let collided = false;

  for (let iter = 0; iter < 3; iter++) {
    let anyHit = false;
    for (const r of staticObs.rects) {
      if (opts.flying && !r.blocksFlight) continue;
      const res = pushOutCircleVsRect(px, py, radius, r);
      if (res.hit) {
        px = res.x;
        py = res.y;
        anyHit = true;
        collided = true;
      }
    }
    for (const c of staticObs.circles) {
      if (opts.flying && !c.blocksFlight) continue;
      const res = pushOutCircleVsCircle(px, py, radius, c);
      if (res.hit) {
        px = res.x;
        py = res.y;
        anyHit = true;
        collided = true;
      }
    }
    if (dynamicObs) {
      for (const r of dynamicObs.rects) {
        if (opts.flying && !r.blocksFlight) continue;
        const res = pushOutCircleVsRect(px, py, radius, r);
        if (res.hit) {
          px = res.x;
          py = res.y;
          anyHit = true;
          collided = true;
        }
      }
      for (const c of dynamicObs.circles) {
        if (opts.flying && !c.blocksFlight) continue;
        const res = pushOutCircleVsCircle(px, py, radius, c);
        if (res.hit) {
          px = res.x;
          py = res.y;
          anyHit = true;
          collided = true;
        }
      }
    }

    px = Math.max(radius + 8, Math.min(opts.mapW - radius - 8, px));
    py = Math.max(radius + 8, Math.min(opts.mapH - radius - 8, py));
    if (!anyHit) break;
  }

  return { x: px, y: py, collided };
}
