import {
  NPC_IDS,
  OPENING_PROP_SOCKETS,
  POWER_TYPES,
  type BeliefState,
  type BelieverCounts,
  type CausalityEvent,
  type GossipExchange,
  type HunterCounter,
  type InferenceSource,
  type MythHypothesis,
  type NpcBeliefsMap,
  type NpcId,
  type NpcMemory,
  type PowerType,
  type ProceduralVillageSeed,
  type ThemePack,
  type WitnessInterpretation,
} from "./schemas.js";

export const BELIEVER_CONVICTION_THRESHOLD = 0.65;
export const MANIFESTATION_BELIEVER_COUNT = 3;
export const GUARD_FIRST_WITNESS_MAX_DELTA = 0.55;
export const DOUBT_FULFILMENT_SPIKE = 0.5;
export const RIVAL_TRUST_THRESHOLD = 0.7;
export const RIVAL_CONVICTION_SCALE = 0.45;
export const RESONANCE_LOCK_MS = 12_000;
export const CRACK_TELEGRAPH_MS = 4_000;
export const HUNTER_ESCALATION_MS = 25_000;
export const GUARD_ESCALATION_MULTIPLIER = 1.45;
export const MAX_CAUSALITY_EVENTS = 16;
export const MAX_ENVELOPE_BYTES = 18_000;

export const POWER_TO_COUNTER: Record<PowerType, HunterCounter> = {
  FIRE_BREATH: "WATER_BUCKETS",
  FLIGHT: "CAPTURE_NETS",
  ARMOUR: "SLOWING_TRAPS",
  INVISIBILITY: "FLOUR_CLOUDS",
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number(value.toFixed(4))));
}

function emptyMemory(): NpcMemory {
  return {
    hypothesis: "MUNDANE",
    conviction: 0,
    isBeliever: false,
    lastSummary: "",
    sourceChain: [],
    last3Observations: [],
    scepticDoubtHint: "",
    priorRumours: 0,
  };
}

export function createInitialBeliefState(): BeliefState {
  const npcBeliefs: NpcBeliefsMap = {
    baker: emptyMemory(),
    child: emptyMemory(),
    guard: emptyMemory(),
    merchant: emptyMemory(),
    blacksmith: emptyMemory(),
    innkeeper: emptyMemory(),
  };
  return {
    npcBeliefs,
    believerCounts: {
      FIRE_BREATH: 0,
      FLIGHT: 0,
      ARMOUR: 0,
      INVISIBILITY: 0,
    },
    activeTransformation: null,
    pendingTransformation: null,
    pendingMorphAtMs: null,
    resonanceLockedUntilMs: 0,
    hunterAdaptation: {
      equippedCounter: "NONE",
      alertProgress: 0,
      alertStartedAtMs: null,
      counterArmedAtMs: null,
    },
    latestPosterEpithet: "Unseen Pest",
    causalityChain: [],
  };
}

export function isNpcBeliever(
  hypothesis: MythHypothesis,
  conviction: number,
): boolean {
  return hypothesis !== "MUNDANE" && conviction >= BELIEVER_CONVICTION_THRESHOLD;
}

export function computeBelieverCounts(
  npcBeliefs: NpcBeliefsMap,
): BelieverCounts {
  const counts: BelieverCounts = {
    FIRE_BREATH: 0,
    FLIGHT: 0,
    ARMOUR: 0,
    INVISIBILITY: 0,
  };
  for (const npcId of NPC_IDS) {
    const mem = npcBeliefs[npcId];
    if (mem.hypothesis !== "MUNDANE" && mem.isBeliever) {
      counts[mem.hypothesis] += 1;
    }
  }
  return counts;
}

export function sanitizeSeedOpeningProps(
  seed: ProceduralVillageSeed,
  theme: ThemePack,
): ProceduralVillageSeed {
  const openingA = theme.setup.openingProps[0] ?? "OIL_LANTERN";
  const openingB = theme.setup.openingProps[1] ?? "FLOUR_SACK_STACK";
  const nextLoadout = [...seed.districtPropLoadout];

  const pinSocket = (socketId: string, propId: typeof openingA): void => {
    const idx = nextLoadout.findIndex((entry) => entry.socketId === socketId);
    if (idx >= 0) {
      nextLoadout[idx] = { socketId, propId };
    } else {
      nextLoadout.unshift({ socketId, propId });
    }
  };

  pinSocket(OPENING_PROP_SOCKETS[0], openingA);
  pinSocket(OPENING_PROP_SOCKETS[1], openingB);

  return {
    ...seed,
    districtPropLoadout: nextLoadout.slice(0, 24),
  };
}

export function getDirectedTrustMultiplier(
  seed: ProceduralVillageSeed,
  speakerId: NpcId,
  listenerId: NpcId,
): number {
  const edge = seed.relationships.find(
    (entry) => entry.from === speakerId && entry.to === listenerId,
  );
  return edge ? edge.trustMultiplier : 1.0;
}

function appendCausality(
  chain: CausalityEvent[],
  event: CausalityEvent,
): CausalityEvent[] {
  const cappedEvent: CausalityEvent = {
    ...event,
    summary: event.summary.slice(0, 120),
    sensoryTags: event.sensoryTags.slice(0, 6).map((t) => t.slice(0, 28)),
    actorIds: event.actorIds.slice(0, 6),
    model: event.model.slice(0, 64),
  };
  const next = [...chain, cappedEvent];
  if (next.length > MAX_CAUSALITY_EVENTS) {
    return next.slice(next.length - MAX_CAUSALITY_EVENTS);
  }
  return next;
}

function pushObservation(existing: string[], line: string): string[] {
  const trimmed = line.slice(0, 90);
  const next = [...existing, trimmed];
  return next.length > 3 ? next.slice(next.length - 3) : next;
}

function pushSourceChain(existing: NpcId[], actor: NpcId): NpcId[] {
  const next = [...existing.filter((id) => id !== actor), actor];
  return next.length > 6 ? next.slice(next.length - 6) : next;
}

function cloneBelief(state: BeliefState): BeliefState {
  const npcBeliefs = {} as NpcBeliefsMap;
  for (const id of NPC_IDS) {
    const src = state.npcBeliefs[id];
    npcBeliefs[id] = {
      ...src,
      sourceChain: [...src.sourceChain],
      last3Observations: [...src.last3Observations],
    };
  }
  return {
    ...state,
    npcBeliefs,
    believerCounts: { ...state.believerCounts },
    hunterAdaptation: { ...state.hunterAdaptation },
    causalityChain: state.causalityChain.map((ev) => ({
      ...ev,
      actorIds: [...ev.actorIds],
      sensoryTags: [...ev.sensoryTags],
    })),
  };
}

function summedConvictionFor(npcBeliefs: NpcBeliefsMap, power: PowerType): number {
  let sum = 0;
  for (const id of NPC_IDS) {
    const mem = npcBeliefs[id];
    if (mem.hypothesis === power && mem.isBeliever) {
      sum += mem.conviction;
    }
  }
  return sum;
}

function pickStrongestEligiblePower(
  counts: BelieverCounts,
  npcBeliefs: NpcBeliefsMap,
  preferredRecent: MythHypothesis,
): PowerType | null {
  const eligible = POWER_TYPES.filter(
    (p) => counts[p] >= MANIFESTATION_BELIEVER_COUNT,
  );
  if (eligible.length === 0) {
    return null;
  }
  eligible.sort((a, b) => {
    if (counts[b] !== counts[a]) {
      return counts[b] - counts[a];
    }
    const sumB = summedConvictionFor(npcBeliefs, b);
    const sumA = summedConvictionFor(npcBeliefs, a);
    if (sumB !== sumA) {
      return sumB - sumA;
    }
    if (a === preferredRecent) return -1;
    if (b === preferredRecent) return 1;
    return 0;
  });
  return eligible[0];
}

function canOverrideActive(
  counts: BelieverCounts,
  active: PowerType,
  challenger: PowerType,
): boolean {
  if (challenger === active) {
    return false;
  }
  const activeCount = counts[active];
  const challengerCount = counts[challenger];
  return (
    challengerCount > activeCount ||
    (challengerCount >= MANIFESTATION_BELIEVER_COUNT &&
      activeCount < MANIFESTATION_BELIEVER_COUNT)
  );
}

function startHunterAlert(
  state: BeliefState,
  nowMs: number,
  resetToNone: boolean,
): void {
  if (resetToNone) {
    state.hunterAdaptation = {
      equippedCounter: "NONE",
      alertProgress: 0,
      alertStartedAtMs: nowMs,
      counterArmedAtMs: null,
    };
  }
}

export function doubtHintMatches(
  storedHint: string,
  fulfilledHint: string | null | undefined,
): boolean {
  const normA = storedHint.trim().toLowerCase();
  const normB = (fulfilledHint ?? "").trim().toLowerCase();
  if (normA.length < 4 || normB.length < 4) {
    return false;
  }
  const stopWords = new Set(["the", "and", "for", "with", "near", "from", "into", "that", "this"]);
  const tokensA = new Set(
    normA
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !stopWords.has(t)),
  );
  const tokensB = normB
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));
  if (tokensA.size === 0 || tokensB.length === 0) {
    return false;
  }
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) {
    return true;
  }
  let overlap = 0;
  for (const tok of tokensB) {
    if (tokensA.has(tok)) {
      overlap += 1;
    }
  }
  return overlap >= 1;
}

function finalizeMorph(
  state: BeliefState,
  nextPower: PowerType,
  nowMs: number,
  model: string,
  source: InferenceSource,
  latencyMs: number,
  actorIds: NpcId[],
): void {
  state.activeTransformation = nextPower;
  state.pendingTransformation = null;
  state.pendingMorphAtMs = null;
  state.resonanceLockedUntilMs = nowMs + RESONANCE_LOCK_MS;
  startHunterAlert(state, nowMs, true);
  state.causalityChain = appendCausality(state.causalityChain, {
    id: `manifest-${nowMs}-${nextPower}`,
    atMs: nowMs,
    type: "MANIFEST",
    actorIds: actorIds.length > 0 ? actorIds : ["baker"],
    sensoryTags: [],
    summary: `Three believers crowned ${nextPower.replace(/_/g, " ")}.`,
    model,
    latencyMs,
    source,
    hypothesisAfter: nextPower,
    convictionAfter: 1,
  });
}

function updateHunterEscalation(
  state: BeliefState,
  nowMs: number,
  model = "belief-reducer",
  source: InferenceSource = "FALLBACK_DETERMINISTIC",
): void {
  if (!state.activeTransformation) {
    return;
  }
  if (state.hunterAdaptation.equippedCounter !== "NONE") {
    return;
  }
  const started = state.hunterAdaptation.alertStartedAtMs;
  if (started === null) {
    state.hunterAdaptation.alertStartedAtMs = nowMs;
    state.hunterAdaptation.alertProgress = 0;
    return;
  }
  const guardMemory = state.npcBeliefs.guard;
  const guardBelievesActive =
    guardMemory.isBeliever &&
    guardMemory.hypothesis === state.activeTransformation;
  const speedMultiplier = guardBelievesActive ? GUARD_ESCALATION_MULTIPLIER : 1.0;
  const elapsed = Math.max(0, nowMs - started);
  const progress = clamp01((elapsed * speedMultiplier) / HUNTER_ESCALATION_MS);
  state.hunterAdaptation.alertProgress = progress;
  if (progress >= 1.0) {
    const counter = POWER_TO_COUNTER[state.activeTransformation];
    state.hunterAdaptation.equippedCounter = counter;
    state.hunterAdaptation.counterArmedAtMs = nowMs;
    state.causalityChain = appendCausality(state.causalityChain, {
      id: `hunter-${nowMs}-${counter}`,
      atMs: nowMs,
      type: "HUNTER_ADAPT",
      actorIds: ["guard"],
      sensoryTags: [],
      summary: `Hunter armed ${counter.replace(/_/g, " ")} at the rack.`,
      model,
      latencyMs: 0,
      source,
      hypothesisAfter: state.activeTransformation,
      convictionAfter: progress,
    });
  }
}

export function flushPendingTransformation(
  state: BeliefState,
  nowMs: number,
  playerActionInFlight = false,
): BeliefState {
  const next = cloneBelief(state);
  next.believerCounts = computeBelieverCounts(next.npcBeliefs);

  if (next.pendingTransformation !== null && next.pendingMorphAtMs !== null) {
    const pending = next.pendingTransformation;
    const stillValid =
      next.activeTransformation === null
        ? next.believerCounts[pending] >= MANIFESTATION_BELIEVER_COUNT
        : canOverrideActive(next.believerCounts, next.activeTransformation, pending);

    if (!stillValid) {
      next.pendingTransformation = null;
      next.pendingMorphAtMs = null;
    } else if (nowMs >= next.pendingMorphAtMs && !playerActionInFlight) {
      const believers = NPC_IDS.filter(
        (id) => next.npcBeliefs[id].isBeliever && next.npcBeliefs[id].hypothesis === pending,
      );
      finalizeMorph(
        next,
        pending,
        nowMs,
        "belief-reducer",
        "FALLBACK_DETERMINISTIC",
        0,
        believers,
      );
    }
  }

  updateHunterEscalation(next, nowMs);
  return next;
}

function evaluateTransformations(
  state: BeliefState,
  nowMs: number,
  preferredRecent: MythHypothesis,
  playerActionInFlight: boolean,
  model: string,
  source: InferenceSource,
  latencyMs: number,
): void {
  state.believerCounts = computeBelieverCounts(state.npcBeliefs);

  // Cancel any pending morph if it fell below override threshold
  if (state.pendingTransformation !== null) {
    const pending = state.pendingTransformation;
    const stillValid =
      state.activeTransformation === null
        ? state.believerCounts[pending] >= MANIFESTATION_BELIEVER_COUNT
        : canOverrideActive(state.believerCounts, state.activeTransformation, pending);
    if (!stillValid) {
      state.pendingTransformation = null;
      state.pendingMorphAtMs = null;
    }
  }

  if (state.activeTransformation === null) {
    const winner = pickStrongestEligiblePower(
      state.believerCounts,
      state.npcBeliefs,
      preferredRecent,
    );
    if (winner !== null) {
      const believers = NPC_IDS.filter(
        (id) => state.npcBeliefs[id].isBeliever && state.npcBeliefs[id].hypothesis === winner,
      );
      if (playerActionInFlight) {
        state.pendingTransformation = winner;
        state.pendingMorphAtMs = nowMs;
      } else {
        finalizeMorph(state, winner, nowMs, model, source, latencyMs, believers);
      }
    }
    return;
  }

  // Already transformed: check lock window + override rule
  if (nowMs < state.resonanceLockedUntilMs) {
    return;
  }

  const active = state.activeTransformation;
  const challengers = POWER_TYPES.filter((p) =>
    canOverrideActive(state.believerCounts, active, p),
  );
  if (challengers.length === 0) {
    return;
  }

  challengers.sort((a, b) => {
    if (state.believerCounts[b] !== state.believerCounts[a]) {
      return state.believerCounts[b] - state.believerCounts[a];
    }
    const sumDiff =
      summedConvictionFor(state.npcBeliefs, b) -
      summedConvictionFor(state.npcBeliefs, a);
    if (sumDiff !== 0) return sumDiff;
    if (a === preferredRecent) return -1;
    if (b === preferredRecent) return 1;
    return 0;
  });
  const topChallenger = challengers[0];

  if (state.pendingTransformation === topChallenger && state.pendingMorphAtMs !== null) {
    if (nowMs >= state.pendingMorphAtMs && !playerActionInFlight) {
      const believers = NPC_IDS.filter(
        (id) =>
          state.npcBeliefs[id].isBeliever &&
          state.npcBeliefs[id].hypothesis === topChallenger,
      );
      finalizeMorph(state, topChallenger, nowMs, model, source, latencyMs, believers);
    }
    return;
  }

  // Start 4,000ms poster-crack warning telegraph
  state.pendingTransformation = topChallenger;
  state.pendingMorphAtMs = nowMs + CRACK_TELEGRAPH_MS;
  state.causalityChain = appendCausality(state.causalityChain, {
    id: `crack-${nowMs}-${topChallenger}`,
    atMs: nowMs,
    type: "CRACK_WARNING",
    actorIds: NPC_IDS.filter(
      (id) =>
        state.npcBeliefs[id].isBeliever &&
        state.npcBeliefs[id].hypothesis === topChallenger,
    ),
    sensoryTags: [],
    summary: `Poster cracking toward ${topChallenger.replace(/_/g, " ")} in 4s.`,
    model,
    latencyMs,
    source,
    hypothesisAfter: topChallenger,
    convictionAfter: 1,
  });
}

export interface WitnessReduceInput {
  state: BeliefState;
  interpretation: WitnessInterpretation;
  sensoryTags: string[];
  witnessClarity: number;
  fulfilledDoubtHint?: string | null;
  nowMs: number;
  model: string;
  latencyMs: number;
  source: InferenceSource;
  playerActionInFlight?: boolean;
}

export function applyWitnessInterpretation(
  input: WitnessReduceInput,
): BeliefState {
  // Always flush expired pending morph before applying a new event
  const next = flushPendingTransformation(
    input.state,
    input.nowMs,
    input.playerActionInFlight ?? false,
  );

  const { interpretation } = input;
  const npcId = interpretation.npcId;
  const prev = next.npcBeliefs[npcId];

  const isDoubtFulfilled = doubtHintMatches(
    prev.scepticDoubtHint,
    input.fulfilledDoubtHint,
  );

  let nextHypothesis: MythHypothesis = interpretation.dominantHypothesis;
  let nextConviction = clamp01(interpretation.conviction);

  // Guard scepticism clamp: first direct rumour with clarity >= 0.4 caps single-incident delta at +0.55
  if (
    npcId === "guard" &&
    input.witnessClarity >= 0.4 &&
    prev.priorRumours === 0 &&
    !isDoubtFulfilled
  ) {
    const maxAllowed = prev.conviction + GUARD_FIRST_WITNESS_MAX_DELTA;
    if (nextConviction > maxAllowed) {
      nextConviction = clamp01(maxAllowed);
    }
  }

  // Doubt-fulfilment spike: +0.50 conviction clamped to 1.0
  if (isDoubtFulfilled) {
    const base = Math.max(prev.conviction, nextConviction);
    nextConviction = clamp01(base + DOUBT_FULFILMENT_SPIKE);
    if (nextHypothesis === "MUNDANE" && prev.hypothesis !== "MUNDANE") {
      nextHypothesis = prev.hypothesis;
    }
  }

  // Keep memory consistent with non-believer/believer threshold
  const believer = isNpcBeliever(nextHypothesis, nextConviction);

  next.npcBeliefs[npcId] = {
    hypothesis: nextHypothesis,
    conviction: nextConviction,
    isBeliever: believer,
    lastSummary: interpretation.perceivedNarrative.slice(0, 120),
    sourceChain: pushSourceChain(prev.sourceChain, npcId),
    last3Observations: pushObservation(
      prev.last3Observations,
      interpretation.exaggerationHook,
    ),
    scepticDoubtHint: (interpretation.scepticDoubtHint || prev.scepticDoubtHint).slice(
      0,
      80,
    ),
    priorRumours: prev.priorRumours + 1,
  };

  next.causalityChain = appendCausality(next.causalityChain, {
    id: `${isDoubtFulfilled ? "doubt" : "wit"}-${input.nowMs}-${npcId}`,
    atMs: input.nowMs,
    type: isDoubtFulfilled ? "DOUBT_SPIKE" : "WITNESS",
    actorIds: [npcId],
    sensoryTags: input.sensoryTags,
    summary: (isDoubtFulfilled
      ? `${npcId} saw doubt fulfilled: ${interpretation.spokenBark}`
      : interpretation.spokenBark
    ).slice(0, 120),
    model: input.model,
    latencyMs: input.latencyMs,
    source: input.source,
    hypothesisAfter: nextHypothesis,
    convictionAfter: nextConviction,
  });

  evaluateTransformations(
    next,
    input.nowMs,
    nextHypothesis,
    input.playerActionInFlight ?? false,
    input.model,
    input.source,
    input.latencyMs,
  );
  updateHunterEscalation(next, input.nowMs, input.model, input.source);
  return next;
}

export interface GossipReduceInput {
  state: BeliefState;
  seed: ProceduralVillageSeed;
  exchange: GossipExchange;
  nowMs: number;
  model: string;
  latencyMs: number;
  source: InferenceSource;
  playerActionInFlight?: boolean;
}

export function applyGossipExchange(input: GossipReduceInput): BeliefState {
  // Always flush expired pending morph before applying a new event
  const next = flushPendingTransformation(
    input.state,
    input.nowMs,
    input.playerActionInFlight ?? false,
  );

  const { exchange, seed } = input;
  const listenerId = exchange.listenerId;
  const speakerId = exchange.speakerId;
  const prev = next.npcBeliefs[listenerId];
  const speakerMem = next.npcBeliefs[speakerId];
  const trust = getDirectedTrustMultiplier(seed, speakerId, listenerId);

  let nextHypothesis = exchange.listenerUpdatedHypothesis;
  let nextConviction = clamp01(exchange.listenerUpdatedConviction);

  if (exchange.outcome === "REJECTED") {
    // Rejections cannot spike conviction; keep existing hypothesis if stronger
    if (nextConviction > prev.conviction) {
      nextConviction = prev.conviction;
    }
    if (prev.hypothesis !== "MUNDANE" && nextHypothesis === "MUNDANE") {
      nextHypothesis = prev.hypothesis;
    }
  } else {
    const rawDelta = nextConviction - prev.conviction;
    if (rawDelta > 0) {
      const scaledDelta =
        trust < RIVAL_TRUST_THRESHOLD
          ? rawDelta * RIVAL_CONVICTION_SCALE
          : rawDelta * Math.min(1.25, Math.max(0.7, trust));
      nextConviction = clamp01(prev.conviction + scaledDelta);
    }
  }

  const believer = isNpcBeliever(nextHypothesis, nextConviction);
  const mergedChain = [...speakerMem.sourceChain, listenerId]
    .filter((id, idx, arr) => arr.indexOf(id) === idx)
    .slice(-6);

  next.npcBeliefs[listenerId] = {
    hypothesis: nextHypothesis,
    conviction: nextConviction,
    isBeliever: believer,
    lastSummary: exchange.mutatedRumourSummary.slice(0, 120),
    sourceChain: mergedChain,
    last3Observations: pushObservation(
      prev.last3Observations,
      exchange.mutatedRumourSummary,
    ),
    scepticDoubtHint: prev.scepticDoubtHint,
    priorRumours: prev.priorRumours + 1,
  };

  if (exchange.wantedPosterEpithet.trim().length > 0 && nextHypothesis !== "MUNDANE") {
    next.latestPosterEpithet = exchange.wantedPosterEpithet.slice(0, 42);
  }

  next.causalityChain = appendCausality(next.causalityChain, {
    id: `gos-${input.nowMs}-${speakerId}-${listenerId}`,
    atMs: input.nowMs,
    type: "GOSSIP",
    actorIds: [speakerId, listenerId],
    sensoryTags: [],
    summary: exchange.mutatedRumourSummary.slice(0, 120),
    model: input.model,
    latencyMs: input.latencyMs,
    source: input.source,
    hypothesisAfter: nextHypothesis,
    convictionAfter: nextConviction,
  });

  evaluateTransformations(
    next,
    input.nowMs,
    nextHypothesis,
    input.playerActionInFlight ?? false,
    input.model,
    input.source,
    input.latencyMs,
  );
  updateHunterEscalation(next, input.nowMs, input.model, input.source);
  return next;
}

export function tickBeliefTimers(
  state: BeliefState,
  nowMs: number,
  playerActionInFlight = false,
): BeliefState {
  return flushPendingTransformation(state, nowMs, playerActionInFlight);
}
