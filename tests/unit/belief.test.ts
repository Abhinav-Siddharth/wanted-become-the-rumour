import { describe, expect, it } from "vitest";
import {
  BELIEVER_CONVICTION_THRESHOLD,
  CRACK_TELEGRAPH_MS,
  DOUBT_FULFILMENT_SPIKE,
  GUARD_ESCALATION_MULTIPLIER,
  GUARD_FIRST_WITNESS_MAX_DELTA,
  HUNTER_ESCALATION_MS,
  MAX_CAUSALITY_EVENTS,
  MAX_ENVELOPE_BYTES,
  POWER_TO_COUNTER,
  RESONANCE_LOCK_MS,
  RIVAL_CONVICTION_SCALE,
  applyGossipExchange,
  applyWitnessInterpretation,
  createInitialBeliefState,
  doubtHintMatches,
  flushPendingTransformation,
  getDirectedTrustMultiplier,
  isNpcBeliever,
  sanitizeSeedOpeningProps,
  tickBeliefTimers,
  type BeliefState,
  type GossipExchange,
  type NpcId,
  type PowerType,
  type ProceduralVillageSeed,
  type RunState,
  type WitnessInterpretation,
} from "../../packages/shared/src/index.js";
import { v1MedievalTheme } from "../../packages/shared/src/themes/v1-medieval.js";
import { OPENING_PROP_SOCKETS, POWER_TYPES } from "../../packages/shared/src/schemas.js";

function makeSeed(
  relationships?: ProceduralVillageSeed["relationships"],
  districtPropLoadout?: ProceduralVillageSeed["districtPropLoadout"],
): ProceduralVillageSeed {
  return {
    villageName: "Oakhaven",
    omenAtmosphericModifier: "AUTUMN_GALE",
    openingLoreLine: "Sparks wake the courtyard.",
    relationships: relationships ?? [
      { from: "baker", to: "child", trustMultiplier: 1.35, reason: "Shares warm loaves" },
      { from: "child", to: "merchant", trustMultiplier: 0.55, reason: "Spilled tallow crate" },
      { from: "merchant", to: "guard", trustMultiplier: 1.0, reason: "Pays gate toll" },
      { from: "guard", to: "blacksmith", trustMultiplier: 1.2, reason: "Repairs iron bolts" },
      { from: "blacksmith", to: "innkeeper", trustMultiplier: 0.6, reason: "Argues over soot" },
      { from: "innkeeper", to: "baker", trustMultiplier: 1.15, reason: "Buys morning bread" },
    ],
    districtPropLoadout: districtPropLoadout ?? [
      { socketId: "market_firework_socket", propId: "FIREWORK_CRATE" },
      { socketId: "forge_anvil_socket", propId: "ANVIL_HOIST" },
    ],
    hunterPatrolPreset: "CLOCKWISE_SWEEP",
  };
}

function makeWitness(
  npcId: NpcId,
  dominantHypothesis: WitnessInterpretation["dominantHypothesis"],
  conviction: number,
  overrides: Partial<WitnessInterpretation> = {},
): WitnessInterpretation {
  return {
    npcId,
    perceivedNarrative: `${npcId} spotted sparks near the lane.`,
    spokenBark: "Tallow sparks flew near my boots!",
    dominantHypothesis,
    conviction,
    mythAffinities: {
      FIRE_BREATH: dominantHypothesis === "FIRE_BREATH" ? conviction : 0.1,
      FLIGHT: dominantHypothesis === "FLIGHT" ? conviction : 0.1,
      ARMOUR: dominantHypothesis === "ARMOUR" ? conviction : 0.1,
      INVISIBILITY: dominantHypothesis === "INVISIBILITY" ? conviction : 0.1,
    },
    exaggerationHook: "Sparks near courtyard",
    urgencyToGossip: 0.7,
    scepticDoubtHint: "show sparks charring tallow wood",
    ...overrides,
  };
}

function makeGossip(
  speakerId: NpcId,
  listenerId: NpcId,
  listenerUpdatedHypothesis: GossipExchange["listenerUpdatedHypothesis"],
  listenerUpdatedConviction: number,
  overrides: Partial<GossipExchange> = {},
): GossipExchange {
  return {
    speakerId,
    listenerId,
    speakerLine: "Tallow sparks scorched the oven beam!",
    listenerReply: "Hot soot on the cobbles? Call watch!",
    outcome: "ACCEPTED",
    listenerUpdatedHypothesis,
    listenerUpdatedConviction,
    mutatedRumourSummary: "Sparks spread across the courtyard stalls.",
    wantedPosterEpithet: "The Cinder Snout",
    ...overrides,
  };
}

function applyWitnesses(
  initial: BeliefState,
  entries: Array<{ npcId: NpcId; hypothesis: PowerType | "MUNDANE"; conviction: number; nowMs: number; clarity?: number }>,
): BeliefState {
  let state = initial;
  for (const entry of entries) {
    state = applyWitnessInterpretation({
      state,
      interpretation: makeWitness(entry.npcId, entry.hypothesis, entry.conviction),
      sensoryTags: ["orange_sparks"],
      witnessClarity: entry.clarity ?? 0.8,
      nowMs: entry.nowMs,
      model: "test-model",
      latencyMs: 10,
      source: "FALLBACK_DETERMINISTIC",
    });
  }
  return state;
}

describe("belief reducer invariants", () => {
  it("enforces isNpcBeliever threshold strictly at >= 0.65 and non-MUNDANE", () => {
    expect(BELIEVER_CONVICTION_THRESHOLD).toBe(0.65);
    expect(isNpcBeliever("FIRE_BREATH", 0.649)).toBe(false);
    expect(isNpcBeliever("FIRE_BREATH", 0.65)).toBe(true);
    expect(isNpcBeliever("MUNDANE", 0.95)).toBe(false);
    expect(isNpcBeliever("MUNDANE", 1.0)).toBe(false);
    for (const power of POWER_TYPES) {
      expect(isNpcBeliever(power, 0.649)).toBe(false);
      expect(isNpcBeliever(power, 0.65)).toBe(true);
    }
  });

  it("manifests immediately on 3/3 distinct believers when activeTransformation is null", () => {
    let state = createInitialBeliefState();

    // Same NPC believing repeatedly counts as only 1 distinct believer
    state = applyWitnesses(state, [
      { npcId: "baker", hypothesis: "FIRE_BREATH", conviction: 0.75, nowMs: 1_000 },
      { npcId: "baker", hypothesis: "FIRE_BREATH", conviction: 0.9, nowMs: 1_100 },
      { npcId: "baker", hypothesis: "FIRE_BREATH", conviction: 0.95, nowMs: 1_200 },
      { npcId: "child", hypothesis: "FIRE_BREATH", conviction: 0.72, nowMs: 1_300 },
    ]);
    expect(state.believerCounts.FIRE_BREATH).toBe(2);
    expect(state.activeTransformation).toBeNull();

    // Third distinct believer triggers immediate manifestation
    state = applyWitnesses(state, [
      { npcId: "merchant", hypothesis: "FIRE_BREATH", conviction: 0.65, nowMs: 1_500 },
    ]);
    expect(state.believerCounts.FIRE_BREATH).toBe(3);
    expect(state.activeTransformation).toBe("FIRE_BREATH");
    expect(state.pendingTransformation).toBeNull();
    expect(state.resonanceLockedUntilMs).toBe(1_500 + RESONANCE_LOCK_MS);
    expect(state.hunterAdaptation.alertStartedAtMs).toBe(1_500);
    expect(state.hunterAdaptation.equippedCounter).toBe("NONE");
  });

  it("keeps active power on 3 vs 3 tie and overrides only when challenger strictly leads or active falls below 3", () => {
    let state = applyWitnesses(createInitialBeliefState(), [
      { npcId: "baker", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_000 },
      { npcId: "child", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_100 },
      { npcId: "merchant", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_200 },
    ]);
    expect(state.activeTransformation).toBe("FIRE_BREATH");

    // Advance past 12s resonance lock and build 3 FLIGHT believers (3 vs 3 tie)
    const afterLock = 1_200 + RESONANCE_LOCK_MS + 100;
    state = applyWitnesses(state, [
      { npcId: "blacksmith", hypothesis: "FLIGHT", conviction: 0.95, nowMs: afterLock },
      { npcId: "innkeeper", hypothesis: "FLIGHT", conviction: 0.95, nowMs: afterLock + 10 },
      { npcId: "guard", hypothesis: "FLIGHT", conviction: 0.55, clarity: 0.8, nowMs: afterLock + 20 },
      { npcId: "guard", hypothesis: "FLIGHT", conviction: 0.95, nowMs: afterLock + 30 },
    ]);
    expect(state.believerCounts.FIRE_BREATH).toBe(3);
    expect(state.believerCounts.FLIGHT).toBe(3);
    expect(state.activeTransformation).toBe("FIRE_BREATH");
    expect(state.pendingTransformation).toBeNull();

    // Flip one FIRE_BREATH believer to FLIGHT => 4 vs 2 => override warning starts
    state = applyWitnesses(state, [
      { npcId: "merchant", hypothesis: "FLIGHT", conviction: 0.9, nowMs: afterLock + 100 },
    ]);
    expect(state.believerCounts.FIRE_BREATH).toBe(2);
    expect(state.believerCounts.FLIGHT).toBe(4);
    expect(state.pendingTransformation).toBe("FLIGHT");
    expect(state.pendingMorphAtMs).toBe(afterLock + 100 + CRACK_TELEGRAPH_MS);

    // Separate check: challenger >= 3 when active < 3 (3 vs 2) also overrides
    let state3v2 = applyWitnesses(createInitialBeliefState(), [
      { npcId: "baker", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_000 },
      { npcId: "child", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_100 },
      { npcId: "merchant", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_200 },
    ]);
    const t2 = 1_200 + RESONANCE_LOCK_MS;
    state3v2 = applyWitnesses(state3v2, [
      { npcId: "merchant", hypothesis: "MUNDANE", conviction: 0.2, nowMs: t2 },
      { npcId: "blacksmith", hypothesis: "ARMOUR", conviction: 0.9, nowMs: t2 + 10 },
      { npcId: "innkeeper", hypothesis: "ARMOUR", conviction: 0.9, nowMs: t2 + 20 },
      { npcId: "guard", hypothesis: "ARMOUR", conviction: 0.5, clarity: 0.8, nowMs: t2 + 30 },
      { npcId: "guard", hypothesis: "ARMOUR", conviction: 0.85, nowMs: t2 + 40 },
    ]);
    expect(state3v2.believerCounts.FIRE_BREATH).toBe(2);
    expect(state3v2.believerCounts.ARMOUR).toBe(3);
    expect(state3v2.pendingTransformation).toBe("ARMOUR");
  });

  it("blocks override start during 12,000ms Curse Resonance lock", () => {
    let state = applyWitnesses(createInitialBeliefState(), [
      { npcId: "baker", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 10_000 },
      { npcId: "child", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 10_000 },
      { npcId: "merchant", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 10_000 },
    ]);
    expect(state.resonanceLockedUntilMs).toBe(22_000);

    // Move 4 believers to INVISIBILITY 1ms before lock expires
    state = applyWitnesses(state, [
      { npcId: "blacksmith", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: 21_990 },
      { npcId: "innkeeper", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: 21_992 },
      { npcId: "merchant", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: 21_995 },
      { npcId: "baker", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: 21_999 },
    ]);
    expect(state.believerCounts.INVISIBILITY).toBe(4);
    expect(state.activeTransformation).toBe("FIRE_BREATH");
    expect(state.pendingTransformation).toBeNull();

    // At exactly lock expiry (22_000ms), 4s crack telegraph begins
    state = applyWitnesses(state, [
      { npcId: "child", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: 22_000 },
    ]);
    expect(state.pendingTransformation).toBe("INVISIBILITY");
    expect(state.pendingMorphAtMs).toBe(22_000 + CRACK_TELEGRAPH_MS);
  });

  it("handles 4,000ms poster-crack telegraph: waits for expiry & !playerActionInFlight, cancels on drop, flushes before new events", () => {
    let base = applyWitnesses(createInitialBeliefState(), [
      { npcId: "baker", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_000 },
      { npcId: "child", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_000 },
      { npcId: "merchant", hypothesis: "FIRE_BREATH", conviction: 0.8, nowMs: 1_000 },
    ]);
    const unlockAt = 1_000 + RESONANCE_LOCK_MS;
    base = applyWitnesses(base, [
      { npcId: "merchant", hypothesis: "FLIGHT", conviction: 0.9, nowMs: unlockAt },
      { npcId: "blacksmith", hypothesis: "FLIGHT", conviction: 0.9, nowMs: unlockAt },
      { npcId: "innkeeper", hypothesis: "FLIGHT", conviction: 0.9, nowMs: unlockAt },
    ]);
    expect(base.pendingTransformation).toBe("FLIGHT");
    expect(base.pendingMorphAtMs).toBe(unlockAt + CRACK_TELEGRAPH_MS);

    // 1ms before expiry: still pending
    const almost = tickBeliefTimers(base, unlockAt + CRACK_TELEGRAPH_MS - 1, false);
    expect(almost.activeTransformation).toBe("FIRE_BREATH");
    expect(almost.pendingTransformation).toBe("FLIGHT");

    // At expiry while playerActionInFlight=true: deferred
    const deferred = tickBeliefTimers(base, unlockAt + CRACK_TELEGRAPH_MS, true);
    expect(deferred.activeTransformation).toBe("FIRE_BREATH");
    expect(deferred.pendingTransformation).toBe("FLIGHT");

    // Once playerActionInFlight=false: completes and re-locks resonance
    const completed = tickBeliefTimers(deferred, unlockAt + CRACK_TELEGRAPH_MS + 50, false);
    expect(completed.activeTransformation).toBe("FLIGHT");
    expect(completed.pendingTransformation).toBeNull();
    expect(completed.pendingMorphAtMs).toBeNull();
    expect(completed.resonanceLockedUntilMs).toBe(
      unlockAt + CRACK_TELEGRAPH_MS + 50 + RESONANCE_LOCK_MS,
    );

    // Cancel when challenger drops below threshold before expiry
    const cancelled = applyWitnesses(base, [
      { npcId: "innkeeper", hypothesis: "MUNDANE", conviction: 0.2, nowMs: unlockAt + 1_000 },
    ]);
    expect(cancelled.believerCounts.FLIGHT).toBe(2);
    expect(cancelled.activeTransformation).toBe("FIRE_BREATH");
    expect(cancelled.pendingTransformation).toBeNull();
    expect(cancelled.pendingMorphAtMs).toBeNull();

    // Flush expired pending morph BEFORE applying a new witness event that drops challenger
    const flushedWitness = applyWitnesses(base, [
      { npcId: "innkeeper", hypothesis: "MUNDANE", conviction: 0.2, nowMs: unlockAt + CRACK_TELEGRAPH_MS },
    ]);
    expect(flushedWitness.activeTransformation).toBe("FLIGHT");
    expect(flushedWitness.pendingTransformation).toBeNull();

    // Flush expired pending morph BEFORE applying a new gossip event that drops challenger
    const flushedGossip = applyGossipExchange({
      state: base,
      seed: makeSeed(),
      exchange: makeGossip("baker", "innkeeper", "MUNDANE", 0.2, { outcome: "ACCEPTED" }),
      nowMs: unlockAt + CRACK_TELEGRAPH_MS,
      model: "test-model",
      latencyMs: 5,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(flushedGossip.activeTransformation).toBe("FLIGHT");
    expect(flushedGossip.pendingTransformation).toBeNull();

    // Sanity check direct flush helper matches
    const directFlush = flushPendingTransformation(base, unlockAt + CRACK_TELEGRAPH_MS, false);
    expect(directFlush.activeTransformation).toBe("FLIGHT");
  });

  it("clamps guard first direct witness delta to +0.55 when witnessClarity >= 0.4 and priorRumours === 0", () => {
    const initial = createInitialBeliefState();
    const clamped = applyWitnessInterpretation({
      state: initial,
      interpretation: makeWitness("guard", "ARMOUR", 0.92),
      sensoryTags: ["iron_clang"],
      witnessClarity: 0.4,
      nowMs: 2_000,
      model: "test-model",
      latencyMs: 10,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(clamped.npcBeliefs.guard.conviction).toBe(GUARD_FIRST_WITNESS_MAX_DELTA);
    expect(clamped.npcBeliefs.guard.isBeliever).toBe(false);
    expect(clamped.npcBeliefs.guard.priorRumours).toBe(1);

    // Second observation (priorRumours > 0) is no longer clamped at +0.55
    const second = applyWitnessInterpretation({
      state: clamped,
      interpretation: makeWitness("guard", "ARMOUR", 0.92),
      sensoryTags: ["iron_clang"],
      witnessClarity: 0.8,
      nowMs: 3_000,
      model: "test-model",
      latencyMs: 10,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(second.npcBeliefs.guard.conviction).toBe(0.92);
    expect(second.npcBeliefs.guard.isBeliever).toBe(true);

    // Low clarity (< 0.4) does not trigger the >= 0.4 guard clamp
    const lowClarity = applyWitnessInterpretation({
      state: initial,
      interpretation: makeWitness("guard", "ARMOUR", 0.8),
      sensoryTags: ["iron_clang"],
      witnessClarity: 0.39,
      nowMs: 2_000,
      model: "test-model",
      latencyMs: 10,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(lowClarity.npcBeliefs.guard.conviction).toBe(0.8);
  });

  it("applies +0.50 doubt-fulfilment conviction spike clamped to 1.0", () => {
    expect(DOUBT_FULFILMENT_SPIKE).toBe(0.5);
    expect(doubtHintMatches("show sparks charring tallow wood", "tallow sparks")).toBe(true);
    expect(doubtHintMatches("slam heavy iron twice", "feathers on roof")).toBe(false);

    let state = applyWitnessInterpretation({
      state: createInitialBeliefState(),
      interpretation: makeWitness("baker", "FIRE_BREATH", 0.3, {
        scepticDoubtHint: "show sparks charring tallow wood",
      }),
      sensoryTags: ["tallow_smell"],
      witnessClarity: 0.7,
      nowMs: 1_000,
      model: "test-model",
      latencyMs: 5,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(state.npcBeliefs.baker.conviction).toBe(0.3);

    // Matching hint spikes +0.50 => 0.8
    state = applyWitnessInterpretation({
      state,
      interpretation: makeWitness("baker", "FIRE_BREATH", 0.3),
      sensoryTags: ["orange_sparks"],
      witnessClarity: 0.7,
      fulfilledDoubtHint: "sparks tallow",
      nowMs: 2_000,
      model: "test-model",
      latencyMs: 5,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(state.npcBeliefs.baker.conviction).toBeCloseTo(0.8, 4);
    expect(state.npcBeliefs.baker.isBeliever).toBe(true);
    expect(state.causalityChain.at(-1)?.type).toBe("DOUBT_SPIKE");

    // Second fulfilment clamps cleanly to 1.0
    state = applyWitnessInterpretation({
      state,
      interpretation: makeWitness("baker", "FIRE_BREATH", 0.7),
      sensoryTags: ["orange_sparks"],
      witnessClarity: 0.7,
      fulfilledDoubtHint: "charring tallow",
      nowMs: 3_000,
      model: "test-model",
      latencyMs: 5,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(state.npcBeliefs.baker.conviction).toBe(1.0);
  });

  it("uses directed trustMultiplier lookup (missing/reversed defaults to 1.0, rival < 0.7 scales positive gain by 0.45)", () => {
    const seed = makeSeed([
      { from: "baker", to: "child", trustMultiplier: 0.55, reason: "Rival baker scolds child" },
      { from: "child", to: "baker", trustMultiplier: 1.4, reason: "Child likes warm crusts" },
      { from: "merchant", to: "guard", trustMultiplier: 1.0, reason: "Neutral" },
      { from: "guard", to: "blacksmith", trustMultiplier: 1.2, reason: "Allies" },
      { from: "blacksmith", to: "innkeeper", trustMultiplier: 0.6, reason: "Rivals" },
      { from: "innkeeper", to: "merchant", trustMultiplier: 1.1, reason: "Traders" },
    ]);

    expect(getDirectedTrustMultiplier(seed, "baker", "child")).toBe(0.55);
    expect(getDirectedTrustMultiplier(seed, "child", "baker")).toBe(1.4);
    // Missing directed pair (even though reverse baker->merchant isn't set, and innkeeper->merchant exists) defaults to 1.0
    expect(getDirectedTrustMultiplier(seed, "merchant", "innkeeper")).toBe(1.0);
    expect(getDirectedTrustMultiplier(seed, "baker", "guard")).toBe(1.0);

    // Rival (< 0.7) scales +0.80 gain by 0.45 => +0.36
    const rivalState = applyGossipExchange({
      state: createInitialBeliefState(),
      seed,
      exchange: makeGossip("baker", "child", "FIRE_BREATH", 0.8),
      nowMs: 2_000,
      model: "test-model",
      latencyMs: 5,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(rivalState.npcBeliefs.child.conviction).toBeCloseTo(0.8 * RIVAL_CONVICTION_SCALE, 4);
    expect(rivalState.npcBeliefs.child.isBeliever).toBe(false);

    // Missing directed pair (merchant -> innkeeper) defaults to 1.0 => full +0.70 gain
    const neutralState = applyGossipExchange({
      state: createInitialBeliefState(),
      seed,
      exchange: makeGossip("merchant", "innkeeper", "FIRE_BREATH", 0.7),
      nowMs: 2_000,
      model: "test-model",
      latencyMs: 5,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(neutralState.npcBeliefs.innkeeper.conviction).toBeCloseTo(0.7, 4);
    expect(neutralState.npcBeliefs.innkeeper.isBeliever).toBe(true);

    // REJECTED outcome never increases conviction
    const seededListener = applyWitnesses(createInitialBeliefState(), [
      { npcId: "child", hypothesis: "FLIGHT", conviction: 0.4, nowMs: 1_000 },
    ]);
    const rejectedState = applyGossipExchange({
      state: seededListener,
      seed,
      exchange: makeGossip("baker", "child", "FIRE_BREATH", 0.9, { outcome: "REJECTED" }),
      nowMs: 2_000,
      model: "test-model",
      latencyMs: 5,
      source: "FALLBACK_DETERMINISTIC",
    });
    expect(rejectedState.npcBeliefs.child.conviction).toBe(0.4);
  });

  it("escalates Hunter over 25,000ms (1.45x with guard belief), arms exact counter gear, and resets on power pivot", () => {
    // Verify all 4 powers arm exact matching counter gear over 25,000ms
    for (const power of POWER_TYPES) {
      let state = applyWitnesses(createInitialBeliefState(), [
        { npcId: "baker", hypothesis: power, conviction: 0.85, nowMs: 1_000 },
        { npcId: "child", hypothesis: power, conviction: 0.85, nowMs: 1_000 },
        { npcId: "merchant", hypothesis: power, conviction: 0.85, nowMs: 1_000 },
      ]);
      expect(state.hunterAdaptation.equippedCounter).toBe("NONE");
      expect(state.hunterAdaptation.alertProgress).toBe(0);

      const mid = tickBeliefTimers(state, 1_000 + HUNTER_ESCALATION_MS / 2);
      expect(mid.hunterAdaptation.alertProgress).toBeCloseTo(0.5, 3);
      expect(mid.hunterAdaptation.equippedCounter).toBe("NONE");

      const armed = tickBeliefTimers(state, 1_000 + HUNTER_ESCALATION_MS);
      expect(armed.hunterAdaptation.alertProgress).toBe(1);
      expect(armed.hunterAdaptation.equippedCounter).toBe(POWER_TO_COUNTER[power]);
      expect(armed.hunterAdaptation.counterArmedAtMs).toBe(1_000 + HUNTER_ESCALATION_MS);
    }

    // 1.45x Guard boost when guard believes the active power
    let boosted = applyWitnesses(createInitialBeliefState(), [
      { npcId: "baker", hypothesis: "FIRE_BREATH", conviction: 0.85, nowMs: 1_000 },
      { npcId: "child", hypothesis: "FIRE_BREATH", conviction: 0.85, nowMs: 1_000 },
      { npcId: "guard", hypothesis: "FIRE_BREATH", conviction: 0.5, clarity: 0.8, nowMs: 1_000 },
      { npcId: "guard", hypothesis: "FIRE_BREATH", conviction: 0.85, nowMs: 1_000 },
    ]);
    expect(boosted.activeTransformation).toBe("FIRE_BREATH");
    const guardArmedAt = Math.ceil(HUNTER_ESCALATION_MS / GUARD_ESCALATION_MULTIPLIER);
    const notQuite = tickBeliefTimers(boosted, 1_000 + guardArmedAt - 200);
    expect(notQuite.hunterAdaptation.equippedCounter).toBe("NONE");
    expect(notQuite.hunterAdaptation.alertProgress).toBeGreaterThan(0.95);

    boosted = tickBeliefTimers(boosted, 1_000 + guardArmedAt);
    expect(boosted.hunterAdaptation.alertProgress).toBe(1);
    expect(boosted.hunterAdaptation.equippedCounter).toBe("WATER_BUCKETS");

    // Pivot to a second power => resets Hunter counter to NONE and progress to 0
    const afterLock = 1_000 + RESONANCE_LOCK_MS + 100;
    let pivoted = applyWitnesses(boosted, [
      { npcId: "baker", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: afterLock },
      { npcId: "child", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: afterLock },
      { npcId: "merchant", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: afterLock },
      { npcId: "innkeeper", hypothesis: "INVISIBILITY", conviction: 0.9, nowMs: afterLock },
    ]);
    expect(pivoted.pendingTransformation).toBe("INVISIBILITY");
    pivoted = tickBeliefTimers(pivoted, afterLock + CRACK_TELEGRAPH_MS);
    expect(pivoted.activeTransformation).toBe("INVISIBILITY");
    expect(pivoted.hunterAdaptation.equippedCounter).toBe("NONE");
    expect(pivoted.hunterAdaptation.alertProgress).toBe(0);
    expect(pivoted.hunterAdaptation.counterArmedAtMs).toBeNull();
  });

  it("pins theme openingProps into dedicated opening sockets even when seed omits or replaces them", () => {
    const omittedSeed = makeSeed(undefined, [
      { socketId: "market_firework_socket", propId: "FIREWORK_CRATE" },
      { socketId: "forge_anvil_socket", propId: "ANVIL_HOIST" },
    ]);
    const sanitizedOmitted = sanitizeSeedOpeningProps(omittedSeed, v1MedievalTheme);
    expect(
      sanitizedOmitted.districtPropLoadout.find((e) => e.socketId === OPENING_PROP_SOCKETS[0])?.propId,
    ).toBe(v1MedievalTheme.setup.openingProps[0]);
    expect(
      sanitizedOmitted.districtPropLoadout.find((e) => e.socketId === OPENING_PROP_SOCKETS[1])?.propId,
    ).toBe(v1MedievalTheme.setup.openingProps[1]);

    const replacedSeed = makeSeed(undefined, [
      { socketId: OPENING_PROP_SOCKETS[0], propId: "ANVIL_HOIST" },
      { socketId: OPENING_PROP_SOCKETS[1], propId: "FIREWORK_CRATE" },
      { socketId: "alley_barrel_socket", propId: "IRON_BARREL_RAMP" },
    ]);
    const sanitizedReplaced = sanitizeSeedOpeningProps(replacedSeed, v1MedievalTheme);
    expect(
      sanitizedReplaced.districtPropLoadout.find((e) => e.socketId === OPENING_PROP_SOCKETS[0])?.propId,
    ).toBe(v1MedievalTheme.setup.openingProps[0]);
    expect(
      sanitizedReplaced.districtPropLoadout.find((e) => e.socketId === OPENING_PROP_SOCKETS[1])?.propId,
    ).toBe(v1MedievalTheme.setup.openingProps[1]);
    expect(
      sanitizedReplaced.districtPropLoadout.find((e) => e.socketId === "alley_barrel_socket")?.propId,
    ).toBe("IRON_BARREL_RAMP");
  });

  it("caps causalityChain at 16 entries and keeps serialized RunState under 18 KB after 30+ max-length events", () => {
    const npcCycle: NpcId[] = ["baker", "child", "guard", "merchant", "blacksmith", "innkeeper"];
    let state = createInitialBeliefState();
    const maxTag = "a".repeat(28);
    const maxNarrative = "n".repeat(180);
    const maxBark = "b".repeat(70);
    const maxHook = "h".repeat(90);
    const maxDoubt = "d".repeat(80);

    for (let i = 0; i < 30; i += 1) {
      const npc = npcCycle[i % npcCycle.length];
      const power = POWER_TYPES[i % POWER_TYPES.length];
      state = applyWitnessInterpretation({
        state,
        interpretation: makeWitness(npc, power, 0.85, {
          perceivedNarrative: maxNarrative,
          spokenBark: maxBark,
          exaggerationHook: maxHook,
          scepticDoubtHint: maxDoubt,
        }),
        sensoryTags: [maxTag, maxTag, maxTag, maxTag, maxTag, maxTag],
        witnessClarity: 0.9,
        nowMs: 1_000 + i * 2_000,
        model: "m".repeat(64),
        latencyMs: 999,
        source: "LIVE_GEMINI",
      });
    }

    expect(state.causalityChain.length).toBe(MAX_CAUSALITY_EVENTS);
    expect(state.causalityChain.length).toBe(16);

    const runState: RunState = {
      sessionId: "00000000-0000-4000-8000-000000000001",
      themeId: "v1-medieval",
      createdAtMs: 1_000,
      expiresAtMs: 301_000,
      textCallsUsed: 30,
      posterCallsUsed: 3,
      seed: makeSeed(
        npcCycle.map((from, idx) => ({
          from,
          to: npcCycle[(idx + 1) % npcCycle.length],
          trustMultiplier: 1.2,
          reason: "r".repeat(60),
        })),
        Array.from({ length: 24 }, (_, idx) => ({
          socketId: `socket_${String(idx).padStart(2, "0")}_${"s".repeat(25)}`,
          propId: "FIREWORK_CRATE",
        })),
      ),
      belief: state,
      clockRemainingMs: 180_000,
    };

    const byteLength = Buffer.byteLength(JSON.stringify(runState), "utf8");
    expect(byteLength).toBeLessThan(MAX_ENVELOPE_BYTES);
    expect(byteLength).toBeLessThan(18_000);
  });
});
