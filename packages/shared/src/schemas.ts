import { z } from "zod";

export const ThemeIdSchema = z.enum([
  "v1-medieval",
  "v2-edo-yokai",
  "v3-gaslight",
  "v4-atomic-57",
  "v5-masquerade",
]);
export type ThemeId = z.infer<typeof ThemeIdSchema>;

export const POWER_TYPES = [
  "FIRE_BREATH",
  "FLIGHT",
  "ARMOUR",
  "INVISIBILITY",
] as const;
export const PowerTypeSchema = z.enum(POWER_TYPES);
export type PowerType = z.infer<typeof PowerTypeSchema>;

export const MYTH_HYPOTHESES = [
  "FIRE_BREATH",
  "FLIGHT",
  "ARMOUR",
  "INVISIBILITY",
  "MUNDANE",
] as const;
export const MythHypothesisSchema = z.enum(MYTH_HYPOTHESES);
export type MythHypothesis = z.infer<typeof MythHypothesisSchema>;

export const NPC_IDS = [
  "baker",
  "child",
  "guard",
  "merchant",
  "blacksmith",
  "innkeeper",
] as const;
export const NpcIdSchema = z.enum(NPC_IDS);
export type NpcId = z.infer<typeof NpcIdSchema>;

export const HUNTER_COUNTERS = [
  "NONE",
  "WATER_BUCKETS",
  "CAPTURE_NETS",
  "SLOWING_TRAPS",
  "FLOUR_CLOUDS",
] as const;
export const HunterCounterSchema = z.enum(HUNTER_COUNTERS);
export type HunterCounter = z.infer<typeof HunterCounterSchema>;

export const PROP_IDS = [
  "OIL_LANTERN",
  "FLOUR_SACK_STACK",
  "ANVIL_HOIST",
  "FIREWORK_CRATE",
  "CLOTH_AWNING_SPRING",
  "SMOKE_BRAZIER",
  "IRON_BARREL_RAMP",
] as const;
export const PropIdSchema = z.enum(PROP_IDS);
export type PropId = z.infer<typeof PropIdSchema>;

export const OmenModifierSchema = z.enum([
  "AUTUMN_GALE",
  "LANTERN_FESTIVAL",
  "DENSE_MIST",
  "ASH_DRIZZLE",
]);
export type OmenModifier = z.infer<typeof OmenModifierSchema>;

export const PatrolPresetSchema = z.enum([
  "CLOCKWISE_SWEEP",
  "GATE_HEAVY",
  "MARKET_PINCER",
]);
export type PatrolPreset = z.infer<typeof PatrolPresetSchema>;

export const RendererPresetSchema = z.enum([
  "pixi-lantern",
  "three-diorama",
  "pixi-raycast-fog",
  "pixi-pulp-cel",
  "pixi-chiaroscuro",
]);
export type RendererPreset = z.infer<typeof RendererPresetSchema>;

export const InferenceSourceSchema = z.enum([
  "LIVE_GEMINI",
  "FALLBACK_DETERMINISTIC",
]);
export type InferenceSource = z.infer<typeof InferenceSourceSchema>;

export const GossipOutcomeSchema = z.enum([
  "ACCEPTED",
  "EXAGGERATED",
  "DISTORTED_TO_NEW_MYTH",
  "REJECTED",
]);
export type GossipOutcome = z.infer<typeof GossipOutcomeSchema>;

export const CausalityEventTypeSchema = z.enum([
  "WITNESS",
  "GOSSIP",
  "DOUBT_SPIKE",
  "MANIFEST",
  "CRACK_WARNING",
  "HUNTER_ADAPT",
]);
export type CausalityEventType = z.infer<typeof CausalityEventTypeSchema>;

export const SensoryIncidentSchema = z.strictObject({
  propSocketId: z.string().min(1).max(40),
  sensoryTags: z.array(z.string().min(1).max(28)).min(1).max(6),
  playerVelocity: z.strictObject({
    vx: z.number().finite(),
    vy: z.number().finite(),
    vz: z.number().finite().default(0),
    speed: z.number().finite().min(0),
  }),
  witnessClarity: z.number().finite().min(0).max(1),
  districtId: z.string().min(1).max(32),
  noiseRadius: z.number().finite().min(0),
  elapsedMs: z.number().finite().min(0),
  fulfilledDoubtHint: z.string().max(80).nullable().optional(),
});
export type SensoryIncident = z.infer<typeof SensoryIncidentSchema>;

export const MythAffinitiesSchema = z.strictObject({
  FIRE_BREATH: z.number().finite().min(0).max(1),
  FLIGHT: z.number().finite().min(0).max(1),
  ARMOUR: z.number().finite().min(0).max(1),
  INVISIBILITY: z.number().finite().min(0).max(1),
});
export type MythAffinities = z.infer<typeof MythAffinitiesSchema>;

export const WitnessInterpretationSchema = z.strictObject({
  npcId: NpcIdSchema,
  perceivedNarrative: z.string().min(1).max(180),
  spokenBark: z.string().min(1).max(70),
  dominantHypothesis: MythHypothesisSchema,
  conviction: z.number().finite().min(0).max(1),
  mythAffinities: MythAffinitiesSchema,
  exaggerationHook: z.string().min(1).max(90),
  urgencyToGossip: z.number().finite().min(0).max(1),
  scepticDoubtHint: z.string().max(80),
});
export type WitnessInterpretation = z.infer<typeof WitnessInterpretationSchema>;

export const GossipExchangeSchema = z.strictObject({
  speakerId: NpcIdSchema,
  listenerId: NpcIdSchema,
  speakerLine: z.string().min(1).max(75),
  listenerReply: z.string().min(1).max(75),
  outcome: GossipOutcomeSchema,
  listenerUpdatedHypothesis: MythHypothesisSchema,
  listenerUpdatedConviction: z.number().finite().min(0).max(1),
  mutatedRumourSummary: z.string().min(1).max(120),
  wantedPosterEpithet: z.string().min(1).max(42),
});
export type GossipExchange = z.infer<typeof GossipExchangeSchema>;

export const NpcRelationshipSchema = z.strictObject({
  from: NpcIdSchema,
  to: NpcIdSchema,
  trustMultiplier: z.number().finite().min(0.3).max(1.6),
  reason: z.string().min(1).max(60),
});
export type NpcRelationship = z.infer<typeof NpcRelationshipSchema>;

export const PropLoadoutEntrySchema = z.strictObject({
  socketId: z.string().min(1).max(40),
  propId: PropIdSchema,
});
export type PropLoadoutEntry = z.infer<typeof PropLoadoutEntrySchema>;

export const ProceduralVillageSeedSchema = z.strictObject({
  villageName: z.string().min(1).max(32),
  omenAtmosphericModifier: OmenModifierSchema,
  openingLoreLine: z.string().min(1).max(110),
  relationships: z.array(NpcRelationshipSchema).length(6),
  districtPropLoadout: z.array(PropLoadoutEntrySchema).min(2).max(24),
  hunterPatrolPreset: PatrolPresetSchema,
});
export type ProceduralVillageSeed = z.infer<typeof ProceduralVillageSeedSchema>;

export const CausalityEventSchema = z.strictObject({
  id: z.string().min(1).max(48),
  atMs: z.number().int().min(0),
  type: CausalityEventTypeSchema,
  actorIds: z.array(NpcIdSchema).min(1).max(6),
  sensoryTags: z.array(z.string().min(1).max(28)).max(6),
  summary: z.string().min(1).max(120),
  model: z.string().min(1).max(64),
  latencyMs: z.number().int().min(0),
  source: InferenceSourceSchema,
  hypothesisAfter: MythHypothesisSchema,
  convictionAfter: z.number().finite().min(0).max(1),
});
export type CausalityEvent = z.infer<typeof CausalityEventSchema>;

export const NpcMemorySchema = z.strictObject({
  hypothesis: MythHypothesisSchema,
  conviction: z.number().finite().min(0).max(1),
  isBeliever: z.boolean(),
  lastSummary: z.string().max(120),
  sourceChain: z.array(NpcIdSchema).max(6),
  last3Observations: z.array(z.string().max(90)).max(3),
  scepticDoubtHint: z.string().max(80),
  priorRumours: z.number().int().min(0),
});
export type NpcMemory = z.infer<typeof NpcMemorySchema>;

export const BelieverCountsSchema = z.strictObject({
  FIRE_BREATH: z.number().int().min(0).max(6),
  FLIGHT: z.number().int().min(0).max(6),
  ARMOUR: z.number().int().min(0).max(6),
  INVISIBILITY: z.number().int().min(0).max(6),
});
export type BelieverCounts = z.infer<typeof BelieverCountsSchema>;

export const NpcBeliefsMapSchema = z.strictObject({
  baker: NpcMemorySchema,
  child: NpcMemorySchema,
  guard: NpcMemorySchema,
  merchant: NpcMemorySchema,
  blacksmith: NpcMemorySchema,
  innkeeper: NpcMemorySchema,
});
export type NpcBeliefsMap = z.infer<typeof NpcBeliefsMapSchema>;

export const HunterAdaptationSchema = z.strictObject({
  equippedCounter: HunterCounterSchema,
  alertProgress: z.number().finite().min(0).max(1),
  alertStartedAtMs: z.number().int().nullable(),
  counterArmedAtMs: z.number().int().nullable(),
});
export type HunterAdaptation = z.infer<typeof HunterAdaptationSchema>;

export const BeliefStateSchema = z.strictObject({
  npcBeliefs: NpcBeliefsMapSchema,
  believerCounts: BelieverCountsSchema,
  activeTransformation: PowerTypeSchema.nullable(),
  pendingTransformation: PowerTypeSchema.nullable(),
  pendingMorphAtMs: z.number().int().nullable(),
  resonanceLockedUntilMs: z.number().int().min(0),
  hunterAdaptation: HunterAdaptationSchema,
  latestPosterEpithet: z.string().max(42),
  causalityChain: z.array(CausalityEventSchema).max(16),
});
export type BeliefState = z.infer<typeof BeliefStateSchema>;

export const RunStateSchema = z.strictObject({
  sessionId: z.string().min(8).max(64),
  themeId: ThemeIdSchema,
  createdAtMs: z.number().int().min(0),
  expiresAtMs: z.number().int().min(0),
  textCallsUsed: z.number().int().min(0),
  posterCallsUsed: z.number().int().min(0),
  seed: ProceduralVillageSeedSchema,
  belief: BeliefStateSchema,
  clockRemainingMs: z.number().int().min(0).max(600_000),
});
export type RunState = z.infer<typeof RunStateSchema>;

export const SignedEnvelopeSchema = z.strictObject({
  payload: z.string().min(1).max(30_000),
  signature: z.string().min(1).max(128),
  keyVersion: z.number().int().positive(),
});
export type SignedEnvelope = z.infer<typeof SignedEnvelopeSchema>;

export const SetupProfileSchema = z.strictObject({
  rendererPreset: RendererPresetSchema,
  verticalityTiers: z.union([z.literal(1), z.literal(2)]),
  hasRaycastFog: z.boolean(),
  gossipRelayMultiplier: z.number().finite().positive().max(3),
  hasCrowdBlend: z.boolean(),
  acousticRingScale: z.number().finite().positive().max(3),
  posterFrameStyle: z.string().min(1).max(48),
  openingProps: z.array(PropIdSchema).min(2).max(4),
});
export type SetupProfile = z.infer<typeof SetupProfileSchema>;

export const ProtagonistFormSchema = z.strictObject({
  name: z.string().min(1).max(36),
  visual: z.string().min(1).max(160),
  verb: z.string().min(1).max(32),
});

export const NpcPersonaSchema = z.strictObject({
  roleName: z.string().min(1).max(32),
  dialectNote: z.string().min(1).max(120),
  biasWeights: z.strictObject({
    FIRE_BREATH: z.number().finite().min(0.2).max(2.5),
    FLIGHT: z.number().finite().min(0.2).max(2.5),
    ARMOUR: z.number().finite().min(0.2).max(2.5),
    INVISIBILITY: z.number().finite().min(0.2).max(2.5),
  }),
  scepticism: z.number().finite().min(0).max(1),
});

export const ThemeExitSchema = z.strictObject({
  id: z.string().min(1).max(32),
  label: z.string().min(1).max(48),
  requiredPower: z.union([PowerTypeSchema, z.literal("MUNDANE")]),
  districtId: z.string().min(1).max(32),
});

export const ThemePackSchema = z.strictObject({
  id: ThemeIdSchema,
  title: z.string().min(1).max(48),
  subtitle: z.string().min(1).max(96),
  settingName: z.string().min(1).max(48),
  palette: z.strictObject({
    bg: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    surface: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    ink: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    fire: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    flight: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    armour: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    invisibility: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    parchment: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    fog: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  setup: SetupProfileSchema,
  protagonist: z.strictObject({
    baseName: z.string().min(1).max(36),
    baseVisual: z.string().min(1).max(160),
    forms: z.strictObject({
      FIRE_BREATH: ProtagonistFormSchema,
      FLIGHT: ProtagonistFormSchema,
      ARMOUR: ProtagonistFormSchema,
      INVISIBILITY: ProtagonistFormSchema,
    }),
  }),
  npcs: z.strictObject({
    baker: NpcPersonaSchema,
    child: NpcPersonaSchema,
    guard: NpcPersonaSchema,
    merchant: NpcPersonaSchema,
    blacksmith: NpcPersonaSchema,
    innkeeper: NpcPersonaSchema,
  }),
  counters: z.strictObject({
    FIRE_BREATH: z.strictObject({ id: HunterCounterSchema, label: z.string().min(1).max(36) }),
    FLIGHT: z.strictObject({ id: HunterCounterSchema, label: z.string().min(1).max(36) }),
    ARMOUR: z.strictObject({ id: HunterCounterSchema, label: z.string().min(1).max(36) }),
    INVISIBILITY: z.strictObject({ id: HunterCounterSchema, label: z.string().min(1).max(36) }),
  }),
  props: z.strictObject({
    OIL_LANTERN: z.strictObject({ label: z.string().min(1).max(36), sensoryTags: z.array(z.string().min(1).max(28)).min(1).max(6) }),
    FLOUR_SACK_STACK: z.strictObject({ label: z.string().min(1).max(36), sensoryTags: z.array(z.string().min(1).max(28)).min(1).max(6) }),
    ANVIL_HOIST: z.strictObject({ label: z.string().min(1).max(36), sensoryTags: z.array(z.string().min(1).max(28)).min(1).max(6) }),
    FIREWORK_CRATE: z.strictObject({ label: z.string().min(1).max(36), sensoryTags: z.array(z.string().min(1).max(28)).min(1).max(6) }),
    CLOTH_AWNING_SPRING: z.strictObject({ label: z.string().min(1).max(36), sensoryTags: z.array(z.string().min(1).max(28)).min(1).max(6) }),
    SMOKE_BRAZIER: z.strictObject({ label: z.string().min(1).max(36), sensoryTags: z.array(z.string().min(1).max(28)).min(1).max(6) }),
    IRON_BARREL_RAMP: z.strictObject({ label: z.string().min(1).max(36), sensoryTags: z.array(z.string().min(1).max(28)).min(1).max(6) }),
  }),
  exits: z.array(ThemeExitSchema).length(5),
  styleAnchorPrompt: z.string().min(1).max(600),
  spritePromptPrefix: z.string().min(1).max(400),
  posterPromptStyle: z.string().min(1).max(400),
  npcDialectRules: z.string().min(1).max(400),
});
export type ThemePack = z.infer<typeof ThemePackSchema>;

// Strict HTTP API request schemas
export const SeedRunRequestSchema = z.strictObject({
  themeId: ThemeIdSchema.optional(),
  nonce: z.string().min(1).max(64).optional(),
});
export type SeedRunRequest = z.infer<typeof SeedRunRequestSchema>;

export const WitnessRequestSchema = z.strictObject({
  envelope: SignedEnvelopeSchema,
  npcId: NpcIdSchema,
  incident: SensoryIncidentSchema,
  clockRemainingMs: z.number().int().min(0).max(600_000).optional(),
  playerActionInFlight: z.boolean().optional(),
});
export type WitnessRequest = z.infer<typeof WitnessRequestSchema>;

export const GossipRequestSchema = z.strictObject({
  envelope: SignedEnvelopeSchema,
  speakerId: NpcIdSchema,
  listenerId: NpcIdSchema,
  districtId: z.string().min(1).max(32).optional(),
  clockRemainingMs: z.number().int().min(0).max(600_000).optional(),
  playerActionInFlight: z.boolean().optional(),
});
export type GossipRequest = z.infer<typeof GossipRequestSchema>;

export const PosterArtRequestSchema = z.strictObject({
  envelope: SignedEnvelopeSchema,
  power: PowerTypeSchema,
  epithet: z.string().min(1).max(42),
});
export type PosterArtRequest = z.infer<typeof PosterArtRequestSchema>;

export const InferenceMetaSchema = z.strictObject({
  model: z.string().min(1).max(64),
  latencyMs: z.number().int().min(0),
  source: InferenceSourceSchema,
  barkSanitized: z.boolean().optional(),
  errorCode: z.string().max(48).optional(),
});
export type InferenceMeta = z.infer<typeof InferenceMetaSchema>;

export const OPENING_PROP_SOCKETS = [
  "courtyard_lantern_socket",
  "courtyard_flour_socket",
] as const;

export const DEFAULT_DISTRICT_PROP_SOCKETS = [
  "courtyard_lantern_socket",
  "courtyard_flour_socket",
  "courtyard_awning_socket",
  "market_firework_socket",
  "market_brazier_socket",
  "market_barrel_socket",
  "forge_anvil_socket",
  "forge_brazier_socket",
  "forge_barrel_socket",
  "gate_lantern_socket",
  "gate_flour_socket",
  "gate_anvil_socket",
  "square_awning_socket",
  "square_firework_socket",
  "square_brazier_socket",
  "alley_lantern_socket",
  "alley_flour_socket",
  "alley_barrel_socket",
] as const;

const UNSUPPORTED_SCHEMA_KEYS = new Set([
  "$schema",
  "$defs",
  "definitions",
  "propertyNames",
  "unevaluatedProperties",
]);

function stripUnsupportedKeywords(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(stripUnsupportedKeywords);
  }
  if (node !== null && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (UNSUPPORTED_SCHEMA_KEYS.has(key)) {
        continue;
      }
      out[key] = stripUnsupportedKeywords(value);
    }
    return out;
  }
  return node;
}

/**
 * Converts a Zod v4 schema into a clean Draft 2020-12 JSON Schema object
 * suitable for @google/genai `responseJsonSchema`.
 */
export function zodToGeminiJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { target: "draft-2020-12" });
  return stripUnsupportedKeywords(raw) as Record<string, unknown>;
}
