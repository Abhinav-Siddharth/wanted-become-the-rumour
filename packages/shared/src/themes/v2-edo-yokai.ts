import type { ThemePack } from "../schemas.js";

export const v2EdoYokaiTheme: ThemePack = {
  id: "v2-edo-yokai",
  title: "Kurokawa",
  subtitle: "A paper-talisman soot spirit turns festival gossip into myth.",
  settingName: "Kurokawa",
  palette: {
    bg: "#131622",
    surface: "#1d2233",
    ink: "#f0e6d0",
    accent: "#d6453a",
    fire: "#efa147",
    flight: "#5ab3c7",
    armour: "#b89f6d",
    invisibility: "#8e7cc3",
    parchment: "#f0e6d0",
    fog: "#20273b",
  },
  setup: {
    rendererPreset: "three-diorama",
    verticalityTiers: 2,
    hasRaycastFog: false,
    gossipRelayMultiplier: 1.0,
    hasCrowdBlend: false,
    acousticRingScale: 1.0,
    posterFrameStyle: "ukiyo-e",
    openingProps: ["OIL_LANTERN", "FLOUR_SACK_STACK"],
  },
  protagonist: {
    baseName: "Talisman Soot Spirit",
    baseVisual:
      "Tiny black soot spirit with curved horns, golden eyes, straw sandals, and flowing red paper-talisman scarf",
    forms: {
      FIRE_BREATH: {
        name: "Kitsune Foxfire",
        visual:
          "White-and-vermilion fox-masked spirit with drifting amber ember tails, soot paws, and fluttering shrine charms",
        verb: "Foxfire",
      },
      FLIGHT: {
        name: "Tengu Gale",
        visual:
          "Red-masked winged crow spirit clutching a folded bamboo fan, dark pinions, straw pom-poms, cedar ash trails",
        verb: "Tengu Leap",
      },
      ARMOUR: {
        name: "Oni Iron-Hide",
        visual:
          "Stout horned oni clad in riveted black iron lacquer plates, hemp rope sash, and studded cedar war club",
        verb: "Iron Slam",
      },
      INVISIBILITY: {
        name: "Mist-Cloak",
        visual:
          "Pale rain-shrouded spirit wrapped in torn indigo reed cloak with twin golden eyes peeking through rice flour haze",
        verb: "Mist Step",
      },
    },
  },
  npcs: {
    baker: {
      roleName: "Tofu Baker",
      dialectNote:
        "Speaks in steaming cedar trays, rice flour, bean-paste buns, and glowing lantern grease; blames foxfire or mist.",
      biasWeights: {
        FIRE_BREATH: 1.45,
        FLIGHT: 0.9,
        ARMOUR: 0.72,
        INVISIBILITY: 1.25,
      },
      scepticism: 0.2,
    },
    child: {
      roleName: "Shrine Child",
      dialectNote:
        "Breathless festival talk of curved eaves, drifting charms, crow feathers, and bouncing shadows.",
      biasWeights: {
        FIRE_BREATH: 1.05,
        FLIGHT: 1.5,
        ARMOUR: 0.85,
        INVISIBILITY: 1.15,
      },
      scepticism: 0.1,
    },
    guard: {
      roleName: "Lantern Constable",
      dialectNote:
        "Brisk night-watch phrasing; counts iron clangs, broken seals, and wet stone marks before trusting tales.",
      biasWeights: {
        FIRE_BREATH: 0.85,
        FLIGHT: 0.9,
        ARMOUR: 1.38,
        INVISIBILITY: 0.82,
      },
      scepticism: 0.65,
    },
    merchant: {
      roleName: "Silk Merchant",
      dialectNote:
        "Measures torn noren curtains, lacquer boxes, abacus beads, and missing copper coins; suspects roof-thieves.",
      biasWeights: {
        FIRE_BREATH: 0.92,
        FLIGHT: 1.35,
        ARMOUR: 1.18,
        INVISIBILITY: 1.14,
      },
      scepticism: 0.35,
    },
    blacksmith: {
      roleName: "Swordsmith",
      dialectNote:
        "Low steady anvil speech; tracks bellows heat, ringing steel, hammer dents, and charred pine.",
      biasWeights: {
        FIRE_BREATH: 1.25,
        FLIGHT: 0.72,
        ARMOUR: 1.55,
        INVISIBILITY: 0.7,
      },
      scepticism: 0.4,
    },
    innkeeper: {
      roleName: "Teahouse Keeper",
      dialectNote:
        "Hushed shoji-screen gossip voice; blames wandering spirits slipping past kettles, incense, and wet screens.",
      biasWeights: {
        FIRE_BREATH: 1.0,
        FLIGHT: 0.98,
        ARMOUR: 0.8,
        INVISIBILITY: 1.48,
      },
      scepticism: 0.25,
    },
  },
  counters: {
    FIRE_BREATH: { id: "WATER_BUCKETS", label: "Cedar Buckets" },
    FLIGHT: { id: "CAPTURE_NETS", label: "Silk Nets" },
    ARMOUR: { id: "SLOWING_TRAPS", label: "Hemp Snares" },
    INVISIBILITY: { id: "FLOUR_CLOUDS", label: "Rice Flour" },
  },
  props: {
    OIL_LANTERN: {
      label: "Chochin Paper Lantern",
      sensoryTags: ["orange_sparks", "tallow_smell", "scorched_washi"],
    },
    FLOUR_SACK_STACK: {
      label: "Rice Flour Sacks",
      sensoryTags: ["white_flour_cloud", "empty_footprints", "soft_thud"],
    },
    ANVIL_HOIST: {
      label: "Shrine Bell Hoist",
      sensoryTags: ["iron_clang", "heavy_chain_rattle", "cedar_dust"],
    },
    FIREWORK_CRATE: {
      label: "Hanabi Sparkler Box",
      sensoryTags: ["red_sparks", "sulfur_hiss", "burst_flash"],
    },
    CLOTH_AWNING_SPRING: {
      label: "Noren Cloth Curtain",
      sensoryTags: ["snapping_canvas", "upward_shadow", "loose_feathers"],
    },
    SMOKE_BRAZIER: {
      label: "Incense Brazier",
      sensoryTags: ["grey_smoke_plume", "orange_embers", "vanishing_outline"],
    },
    IRON_BARREL_RAMP: {
      label: "Iron Bath Cauldron",
      sensoryTags: ["ringing_metal", "rolling_barrel_crash", "scuffed_stone"],
    },
  },
  exits: [
    {
      id: "shrine-gate",
      label: "Washi Lantern Gate (Burn)",
      requiredPower: "FIRE_BREATH",
      districtId: "gate",
    },
    {
      id: "pagoda-eave",
      label: "Pagoda Roof Eave (Fly)",
      requiredPower: "FLIGHT",
      districtId: "courtyard",
    },
    {
      id: "dojo-beam",
      label: "Dojo Iron Gate (Ram)",
      requiredPower: "ARMOUR",
      districtId: "forge",
    },
    {
      id: "torii-mist",
      label: "Torii Mist Arch (Slip)",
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
    "Ukiyo-e woodblock print and Edo paper-cutout tabletop diorama at indigo twilight, overhead 3/4 view of Kurokawa midnight festival courtyard with two-tier dark tiled rooftops, curved eaves, glowing vermilion torii gate, swaying shoji amber paper lanterns, cedar stalls, warm washi parchment sky highlights, featuring a tiny black soot spirit with curved horns, golden eyes, and flowing red paper-talisman scarf in the lower center, crisp sumi-ink outlines, flat layered card edges, zero text, zero letters, zero UI.",
  spritePromptPrefix:
    "Single centered upright paper-cutout sprite matching the reference ukiyo-e woodblock Edo diorama style, bold sumi-ink outline, warm shoji amber rim light, flat woodblock color fills, clean silhouette, zero background shadow, zero text.",
  posterPromptStyle:
    "Vertical Edo ukiyo-e woodblock wanted broadsheet on warm aged washi parchment, bold sumi-ink linework, vermilion lacquer stamp accents, deep indigo-ink woodgrain shading, centered dramatic figure silhouette, zero letters, zero words, zero kanji.",
  npcDialectRules:
    "Speak like startled Edo festival townsfolk in Kurokawa: terse concrete lines naming tallow, soot, rice flour, sparks, crow feathers, shoji paper, cedar smoke, wet tiles, noren cloth, and iron bolts.",
};
