import type { ThemePack } from "../schemas.js";

export const v1MedievalTheme: ThemePack = {
  id: "v1-medieval",
  title: "Oakhaven",
  subtitle: "A soot-imp turns village gossip into flesh and fire.",
  settingName: "Oakhaven",
  palette: {
    bg: "#161311",
    surface: "#241d18",
    ink: "#f2e5ce",
    accent: "#e89b3c",
    fire: "#e86428",
    flight: "#4ea8c4",
    armour: "#b89f6a",
    invisibility: "#8b72b5",
    parchment: "#e8d6b3",
    fog: "#2a221c",
  },
  setup: {
    rendererPreset: "pixi-lantern",
    verticalityTiers: 1,
    hasRaycastFog: false,
    gossipRelayMultiplier: 1.0,
    hasCrowdBlend: false,
    acousticRingScale: 1.0,
    posterFrameStyle: "woodcut-parchment",
    openingProps: ["OIL_LANTERN", "FLOUR_SACK_STACK"],
  },
  protagonist: {
    baseName: "Soot-Imp",
    baseVisual:
      "Small horned soot-imp with ragged burlap cloak, amber eyes, stubby tail, chimney dust smudges",
    forms: {
      FIRE_BREATH: {
        name: "Cinder Wyrm",
        visual:
          "Stout ember-scaled imp with glowing furnace throat, curling tallow smoke horns, charred claws",
        verb: "Breathe Fire",
      },
      FLIGHT: {
        name: "Night-Wing",
        visual:
          "Bat-winged soot creature with patched awning membrane, crooked talons, drifting ash feathers",
        verb: "Take Wing",
      },
      ARMOUR: {
        name: "Iron Golem",
        visual:
          "Broad riveted kettle-plate brute with blacksmith strap shoulders, soot-black iron helm",
        verb: "Iron Charge",
      },
      INVISIBILITY: {
        name: "Hollow Phantom",
        visual:
          "Translucent flour-dusted silhouette with floating candle-amber eyes and trailing hem",
        verb: "Fade Out",
      },
    },
  },
  npcs: {
    baker: {
      roleName: "Baker",
      dialectNote: "Talks in ovens, crusts, flour dust, and tallow smells; jumps to fire or ghost tales.",
      biasWeights: {
        FIRE_BREATH: 1.45,
        FLIGHT: 0.9,
        ARMOUR: 0.7,
        INVISIBILITY: 1.25,
      },
      scepticism: 0.2,
    },
    child: {
      roleName: "Chimney Child",
      dialectNote: "Excitable short sentences; loves rooftops, feathers, and flying shadows.",
      biasWeights: {
        FIRE_BREATH: 1.05,
        FLIGHT: 1.5,
        ARMOUR: 0.85,
        INVISIBILITY: 1.15,
      },
      scepticism: 0.1,
    },
    guard: {
      roleName: "Gate Guard",
      dialectNote: "Clipped watchman reports; distrusts rumours until concrete proof arrives.",
      biasWeights: {
        FIRE_BREATH: 0.85,
        FLIGHT: 0.9,
        ARMOUR: 1.35,
        INVISIBILITY: 0.8,
      },
      scepticism: 0.65,
    },
    merchant: {
      roleName: "Tallow Merchant",
      dialectNote: "Counts coin, brass scales, and damaged crates; blames winged thieves or iron brutes.",
      biasWeights: {
        FIRE_BREATH: 0.95,
        FLIGHT: 1.35,
        ARMOUR: 1.2,
        INVISIBILITY: 1.1,
      },
      scepticism: 0.35,
    },
    blacksmith: {
      roleName: "Blacksmith",
      dialectNote: "Heavy forge cadence; notices iron rings, chains, anvil thuds, and furnace sparks.",
      biasWeights: {
        FIRE_BREATH: 1.25,
        FLIGHT: 0.7,
        ARMOUR: 1.55,
        INVISIBILITY: 0.7,
      },
      scepticism: 0.4,
    },
    innkeeper: {
      roleName: "Innkeeper",
      dialectNote: "Warm tavern gossip voice; repeats wild tales fast and blames ghosts in the cellar.",
      biasWeights: {
        FIRE_BREATH: 1.0,
        FLIGHT: 1.0,
        ARMOUR: 0.85,
        INVISIBILITY: 1.45,
      },
      scepticism: 0.25,
    },
  },
  counters: {
    FIRE_BREATH: { id: "WATER_BUCKETS", label: "Water Buckets" },
    FLIGHT: { id: "CAPTURE_NETS", label: "Weighted Nets" },
    ARMOUR: { id: "SLOWING_TRAPS", label: "Pitch Traps" },
    INVISIBILITY: { id: "FLOUR_CLOUDS", label: "Flour Bombs" },
  },
  props: {
    OIL_LANTERN: {
      label: "Oil Lantern",
      sensoryTags: ["orange_sparks", "tallow_smell", "cracking_glass"],
    },
    FLOUR_SACK_STACK: {
      label: "Flour Sack Stack",
      sensoryTags: ["white_flour_cloud", "empty_footprints", "muffled_thump"],
    },
    ANVIL_HOIST: {
      label: "Anvil Hoist",
      sensoryTags: ["iron_clang", "heavy_chain_rattle", "stone_dust"],
    },
    FIREWORK_CRATE: {
      label: "Festival Firework Crate",
      sensoryTags: ["red_sparks", "sulfur_hiss", "burst_flash"],
    },
    CLOTH_AWNING_SPRING: {
      label: "Cloth Awning",
      sensoryTags: ["snapping_canvas", "upward_shadow", "loose_feathers"],
    },
    SMOKE_BRAZIER: {
      label: "Coal Brazier",
      sensoryTags: ["grey_smoke_plume", "orange_embers", "vanishing_outline"],
    },
    IRON_BARREL_RAMP: {
      label: "Iron Barrel Ramp",
      sensoryTags: ["ringing_metal", "rolling_barrel_crash", "scuffed_cobbles"],
    },
  },
  exits: [
    {
      id: "briar-gate",
      label: "Briar Gate (Burn)",
      requiredPower: "FIRE_BREATH",
      districtId: "gate",
    },
    {
      id: "belfry-wall",
      label: "Belfry Parapet (Fly)",
      requiredPower: "FLIGHT",
      districtId: "courtyard",
    },
    {
      id: "portcullis",
      label: "Iron Portcullis (Ram)",
      requiredPower: "ARMOUR",
      districtId: "forge",
    },
    {
      id: "watch-arch",
      label: "Watchtower Arch (Slip)",
      requiredPower: "INVISIBILITY",
      districtId: "square",
    },
    {
      id: "bell-alley",
      label: "Bell Alley Postern (Sneak)",
      requiredPower: "MUNDANE",
      districtId: "market",
    },
  ],
  styleAnchorPrompt:
    "Hand-painted medieval storybook gouache diorama, overhead 3/4 isometric village courtyard at twilight, warm candle-amber lanterns against soot-slate cobbles, crisp dark ink woodcut outlines, timber gables, flour sacks, iron racks, cohesive warm parchment highlights, zero text, zero UI.",
  spritePromptPrefix:
    "Single centered game sprite matching the reference gouache woodcut style, crisp dark ink outline, warm amber rim lighting from top left, clean solid silhouette, zero shadow on background, zero text.",
  posterPromptStyle:
    "16th-century hand-carved medieval woodcut WANTED broadsheet illustration on warm aged parchment, bold cross-hatched soot-black ink, single candle-amber accent wash, dramatic centered silhouette, zero letters, zero words.",
  npcDialectRules:
    "Speak like startled medieval villagers in Oakhaven: short earthy lines referencing tallow, soot, flour, sparks, feathers, thatch, cobbles, brass scales, and iron bolts.",
};
