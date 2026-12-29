import type { ThemePack } from "../schemas.js";

export const v5MasqueradeTheme: ThemePack = {
  id: "v5-masquerade",
  title: "Isola delle Ombre",
  subtitle: "Masked whispers turn a lagoon imp into bronze and flame.",
  settingName: "Isola delle Ombre",
  palette: {
    bg: "#1A1014",
    surface: "#28171E",
    ink: "#EDE2C8",
    accent: "#D4AF5A",
    fire: "#DC6330",
    flight: "#5A9FB3",
    armour: "#C4A35A",
    invisibility: "#8C6CA3",
    parchment: "#EDE2C8",
    fog: "#1D2A30",
  },
  setup: {
    rendererPreset: "pixi-chiaroscuro",
    verticalityTiers: 1,
    hasRaycastFog: false,
    gossipRelayMultiplier: 1.0,
    hasCrowdBlend: true,
    acousticRingScale: 1.0,
    posterFrameStyle: "copperplate",
    openingProps: ["OIL_LANTERN", "FLOUR_SACK_STACK"],
  },
  protagonist: {
    baseName: "Mask-Familiar",
    baseVisual:
      "Tiny fluffy black horned mask-familiar with oversized golden eyes, cracked ivory half-mask, and flowing crimson velvet ribbon scarf",
    forms: {
      FIRE_BREATH: {
        name: "Greek-Fire",
        visual:
          "Stout horned velvet familiar with brass siphon jaw, gilt lamp-flames, charred ribbon tails, and bright amber eyes",
        verb: "Greek-Fire Jet",
      },
      FLIGHT: {
        name: "Gargoyle Glide",
        visual:
          "Carved stone-winged carnival familiar with torn gold-braid capes, hooked claws, and fluttering crimson velvet ribbon",
        verb: "Bridge Glide",
      },
      ARMOUR: {
        name: "Bronze Skin",
        visual:
          "Broad cast-bronze masque brute with bell-metal shoulders, riveted visor jaw, and hammered gilt chestplates",
        verb: "Bronze Charge",
      },
      INVISIBILITY: {
        name: "Mirror Veil",
        visual:
          "Pale powdered masquerade silhouette holding a cracked glass fan, twin golden eyes, and trailing crimson ribbon",
        verb: "Veil Slip",
      },
    },
  },
  npcs: {
    baker: {
      roleName: "Almond-Cake Baker",
      dialectNote:
        "Counts honeyed almonds, warm brick ovens, flour dust, and hot tallow pans; jumps fast to fire or phantom tales.",
      biasWeights: {
        FIRE_BREATH: 1.45,
        FLIGHT: 0.9,
        ARMOUR: 0.72,
        INVISIBILITY: 1.25,
      },
      scepticism: 0.2,
    },
    child: {
      roleName: "Street Urchin",
      dialectNote:
        "Breathless short bursts; chases feathers, crimson ribbons, rooftop masks, and winged shadows over arched bridges.",
      biasWeights: {
        FIRE_BREATH: 1.0,
        FLIGHT: 1.52,
        ARMOUR: 0.85,
        INVISIBILITY: 1.15,
      },
      scepticism: 0.1,
    },
    guard: {
      roleName: "Pike Watchman",
      dialectNote:
        "Clipped quay-watch cadence; speaks of pikes, mooring chains, wet marble, and canal counts; doubts unbacked gossip.",
      biasWeights: {
        FIRE_BREATH: 0.85,
        FLIGHT: 0.9,
        ARMOUR: 1.42,
        INVISIBILITY: 0.78,
      },
      scepticism: 0.65,
    },
    merchant: {
      roleName: "Spice Gondolier",
      dialectNote:
        "Tallies saffron jars, cloves, cedar oars, brass scales, and torn velvet; blames winged thieves or iron brutes.",
      biasWeights: {
        FIRE_BREATH: 0.95,
        FLIGHT: 1.38,
        ARMOUR: 1.18,
        INVISIBILITY: 1.1,
      },
      scepticism: 0.35,
    },
    blacksmith: {
      roleName: "Mask-Bronze Smith",
      dialectNote:
        "Forge-hammer rhythm; hears cast bronze, chain hoists, bellows drafts, rivets, and furnace sparks across the alley.",
      biasWeights: {
        FIRE_BREATH: 1.25,
        FLIGHT: 0.72,
        ARMOUR: 1.55,
        INVISIBILITY: 0.7,
      },
      scepticism: 0.4,
    },
    innkeeper: {
      roleName: "Salon Host",
      dialectNote:
        "Hushed parlor gossip over glass decanters, wig powder, velvet drapes, and wax drips; passes phantom rumours fastest.",
      biasWeights: {
        FIRE_BREATH: 1.0,
        FLIGHT: 1.02,
        ARMOUR: 0.82,
        INVISIBILITY: 1.48,
      },
      scepticism: 0.25,
    },
  },
  counters: {
    FIRE_BREATH: { id: "WATER_BUCKETS", label: "Canal Buckets" },
    FLIGHT: { id: "CAPTURE_NETS", label: "Lagoon Nets" },
    ARMOUR: { id: "SLOWING_TRAPS", label: "Mooring Chains" },
    INVISIBILITY: { id: "FLOUR_CLOUDS", label: "Wig Powder" },
  },
  props: {
    OIL_LANTERN: {
      label: "Gilt Canal Lantern",
      sensoryTags: ["orange_sparks", "tallow_smell", "cracking_glass"],
    },
    FLOUR_SACK_STACK: {
      label: "Almond-Flour & Powder Bags",
      sensoryTags: ["white_flour_cloud", "empty_footprints", "muffled_thump"],
    },
    ANVIL_HOIST: {
      label: "Bronze Bell Hoist",
      sensoryTags: ["iron_clang", "heavy_chain_rattle", "plaster_dust"],
    },
    FIREWORK_CRATE: {
      label: "Carnival Sparkler Crate",
      sensoryTags: ["red_sparks", "sulfur_hiss", "burst_flash"],
    },
    CLOTH_AWNING_SPRING: {
      label: "Velvet Canopy",
      sensoryTags: ["snapping_canvas", "upward_shadow", "loose_feathers"],
    },
    SMOKE_BRAZIER: {
      label: "Tar Canal Brazier",
      sensoryTags: ["grey_smoke_plume", "orange_embers", "vanishing_outline"],
    },
    IRON_BARREL_RAMP: {
      label: "Banded Spice Cask",
      sensoryTags: ["ringing_metal", "rolling_barrel_crash", "scuffed_marble"],
    },
  },
  exits: [
    {
      id: "velvet-gate",
      label: "Velvet Gate (Burn)",
      requiredPower: "FIRE_BREATH",
      districtId: "gate",
    },
    {
      id: "canal-arch",
      label: "Canal Bridge Arch (Fly)",
      requiredPower: "FLIGHT",
      districtId: "courtyard",
    },
    {
      id: "bronze-door",
      label: "Foundry Door (Ram)",
      requiredPower: "ARMOUR",
      districtId: "forge",
    },
    {
      id: "mirror-arch",
      label: "Mirror Arch (Slip)",
      requiredPower: "INVISIBILITY",
      districtId: "square",
    },
    {
      id: "canal-bell-quay",
      label: "Canal-Bell Quay (Sneak)",
      requiredPower: "MUNDANE",
      districtId: "market",
    },
  ],
  styleAnchorPrompt:
    "Chiaroscuro oil-painted Venetian Carnival courtyard and arched stone canal bridge at midnight, warm gilt-gold torchlight reflecting on dark lagoon slate water, baroque ivory masks and velvet-wine cloaks, wet marble flagstones, striped gondola mooring poles, tiny fluffy black horned mask-familiar with oversized golden eyes and flowing crimson velvet ribbon scarf in the center, rich brushwork, deep wine shadows, zero text, zero letters, zero UI.",
  spritePromptPrefix:
    "Single centered oil-painted chiaroscuro sprite matching the Venetian Carnival reference, gilt-gold candle rim light from upper left, rich velvet-wine shadow depth, crisp dark contour, zero background shadow, zero text.",
  posterPromptStyle:
    "18th-century copperplate etching WANTED broadsheet printed on warm candle-ivory rag paper, fine burin crosshatching in soot-wine ink, single gilt-gold accent wash, ornate baroque etched border, centered silhouette, zero letters, zero words.",
  npcDialectRules:
    "Speak like startled Venetian Carnival folk in Isola delle Ombre: short earthy lines mentioning tallow, soot, almond flour, sparks, feathers, bronze bells, wet marble, wig powder, oars, and velvet.",
};
