import type { ThemePack } from "../schemas.js";

export const v4Atomic57Theme: ThemePack = {
  id: "v4-atomic-57",
  title: "Sundown Flats, 1957",
  subtitle: "Diner PA chatter turns a stray stowaway into desert legend.",
  settingName: "Sundown Flats",
  palette: {
    bg: "#161822",
    surface: "#222536",
    ink: "#f1e3c6",
    accent: "#e56b4e",
    fire: "#eb5e28",
    flight: "#3ea5a0",
    armour: "#c9a66b",
    invisibility: "#7d84a6",
    parchment: "#f1e3c6",
    fog: "#282c3f",
  },
  setup: {
    rendererPreset: "pixi-pulp-cel",
    verticalityTiers: 1,
    hasRaycastFog: false,
    gossipRelayMultiplier: 1.6,
    hasCrowdBlend: false,
    acousticRingScale: 1.0,
    posterFrameStyle: "pulp-comic",
    openingProps: ["OIL_LANTERN", "FLOUR_SACK_STACK"],
  },
  protagonist: {
    baseName: "Fuzz-Stowaway",
    baseVisual:
      "Tiny fluffy black antennae stowaway with glowing golden eyes, red highway dust smudges, grease-dabbed paws, and a flowing crimson pennant scarf",
    forms: {
      FIRE_BREATH: {
        name: "Ray-Beam",
        visual:
          "Stout glowing coil-filament alien with coral glass horns, scorched brass emitter snout, rising orange bulb sparks, and crimson pennant scarf",
        verb: "Fire Ray",
      },
      FLIGHT: {
        name: "Saucer Hover",
        visual:
          "Spinning tin-hubcap flyer with turquoise tailfins, glowing golden cabin eyes, twin antenna masts, humming dusk exhaust, and crimson pennant",
        verb: "Hover Dash",
      },
      ARMOUR: {
        name: "Chrome Shell",
        visual:
          "Broad riveted bumper-plate brute clad in polished car fenders, round twin headlamp eyes, heavy steel grille jaw, and crimson tail pennant",
        verb: "Chrome Ram",
      },
      INVISIBILITY: {
        name: "Static Cloak",
        visual:
          "Flickering TV-snow outline dusted in pancake flour with twin floating golden eyes, crackling antenna lines, and pale trailing scarf",
        verb: "Phase Slip",
      },
    },
  },
  npcs: {
    baker: {
      roleName: "Fry-Cook",
      dialectNote:
        "Barks in grill grease, pie crusts, flour bins, and busted coffee pots; jumps to hot sparks or missing pies.",
      biasWeights: {
        FIRE_BREATH: 1.48,
        FLIGHT: 0.88,
        ARMOUR: 0.72,
        INVISIBILITY: 1.24,
      },
      scepticism: 0.18,
    },
    child: {
      roleName: "Paperboy",
      dialectNote:
        "Breathless pulp-comic kid; watches telephone wires, striped awnings, and fast shapes above the pumps.",
      biasWeights: {
        FIRE_BREATH: 1.02,
        FLIGHT: 1.56,
        ARMOUR: 0.8,
        INVISIBILITY: 1.12,
      },
      scepticism: 0.08,
    },
    guard: {
      roleName: "Deputy",
      dialectNote:
        "Clipped walkie-talkie dispatch voice; wants hard proof from the lot before calling the county.",
      biasWeights: {
        FIRE_BREATH: 0.86,
        FLIGHT: 0.88,
        ARMOUR: 1.38,
        INVISIBILITY: 0.78,
      },
      scepticism: 0.65,
    },
    merchant: {
      roleName: "Radio Salesman",
      dialectNote:
        "Fast-talking peddler of copper aerials, glass tubes, and transistor boxes; suspects sky raiders or tin haulers.",
      biasWeights: {
        FIRE_BREATH: 0.94,
        FLIGHT: 1.34,
        ARMOUR: 1.22,
        INVISIBILITY: 1.08,
      },
      scepticism: 0.32,
    },
    blacksmith: {
      roleName: "Garage Mechanic",
      dialectNote:
        "Oil-stained wrench voice; notices bumper dents, chain hoists, lug nuts, and bright plug arcs.",
      biasWeights: {
        FIRE_BREATH: 1.22,
        FLIGHT: 0.72,
        ARMOUR: 1.58,
        INVISIBILITY: 0.72,
      },
      scepticism: 0.38,
    },
    innkeeper: {
      roleName: "Diner Waitress",
      dialectNote:
        "Snappy counter talk blasted straight over the PA speaker; spreads spooky booth tales fast.",
      biasWeights: {
        FIRE_BREATH: 0.98,
        FLIGHT: 1.02,
        ARMOUR: 0.84,
        INVISIBILITY: 1.48,
      },
      scepticism: 0.22,
    },
  },
  counters: {
    FIRE_BREATH: { id: "WATER_BUCKETS", label: "Soda Buckets" },
    FLIGHT: { id: "CAPTURE_NETS", label: "Cargo Nets" },
    ARMOUR: { id: "SLOWING_TRAPS", label: "Oil Slicks" },
    INVISIBILITY: { id: "FLOUR_CLOUDS", label: "Flour Bags" },
  },
  props: {
    OIL_LANTERN: {
      label: "Neon Tube Lamp",
      sensoryTags: ["orange_sparks", "hot_grease_smell", "cracking_glass"],
    },
    FLOUR_SACK_STACK: {
      label: "Pancake Flour Bags",
      sensoryTags: ["white_flour_cloud", "empty_footprints", "muffled_thump"],
    },
    ANVIL_HOIST: {
      label: "Engine Chain Hoist",
      sensoryTags: ["iron_clang", "heavy_chain_rattle", "rust_dust"],
    },
    FIREWORK_CRATE: {
      label: "Highway Flare Crate",
      sensoryTags: ["red_sparks", "sulfur_hiss", "burst_flash"],
    },
    CLOTH_AWNING_SPRING: {
      label: "Striped Patio Awning",
      sensoryTags: ["snapping_canvas", "upward_shadow", "loose_feathers"],
    },
    SMOKE_BRAZIER: {
      label: "Burn-Barrel Drum",
      sensoryTags: ["grey_smoke_plume", "orange_embers", "vanishing_outline"],
    },
    IRON_BARREL_RAMP: {
      label: "Steel Oil Drum",
      sensoryTags: ["ringing_metal", "rolling_barrel_crash", "scuffed_asphalt"],
    },
  },
  exits: [
    {
      id: "highway-gate",
      label: "Highway Sign Gate (Burn)",
      requiredPower: "FIRE_BREATH",
      districtId: "gate",
    },
    {
      id: "marquee-roof",
      label: "Marquee Parapet (Hover)",
      requiredPower: "FLIGHT",
      districtId: "courtyard",
    },
    {
      id: "garage-bay",
      label: "Steel Service Bay (Ram)",
      requiredPower: "ARMOUR",
      districtId: "forge",
    },
    {
      id: "motel-arch",
      label: "Neon Motel Arch (Slip)",
      requiredPower: "INVISIBILITY",
      districtId: "square",
    },
    {
      id: "service-counter",
      label: "Counter Bell Alley (Sneak)",
      requiredPower: "MUNDANE",
      districtId: "market",
    },
  ],
  styleAnchorPrompt:
    "1957 mid-century pulp comic gouache illustration, overhead 3/4 isometric Route-66 atomic desert diner courtyard at twilight under a starry desert-navy sky, crisp cel-shaded black ink lines, warm neon-coral tube sign glow, chrome counter stools, turquoise vintage gas pumps, asphalt parking lot, red-and-cream striped awnings, tall PA speaker poles, featuring a tiny fluffy black antennae alien stowaway with glowing golden eyes and flowing crimson pennant scarf in the lower center, zero text, zero letters, zero UI.",
  spritePromptPrefix:
    "Single centered game sprite matching the 1957 mid-century pulp comic gouache reference style, crisp cel-shaded black ink outline, warm neon-coral and chrome-cream rim lighting from top left, clean solid silhouette, transparent background, zero background shadow, zero text.",
  posterPromptStyle:
    "1957 mid-century pulp comic wanted poster illustration on warm aged cream newsprint stock, bold halftone Ben-Day dot shading, crisp black ink contours, neon-coral and desert-navy duotone wash with diner-turquoise accent, dramatic centered silhouette inside inked comic panel border, zero letters, zero words, zero numbers.",
  npcDialectRules:
    "Speak like startled 1957 Route-66 diner regulars crackled across PA speakers and walkie-talkies: short punchy lines naming grease, flour, sparks, glass tubes, chrome bumpers, oil drums, red dust, and asphalt.",
};
