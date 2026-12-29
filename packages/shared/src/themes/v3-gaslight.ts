import type { ThemePack } from "../schemas.js";

export const v3GaslightTheme: ThemePack = {
  id: "v3-gaslight",
  title: "Blackfriars Wharf",
  subtitle: "A brass-goggled soot gremlin turns dock fog into penny broadsheets.",
  settingName: "Blackfriars Wharf",
  palette: {
    bg: "#11181a",
    surface: "#1b272a",
    ink: "#eae1cc",
    accent: "#d9a441",
    fire: "#e06d2e",
    flight: "#5ba9bc",
    armour: "#b0965c",
    invisibility: "#7d74a8",
    parchment: "#e6dec8",
    fog: "#2a3b40",
  },
  setup: {
    rendererPreset: "pixi-raycast-fog",
    verticalityTiers: 1,
    hasRaycastFog: true,
    gossipRelayMultiplier: 1.0,
    hasCrowdBlend: false,
    acousticRingScale: 1.45,
    posterFrameStyle: "broadsheet",
    openingProps: ["OIL_LANTERN", "FLOUR_SACK_STACK"],
  },
  protagonist: {
    baseName: "Boiler Gremlin",
    baseVisual:
      "Tiny fluffy black horned gremlin with oversized brass goggles, glowing golden eyes, flowing crimson muffler scarf, soot smudges",
    forms: {
      FIRE_BREATH: {
        name: "Arc-Torch",
        visual:
          "Stout coal-fired gremlin with brass furnace jaws, glowing amber exhaust vents, billowing gaslight sparks, crimson muffler",
        verb: "Arc Flare",
      },
      FLIGHT: {
        name: "Aether-Jet",
        visual:
          "Clockwork-winged soot gremlin with riveted tarred canvas pinions, brass twin steam nozzles, venting coal smoke plume",
        verb: "Steam Lift",
      },
      ARMOUR: {
        name: "Boilerplate Hull",
        visual:
          "Heavy riveted iron-plate brute with diving-bell helm, bolted brass shoulder valves, furnace glow behind slit visor",
        verb: "Hull Ram",
      },
      INVISIBILITY: {
        name: "Brass-Veil",
        visual:
          "Translucent river-fog silhouette framed by faint brass goggles, drifting coal soot, pale glowing golden eyes",
        verb: "Fog Fade",
      },
    },
  },
  npcs: {
    baker: {
      roleName: "Pie Seller",
      dialectNote:
        "Warm Cockney wharf patter about suet crusts, coal ovens, dripping tallow, and soot specks on the tray.",
      biasWeights: {
        FIRE_BREATH: 1.45,
        FLIGHT: 0.9,
        ARMOUR: 0.72,
        INVISIBILITY: 1.22,
      },
      scepticism: 0.22,
    },
    child: {
      roleName: "Mudlark",
      dialectNote:
        "Quick breathless street talk about river silt, iron grates, crane booms, gull feathers, and roof shadows.",
      biasWeights: {
        FIRE_BREATH: 1.05,
        FLIGHT: 1.5,
        ARMOUR: 0.82,
        INVISIBILITY: 1.18,
      },
      scepticism: 0.08,
    },
    guard: {
      roleName: "Gas-Lamp Bobby",
      dialectNote:
        "Clipped constable ledger tone; taps his whistle, checks brass bullseye beams, and demands cold proof.",
      biasWeights: {
        FIRE_BREATH: 0.86,
        FLIGHT: 0.88,
        ARMOUR: 1.4,
        INVISIBILITY: 0.78,
      },
      scepticism: 0.66,
    },
    merchant: {
      roleName: "Spice Broker",
      dialectNote:
        "Counts pepper bales, brass dock weights, tarred canvas, and stamped bills; frets over thieving shadows.",
      biasWeights: {
        FIRE_BREATH: 0.94,
        FLIGHT: 1.32,
        ARMOUR: 1.22,
        INVISIBILITY: 1.14,
      },
      scepticism: 0.34,
    },
    blacksmith: {
      roleName: "Rivet Smith",
      dialectNote:
        "Heavy foundry cadence; measures everything by boiler plates, iron chains, red coke sparks, and loud clangs.",
      biasWeights: {
        FIRE_BREATH: 1.24,
        FLIGHT: 0.68,
        ARMOUR: 1.58,
        INVISIBILITY: 0.68,
      },
      scepticism: 0.42,
    },
    innkeeper: {
      roleName: "Dockside Publican",
      dialectNote:
        "Hushed taproom gossip over wet tankards; spreads Thames fog tales quickly across river stairs.",
      biasWeights: {
        FIRE_BREATH: 0.98,
        FLIGHT: 1.02,
        ARMOUR: 0.84,
        INVISIBILITY: 1.48,
      },
      scepticism: 0.24,
    },
  },
  counters: {
    FIRE_BREATH: { id: "WATER_BUCKETS", label: "River Buckets" },
    FLIGHT: { id: "CAPTURE_NETS", label: "Trawl Nets" },
    ARMOUR: { id: "SLOWING_TRAPS", label: "Pitch Traps" },
    INVISIBILITY: { id: "FLOUR_CLOUDS", label: "Chalk Dust" },
  },
  props: {
    OIL_LANTERN: {
      label: "Brass Gas Lamp",
      sensoryTags: ["amber_sparks", "coal_gas_hiss", "cracking_glass"],
    },
    FLOUR_SACK_STACK: {
      label: "Chalk & Spice Sacks",
      sensoryTags: ["white_chalk_dust", "empty_bootprints", "muffled_thump"],
    },
    ANVIL_HOIST: {
      label: "Steam Crane Hook",
      sensoryTags: ["iron_chain_clang", "rivet_rattle", "coal_dust_drop"],
    },
    FIREWORK_CRATE: {
      label: "River Signal Flares",
      sensoryTags: ["red_flare_sparks", "sulfur_hiss", "burst_flash"],
    },
    CLOTH_AWNING_SPRING: {
      label: "Tarred Sail Awning",
      sensoryTags: ["snapping_canvas", "upward_shadow", "gull_feathers"],
    },
    SMOKE_BRAZIER: {
      label: "Dockside Coke Brazier",
      sensoryTags: ["thick_soot_plume", "orange_coke_embers", "vanishing_outline"],
    },
    IRON_BARREL_RAMP: {
      label: "Riveted Boiler Drum",
      sensoryTags: ["ringing_metal_plate", "rolling_barrel_crash", "scuffed_cobbles"],
    },
  },
  exits: [
    {
      id: "tar-gate",
      label: "Tar Dock Gate (Burn)",
      requiredPower: "FIRE_BREATH",
      districtId: "gate",
    },
    {
      id: "crane-boom",
      label: "Steam Crane Boom (Fly)",
      requiredPower: "FLIGHT",
      districtId: "courtyard",
    },
    {
      id: "lock-door",
      label: "Iron Lock Sluice (Ram)",
      requiredPower: "ARMOUR",
      districtId: "forge",
    },
    {
      id: "fog-arch",
      label: "Customs Fog Arch (Slip)",
      requiredPower: "INVISIBILITY",
      districtId: "square",
    },
    {
      id: "bell-steps",
      label: "Fog-Bell Stairs (Sneak)",
      requiredPower: "MUNDANE",
      districtId: "market",
    },
  ],
  styleAnchorPrompt:
    "Victorian penny-dreadful etching and dark gaslight gouache style-anchor sheet, overhead 3/4 isometric dockside courtyard of Blackfriars Wharf at midnight, wet wharf cobblestones gleaming under glowing brass gas lamps cutting crisp cones through thick soot-teal Thames fog, riveted iron grates, steam pipes, stacked spice sacks, featuring a tiny fluffy black horned gremlin with oversized brass goggles, glowing golden eyes, and flowing crimson muffler scarf, cohesive newsprint parchment highlights, zero text, zero letters, zero UI.",
  spritePromptPrefix:
    "Single centered game sprite matching the reference Victorian penny-dreadful ink etching and dark gaslight gouache style, crisp cross-hatched soot-black outline, warm gas-amber brass rim light from top left, clean solid silhouette, zero shadow on background, zero text.",
  posterPromptStyle:
    "19th-century Victorian penny-dreadful broadsheet woodcut engraving on aged newsprint parchment, bold soot-black copperplate cross-hatching, single gas-amber ink wash accent, ornate riveted corner border, dramatic centered silhouette, zero letters, zero words, zero numbers.",
  npcDialectRules:
    "Speak like startled Blackfriars dockhands and tradesfolk: clipped concrete lines referencing coal soot, brass gas lamps, tallow, chalk dust, boiler rivets, iron grates, gull feathers, tarred canvas, and wet cobbles.",
};
