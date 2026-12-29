import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BANNED_VOCABULARY,
  BeliefStateSchema,
  FALLBACK_BARKS,
  GossipExchangeSchema,
  PROP_IDS,
  POWER_TYPES,
  ProceduralVillageSeedSchema,
  SensoryIncidentSchema,
  THEMES,
  THEME_IDS,
  ThemePackSchema,
  WitnessInterpretationSchema,
  countWords,
  createInitialBeliefState,
  findUnslopViolations,
  sanitizeOrFallbackBark,
  zodToGeminiJsonSchema,
} from "../../packages/shared/src/index.js";

function collectKeysDeep(node: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectKeysDeep(item, out);
    }
  } else if (node !== null && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      out.add(key);
      collectKeysDeep(value, out);
    }
  }
  return out;
}

describe("Zod v4 domain & theme schemas", () => {
  it("validates SensoryIncidentSchema strictly (rejects power/prop hints and out-of-range values)", () => {
    const valid = {
      propSocketId: "courtyard_lantern_socket",
      sensoryTags: ["orange_sparks", "tallow_smell"],
      playerVelocity: { vx: 1.5, vy: -0.5, vz: 0, speed: 1.58 },
      witnessClarity: 0.75,
      districtId: "courtyard",
      noiseRadius: 4.5,
      elapsedMs: 12_000,
      fulfilledDoubtHint: null,
    };
    expect(SensoryIncidentSchema.safeParse(valid).success).toBe(true);

    const invalidCases: unknown[] = [
      { ...valid, powerType: "FIRE_BREATH" },
      { ...valid, sensoryTags: [] },
      { ...valid, sensoryTags: ["a", "b", "c", "d", "e", "f", "g"] },
      { ...valid, sensoryTags: ["x".repeat(29)] },
      { ...valid, witnessClarity: 1.01 },
      { ...valid, witnessClarity: -0.1 },
      { ...valid, playerVelocity: { vx: 1, vy: 1, speed: -1 } },
      { ...valid, noiseRadius: -0.5 },
      { ...valid, elapsedMs: Number.NaN },
      { ...valid, fulfilledDoubtHint: "h".repeat(81) },
    ];
    for (const bad of invalidCases) {
      expect(SensoryIncidentSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("validates WitnessInterpretationSchema with strict bounds", () => {
    const valid = {
      npcId: "baker",
      perceivedNarrative: "Baker saw orange sparks near the warm oven.",
      spokenBark: "Tallow sparks licked my crust!",
      dominantHypothesis: "FIRE_BREATH",
      conviction: 0.72,
      mythAffinities: { FIRE_BREATH: 0.8, FLIGHT: 0.2, ARMOUR: 0.1, INVISIBILITY: 0.3 },
      exaggerationHook: "Oven flame jumped three yards",
      urgencyToGossip: 0.85,
      scepticDoubtHint: "char tallow wood again",
    };
    expect(WitnessInterpretationSchema.safeParse(valid).success).toBe(true);

    const invalidCases: unknown[] = [
      { ...valid, npcId: "wizard" },
      { ...valid, spokenBark: "" },
      { ...valid, spokenBark: "b".repeat(71) },
      { ...valid, perceivedNarrative: "n".repeat(181) },
      { ...valid, dominantHypothesis: "TELEPORT" },
      { ...valid, conviction: 1.2 },
      { ...valid, mythAffinities: { ...valid.mythAffinities, FIRE_BREATH: -0.01 } },
      { ...valid, exaggerationHook: "e".repeat(91) },
      { ...valid, scepticDoubtHint: "d".repeat(81) },
      { ...valid, extraField: true },
    ];
    for (const bad of invalidCases) {
      expect(WitnessInterpretationSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("validates GossipExchangeSchema with strict bounds", () => {
    const valid = {
      speakerId: "baker",
      listenerId: "child",
      speakerLine: "Sparks jumped off its snout!",
      listenerReply: "Did it scorch the flour roof?",
      outcome: "EXAGGERATED",
      listenerUpdatedHypothesis: "FIRE_BREATH",
      listenerUpdatedConviction: 0.78,
      mutatedRumourSummary: "Baker told child a cinder imp stalks Oakhaven.",
      wantedPosterEpithet: "The Cinder Snout",
    };
    expect(GossipExchangeSchema.safeParse(valid).success).toBe(true);

    const invalidCases: unknown[] = [
      { ...valid, outcome: "IGNORED" },
      { ...valid, speakerLine: "s".repeat(76) },
      { ...valid, listenerReply: "l".repeat(76) },
      { ...valid, mutatedRumourSummary: "m".repeat(121) },
      { ...valid, wantedPosterEpithet: "w".repeat(43) },
      { ...valid, listenerUpdatedConviction: 1.5 },
      { ...valid, extra: 1 },
    ];
    for (const bad of invalidCases) {
      expect(GossipExchangeSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("validates ProceduralVillageSeedSchema strictly (6 relationships, trust 0.3..1.6)", () => {
    const valid = {
      villageName: "Oakhaven",
      omenAtmosphericModifier: "DENSE_MIST",
      openingLoreLine: "Tallow lanterns sputter in wet mist.",
      relationships: [
        { from: "baker", to: "child", trustMultiplier: 1.2, reason: "Warm crusts" },
        { from: "child", to: "guard", trustMultiplier: 0.5, reason: "Gate scolding" },
        { from: "guard", to: "merchant", trustMultiplier: 0.9, reason: "Toll ledger" },
        { from: "merchant", to: "blacksmith", trustMultiplier: 1.6, reason: "Brass trade" },
        { from: "blacksmith", to: "innkeeper", trustMultiplier: 0.3, reason: "Ash feud" },
        { from: "innkeeper", to: "baker", trustMultiplier: 1.1, reason: "Morning flour" },
      ],
      districtPropLoadout: [
        { socketId: "courtyard_lantern_socket", propId: "OIL_LANTERN" },
        { socketId: "courtyard_flour_socket", propId: "FLOUR_SACK_STACK" },
      ],
      hunterPatrolPreset: "MARKET_PINCER",
    };
    expect(ProceduralVillageSeedSchema.safeParse(valid).success).toBe(true);

    const invalidCases: unknown[] = [
      { ...valid, relationships: valid.relationships.slice(0, 5) },
      { ...valid, relationships: [...valid.relationships, valid.relationships[0]] },
      {
        ...valid,
        relationships: [
          { ...valid.relationships[0], trustMultiplier: 0.29 },
          ...valid.relationships.slice(1),
        ],
      },
      {
        ...valid,
        relationships: [
          { ...valid.relationships[0], trustMultiplier: 1.61 },
          ...valid.relationships.slice(1),
        ],
      },
      { ...valid, districtPropLoadout: [valid.districtPropLoadout[0]] },
      { ...valid, districtPropLoadout: [{ socketId: "s1", propId: "MAGIC_WAND" }, valid.districtPropLoadout[1]] },
      { ...valid, hunterPatrolPreset: "RANDOM_WALK" },
    ];
    for (const bad of invalidCases) {
      expect(ProceduralVillageSeedSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("validates BeliefStateSchema strictly (cap 16 causality events, believerCounts 0..6)", () => {
    const valid = createInitialBeliefState();
    expect(BeliefStateSchema.safeParse(valid).success).toBe(true);

    const ev = {
      id: "ev-1",
      atMs: 1_000,
      type: "WITNESS" as const,
      actorIds: ["baker" as const],
      sensoryTags: ["orange_sparks"],
      summary: "Baker spotted sparks.",
      model: "gemini-3.5-flash-lite",
      latencyMs: 120,
      source: "LIVE_GEMINI" as const,
      hypothesisAfter: "FIRE_BREATH" as const,
      convictionAfter: 0.7,
    };

    expect(
      BeliefStateSchema.safeParse({
        ...valid,
        causalityChain: Array.from({ length: 16 }, (_, i) => ({ ...ev, id: `ev-${i}` })),
      }).success,
    ).toBe(true);

    expect(
      BeliefStateSchema.safeParse({
        ...valid,
        causalityChain: Array.from({ length: 17 }, (_, i) => ({ ...ev, id: `ev-${i}` })),
      }).success,
    ).toBe(false);

    expect(
      BeliefStateSchema.safeParse({
        ...valid,
        believerCounts: { ...valid.believerCounts, FIRE_BREATH: 7 },
      }).success,
    ).toBe(false);

    const missingNpc = { ...valid.npcBeliefs } as Record<string, unknown>;
    delete missingNpc.guard;
    expect(BeliefStateSchema.safeParse({ ...valid, npcBeliefs: missingNpc }).success).toBe(false);
  });

  it("validates all 5 registered ThemePacks against ThemePackSchema", () => {
    expect(THEME_IDS).toHaveLength(5);
    for (const themeId of THEME_IDS) {
      const theme = THEMES[themeId];
      const parsed = ThemePackSchema.safeParse(theme);
      expect(parsed.success, `Theme ${themeId} failed ThemePackSchema`).toBe(true);
    }

    const badTheme = {
      ...THEMES["v1-medieval"],
      palette: { ...THEMES["v1-medieval"].palette, accent: "amber" },
    };
    expect(ThemePackSchema.safeParse(badTheme).success).toBe(false);

    const badExits = {
      ...THEMES["v1-medieval"],
      exits: THEMES["v1-medieval"].exits.slice(0, 4),
    };
    expect(ThemePackSchema.safeParse(badExits).success).toBe(false);
  });

  it("zodToGeminiJsonSchema strips unsupported keywords and yields valid JSON Schema objects", () => {
    const schemas = [
      { name: "witness", schema: WitnessInterpretationSchema },
      { name: "gossip", schema: GossipExchangeSchema },
      { name: "seed", schema: ProceduralVillageSeedSchema },
    ];
    const forbiddenKeys = [
      "$schema",
      "$defs",
      "definitions",
      "propertyNames",
      "unevaluatedProperties",
    ];

    for (const { name, schema } of schemas) {
      const jsonSchema = zodToGeminiJsonSchema(schema);
      expect(jsonSchema.type, `${name} should be object schema`).toBe("object");
      expect(typeof jsonSchema.properties, `${name} should have properties`).toBe("object");
      expect(Array.isArray(jsonSchema.required), `${name} should have required array`).toBe(true);

      const keys = collectKeysDeep(jsonSchema);
      for (const forbidden of forbiddenKeys) {
        expect(keys.has(forbidden), `${name} must strip ${forbidden}`).toBe(false);
      }
    }
  });
});

describe("unslop validation & prompt hygiene", () => {
  it("catches banned vocabulary and all contrast clichés", () => {
    for (const word of BANNED_VOCABULARY) {
      const violations = findUnslopViolations(`A ${word} shadow crossed the lane.`);
      expect(violations.some((v) => v.startsWith("banned_word:")), `should catch "${word}"`).toBe(true);
    }

    const cliches = [
      "It is not a rat, it's a fiend.",
      "This creature is not just sneaky, but deadly.",
      "It was more than just smoke in the yard.",
      "The chase is less about speed more about nerves.",
    ];
    for (const line of cliches) {
      const violations = findUnslopViolations(line);
      expect(violations.some((v) => v.startsWith("contrast_cliche:")), `should catch "${line}"`).toBe(true);
    }

    expect(findUnslopViolations("Tallow sparks scorched my apron! Mind the thatch!")).toEqual([]);
  });

  it("sanitizeOrFallbackBark preserves valid villager barks and cleans/replaces violating barks", () => {
    const cleanBark = "Tallow sparks licked the beam! Bring buckets!";
    const kept = sanitizeOrFallbackBark(cleanBark, "guard", "FIRE_BREATH");
    expect(kept.bark).toBe(cleanBark);
    expect(kept.sanitized).toBe(false);

    const badBarks = [
      "An ethereal shadow moved across the tapestry!",
      "It is not a rat, it's a beast!",
      "Not just sparks, but pure iron!",
      "More than just soot on the floor!",
      "Less about flour more about fire!",
      "🔥 Sparks flew! 😱",
      "**Sparks** _flew_ `near` #tallow!",
      "(gasps loudly) [points] *trembles* Sparks flew!",
      "(gasps) [runs away] 🔥 ***",
      "One two three four five six seven eight nine ten eleven twelve thirteen words!",
    ];

    for (const raw of badBarks) {
      const result = sanitizeOrFallbackBark(raw, "baker", "FIRE_BREATH");
      expect(result.sanitized, `should sanitize "${raw}"`).toBe(true);
      expect(result.bark.length).toBeGreaterThan(0);
      expect(result.bark.length).toBeLessThanOrEqual(70);
      expect(countWords(result.bark)).toBeLessThanOrEqual(12);
      expect(findUnslopViolations(result.bark)).toEqual([]);
      expect(result.bark).not.toMatch(/[\u{1F300}-\u{1FAFF}`*_~#>[\]()]/u);
    }
  });

  it("keeps all FALLBACK_BARKS <= 12 words and free of unslop violations", () => {
    expect(FALLBACK_BARKS.length).toBeGreaterThanOrEqual(24);
    for (const bark of FALLBACK_BARKS) {
      expect(countWords(bark), `bark too long: "${bark}"`).toBeLessThanOrEqual(12);
      expect(findUnslopViolations(bark), `bark has unslop: "${bark}"`).toEqual([]);
    }
  });

  it("keeps apps/server/src/ai/prompts.ts free of hardcoded propId -> powerType rules and banned unslop words", () => {
    const promptsPath = resolve(process.cwd(), "apps/server/src/ai/prompts.ts");
    const source = readFileSync(promptsPath, "utf8");

    expect(findUnslopViolations(source)).toEqual([]);

    // No line may pair any physical prop ID with any PowerType enum
    const lines = source.split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const hasPropId = PROP_IDS.some((prop) => line.includes(prop));
      const hasPower = POWER_TYPES.some((power) => line.includes(power));
      expect(
        hasPropId && hasPower,
        `prompts.ts line ${i + 1} must not map propId -> powerType: ${line}`,
      ).toBe(false);
    }
  });
});
