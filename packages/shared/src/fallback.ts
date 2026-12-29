import {
  DEFAULT_DISTRICT_PROP_SOCKETS,
  NPC_IDS,
  OPENING_PROP_SOCKETS,
  POWER_TYPES,
  PROP_IDS,
  type BeliefState,
  type GossipExchange,
  type GossipOutcome,
  type MythAffinities,
  type MythHypothesis,
  type NpcId,
  type PowerType,
  type ProceduralVillageSeed,
  type PropId,
  type SensoryIncident,
  type ThemePack,
  type WitnessInterpretation,
} from "./schemas.js";

/**
 * 24+ hand-written startled villager barks indexed by NPC role & hypothesis.
 * Every line is <= 12 words, uses concrete nouns, and passes unslop rules.
 */
export const FALLBACK_BARKS: readonly string[] = [
  "Tallow sparks jumped off its snout! Mind the thatch!",
  "Hot soot scorched my apron! Flame-imp haunts the ovens!",
  "My tallow wick popped blue fire! Bring buckets!",
  "Embers rained across the cobbles! Close the shutters!",
  "Sparks hissed beside the brazier! Furnace beast is loose!",
  "Scorched tallow stinks to the steeple! Call the watch!",
  "Soot wings flapped above the flour bin! I heard slate crack!",
  "Canvas snapped tight and something soared past the gable!",
  "Feathers hit my cap from an empty sky! Roof-dweller!",
  "It vaulted clear over the lanterns! Straight onto the eaves!",
  "Upward draft tore my awning! Claws scraped the ridge tile!",
  "Shadow cleared the wall without touching gravel! Fetch nets!",
  "My broom bounced off iron ribs! That creature clangs!",
  "Kettle-hide beast stamped my brass scales flat!",
  "Heavy iron thud shook the forge rack! Steel skin!",
  "Hammers ring hollow off its back! Built like a bell!",
  "Barrel iron splintered against cold plates! Lay traps!",
  "Stone step cracked under one horned boot! Pure iron!",
  "Dry flour parted with zero shadow! Hollow thief!",
  "Ghost dust traced wet prints across my cellar sill!",
  "Latches clicked open in plain lantern light! Nobody stood there!",
  "My mug slid through soot! Air itself lifted it!",
  "White flour hung midair around empty boots! Scatter dust!",
  "Tongs rattled beside cold ash! Unseen hands in the lane!",
  "Loose hook creaked in the wind. Steady the shutters.",
  "Soot clumped near the grate. Sweep before sunrise.",
  "Stray hound tipped the tallow pan again.",
  "Damp draft rattled the latch. Check the iron bolt.",
];

const NPC_BARK_MATRIX: Record<NpcId, Record<MythHypothesis, string>> = {
  baker: {
    FIRE_BREATH: "Hot soot scorched my apron! Flame-imp haunts the ovens!",
    FLIGHT: "Soot wings flapped above the flour bin! I heard slate crack!",
    ARMOUR: "My broom bounced off iron ribs! That creature clangs!",
    INVISIBILITY: "Dry flour parted with zero shadow! Hollow thief!",
    MUNDANE: "Loose hook creaked in the wind. Steady the shutters.",
  },
  child: {
    FIRE_BREATH: "Tallow sparks jumped off its snout! Mind the thatch!",
    FLIGHT: "Canvas snapped tight and something soared past the gable!",
    ARMOUR: "Stone step cracked under one horned boot! Pure iron!",
    INVISIBILITY: "White flour hung midair around empty boots! Scatter dust!",
    MUNDANE: "Stray hound tipped the tallow pan again.",
  },
  guard: {
    FIRE_BREATH: "My tallow wick popped blue fire! Bring buckets!",
    FLIGHT: "Shadow cleared the wall without touching gravel! Fetch nets!",
    ARMOUR: "Barrel iron splintered against cold plates! Lay traps!",
    INVISIBILITY: "Latches clicked open in plain lantern light! Nobody stood there!",
    MUNDANE: "Damp draft rattled the latch. Check the iron bolt.",
  },
  merchant: {
    FIRE_BREATH: "Scorched tallow stinks to the steeple! Call the watch!",
    FLIGHT: "Upward draft tore my awning! Claws scraped the ridge tile!",
    ARMOUR: "Kettle-hide beast stamped my brass scales flat!",
    INVISIBILITY: "My mug slid through soot! Air itself lifted it!",
    MUNDANE: "Soot clumped near the grate. Sweep before sunrise.",
  },
  blacksmith: {
    FIRE_BREATH: "Sparks hissed beside the brazier! Furnace beast is loose!",
    FLIGHT: "It vaulted clear over the lanterns! Straight onto the eaves!",
    ARMOUR: "Hammers ring hollow off its back! Built like a bell!",
    INVISIBILITY: "Tongs rattled beside cold ash! Unseen hands in the lane!",
    MUNDANE: "Loose hook creaked in the wind. Steady the shutters.",
  },
  innkeeper: {
    FIRE_BREATH: "Embers rained across the cobbles! Close the shutters!",
    FLIGHT: "Feathers hit my cap from an empty sky! Roof-dweller!",
    ARMOUR: "Heavy iron thud shook the forge rack! Steel skin!",
    INVISIBILITY: "Ghost dust traced wet prints across my cellar sill!",
    MUNDANE: "Damp draft rattled the latch. Check the iron bolt.",
  },
};

const SENSORY_CUE_WEIGHTS: Array<{
  pattern: RegExp;
  weights: Partial<Record<PowerType, number>>;
}> = [
  {
    pattern: /spark|flame|ember|fire|scorch|tallow|oil|heat|pop|crackl|hiss|sulfur|red|orange|flare|flash|smoke/,
    weights: { FIRE_BREATH: 0.42, INVISIBILITY: 0.08 },
  },
  {
    pattern: /wing|upward|leap|bounce|snap|canvas|awning|air|gust|draft|feather|swoop|glide|roof|high|soar|shadow/,
    weights: { FLIGHT: 0.44, INVISIBILITY: 0.1 },
  },
  {
    pattern: /iron|clang|anvil|steel|heavy|thud|slam|chain|metal|ring|barrel|stone|shatter|brass|hoist|crash|clank/,
    weights: { ARMOUR: 0.46, FIRE_BREATH: 0.05 },
  },
  {
    pattern: /flour|dust|mist|fog|white|cloud|vanish|blank|empty|haze|pale|soot|silent|foot|blur|dim|grey|gray/,
    weights: { INVISIBILITY: 0.46, FLIGHT: 0.1 },
  },
];

const DOUBT_HINTS: Record<MythHypothesis, string> = {
  FIRE_BREATH: "show sparks charring tallow wood",
  FLIGHT: "cross the high awning shadow",
  ARMOUR: "slam heavy iron twice loudly",
  INVISIBILITY: "leave empty boots in flour dust",
  MUNDANE: "cause sparks or iron clatter nearby",
};

const POWER_EPITHETS: Record<PowerType, string[]> = {
  FIRE_BREATH: ["The Cinder Snout", "The Tallow Burner", "The Ember Imp"],
  FLIGHT: ["The Awning Wing", "The Eaves Jumper", "The Ash Flyer"],
  ARMOUR: ["The Kettle Brute", "The Iron Hide", "The Anvil Fiend"],
  INVISIBILITY: ["The Flour Ghost", "The Hollow Boot", "The Soot Shade"],
};

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, Number(n.toFixed(3))));
}

function deterministicHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function buildFallbackWitness(
  theme: ThemePack,
  npcId: NpcId,
  incident: SensoryIncident,
): WitnessInterpretation {
  const persona = theme.npcs[npcId];
  const rawScores: Record<PowerType, number> = {
    FIRE_BREATH: 0.12,
    FLIGHT: 0.12,
    ARMOUR: 0.12,
    INVISIBILITY: 0.12,
  };

  for (const rawTag of incident.sensoryTags) {
    const tag = rawTag.toLowerCase();
    for (const cue of SENSORY_CUE_WEIGHTS) {
      if (cue.pattern.test(tag)) {
        for (const power of POWER_TYPES) {
          const boost = cue.weights[power];
          if (boost) {
            rawScores[power] += boost;
          }
        }
      }
    }
  }

  // Slight motion cue without mapping propId -> power
  if (incident.playerVelocity.vz > 1.2 || incident.playerVelocity.speed > 5.5) {
    rawScores.FLIGHT += 0.14;
  }
  if (incident.noiseRadius > 6.5) {
    rawScores.ARMOUR += 0.1;
  }

  // Multiply by NPC persona biasWeights so the same incident diverges across villagers
  const mythAffinities: MythAffinities = {
    FIRE_BREATH: clamp01(rawScores.FIRE_BREATH * persona.biasWeights.FIRE_BREATH),
    FLIGHT: clamp01(rawScores.FLIGHT * persona.biasWeights.FLIGHT),
    ARMOUR: clamp01(rawScores.ARMOUR * persona.biasWeights.ARMOUR),
    INVISIBILITY: clamp01(rawScores.INVISIBILITY * persona.biasWeights.INVISIBILITY),
  };

  let bestPower: PowerType = "FIRE_BREATH";
  let bestScore = -1;
  for (const power of POWER_TYPES) {
    if (mythAffinities[power] > bestScore) {
      bestScore = mythAffinities[power];
      bestPower = power;
    }
  }

  // Clarity + scepticism determine conviction and whether villager shrugs it off as MUNDANE
  const clarityBoost = 0.25 + incident.witnessClarity * 0.55;
  const rawConviction = bestScore * clarityBoost * (1 - persona.scepticism * 0.38);
  const dominantHypothesis: MythHypothesis =
    rawConviction < 0.24 ? "MUNDANE" : bestPower;
  const conviction =
    dominantHypothesis === "MUNDANE"
      ? clamp01(0.18 + (1 - incident.witnessClarity) * 0.2)
      : clamp01(Math.max(0.32, Math.min(0.88, rawConviction + (npcId === "guard" ? 0.08 : 0.18))));

  const tagsLabel = incident.sensoryTags.slice(0, 3).join(", ");
  const bark = NPC_BARK_MATRIX[npcId][dominantHypothesis];
  const formName =
    dominantHypothesis === "MUNDANE"
      ? "alley vermin"
      : theme.protagonist.forms[dominantHypothesis].name;

  return {
    npcId,
    perceivedNarrative: `${persona.roleName} spotted ${tagsLabel} near ${incident.districtId} and blamed ${formName}.`.slice(
      0,
      180,
    ),
    spokenBark: bark.slice(0, 70),
    dominantHypothesis,
    conviction,
    mythAffinities,
    exaggerationHook: `${tagsLabel} struck ${incident.districtId}`.slice(0, 90),
    urgencyToGossip:
      dominantHypothesis === "MUNDANE"
        ? 0.25
        : clamp01(0.55 + conviction * 0.4),
    scepticDoubtHint: DOUBT_HINTS[dominantHypothesis].slice(0, 80),
  };
}

export function buildFallbackGossip(
  theme: ThemePack,
  belief: BeliefState,
  seed: ProceduralVillageSeed,
  speakerId: NpcId,
  listenerId: NpcId,
  villageName?: string,
): GossipExchange {
  const speaker = belief.npcBeliefs[speakerId];
  const listener = belief.npcBeliefs[listenerId];
  const directedEdge = seed.relationships.find(
    (edge) => edge.from === speakerId && edge.to === listenerId,
  );
  const trust = directedEdge?.trustMultiplier ?? 1.0;

  let outcome: GossipOutcome = "ACCEPTED";
  let updatedHypothesis: MythHypothesis = speaker.hypothesis;
  let updatedConviction = listener.conviction;

  if (speaker.hypothesis === "MUNDANE") {
    outcome = "REJECTED";
    updatedHypothesis = listener.hypothesis;
    updatedConviction = clamp01(Math.max(0.1, listener.conviction - 0.05));
  } else if (trust < 0.7) {
    // Rival edge dampens or distorts rumour
    const roll = deterministicHash(`${speakerId}:${listenerId}:${speaker.priorRumours}`) % 2;
    if (roll === 0) {
      outcome = "REJECTED";
      updatedHypothesis = listener.hypothesis === "MUNDANE" ? "MUNDANE" : listener.hypothesis;
      updatedConviction = clamp01(listener.conviction + 0.08 * trust);
    } else {
      outcome = "DISTORTED_TO_NEW_MYTH";
      const listenerBias = theme.npcs[listenerId].biasWeights;
      let altPower: PowerType = speaker.hypothesis;
      let altScore = -1;
      for (const power of POWER_TYPES) {
        if (power !== speaker.hypothesis && listenerBias[power] > altScore) {
          altScore = listenerBias[power];
          altPower = power;
        }
      }
      updatedHypothesis = altPower;
      updatedConviction = clamp01(Math.max(listener.conviction, 0.36 + speaker.conviction * 0.25 * trust));
    }
  } else if (trust >= 1.1 && speaker.conviction >= 0.55) {
    outcome = "EXAGGERATED";
    updatedHypothesis = speaker.hypothesis;
    updatedConviction = clamp01(Math.max(listener.conviction + 0.28, speaker.conviction * 0.92 + 0.1));
  } else {
    outcome = "ACCEPTED";
    updatedHypothesis = speaker.hypothesis;
    updatedConviction = clamp01(Math.max(listener.conviction + 0.22, speaker.conviction * 0.85));
  }

  const epithetPool =
    updatedHypothesis === "MUNDANE"
      ? ["The Soot Nuisance"]
      : POWER_EPITHETS[updatedHypothesis];
  const epithet =
    epithetPool[deterministicHash(`${speakerId}:${listenerId}:${updatedHypothesis}`) % epithetPool.length];

  const speakerBark = NPC_BARK_MATRIX[speakerId][speaker.hypothesis].slice(0, 75);
  const listenerReply =
    outcome === "REJECTED"
      ? "Fetch tallow proof first. I trust cold eyes."
      : NPC_BARK_MATRIX[listenerId][updatedHypothesis].slice(0, 75);

  const activeVillage = (villageName ?? seed.villageName).trim() || theme.settingName;
  const summary = `${theme.npcs[speakerId].roleName} told ${theme.npcs[listenerId].roleName}: ${epithet} stalks ${activeVillage}.`.slice(
    0,
    120,
  );

  return {
    speakerId,
    listenerId,
    speakerLine: speakerBark,
    listenerReply,
    outcome,
    listenerUpdatedHypothesis: updatedHypothesis,
    listenerUpdatedConviction: updatedConviction,
    mutatedRumourSummary: summary,
    wantedPosterEpithet: epithet.slice(0, 42),
  };
}

const VILLAGE_NAMES: Record<ThemePack["id"], string[]> = {
  "v1-medieval": ["Oakhaven", "Brambleford", "Ashwick", "Tallowmire"],
  "v2-edo-yokai": ["Kurokawa", "Kiriishi", "Akane-cho", "Suzumori"],
  "v3-gaslight": ["Blackfriars Wharf", "Cinder Dock", "Coalhouse Quay", "Bellwether"],
  "v4-atomic-57": ["Sundown Flats", "Mesa Route 9", "Red Rock Diner", "Cactus Spur"],
  "v5-masquerade": ["Isola delle Ombre", "Canal dei Sospiri", "Corte del Vetro", "Riva Nera"],
};

const OMENS = [
  "AUTUMN_GALE",
  "LANTERN_FESTIVAL",
  "DENSE_MIST",
  "ASH_DRIZZLE",
] as const;

const PATROLS = [
  "CLOCKWISE_SWEEP",
  "GATE_HEAVY",
  "MARKET_PINCER",
] as const;

export function buildFallbackSeed(
  theme: ThemePack,
  entropy = `${Date.now()}-${Math.random()}`,
): ProceduralVillageSeed {
  let state = deterministicHash(`${theme.id}:${entropy}`);
  const nextInt = (max: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % max;
  };

  const namePool = VILLAGE_NAMES[theme.id];
  const villageName = namePool[nextInt(namePool.length)].slice(0, 32);
  const omenAtmosphericModifier = OMENS[nextInt(OMENS.length)];
  const hunterPatrolPreset = PATROLS[nextInt(PATROLS.length)];

  // Rotate relationships deterministically per entropy seed
  const offset = nextInt(NPC_IDS.length);
  const rotated = [...NPC_IDS.slice(offset), ...NPC_IDS.slice(0, offset)];
  const trustPattern = [1.35, 0.55, 1.2, 0.6, 1.4, 0.9];
  const reasonPattern = [
    "Shares warm loaves after dusk",
    "Owes coin from last fair",
    "Trades iron nails at dawn",
    "Argued over spilled tallow",
    "Swaps roof rumours nightly",
    "Keeps ledger tabs balanced",
  ];

  const relationships = rotated.map((from, idx) => ({
    from,
    to: rotated[(idx + 1) % rotated.length],
    trustMultiplier: trustPattern[idx],
    reason: reasonPattern[(idx + offset) % reasonPattern.length],
  }));

  // Shuffle non-opening sockets; always pin opening courtyard sockets
  const openingA = theme.setup.openingProps[0] ?? "OIL_LANTERN";
  const openingB = theme.setup.openingProps[1] ?? "FLOUR_SACK_STACK";
  const districtPropLoadout: Array<{ socketId: string; propId: PropId }> = [
    { socketId: OPENING_PROP_SOCKETS[0], propId: openingA },
    { socketId: OPENING_PROP_SOCKETS[1], propId: openingB },
  ];

  for (let i = 2; i < DEFAULT_DISTRICT_PROP_SOCKETS.length; i += 1) {
    const socketId = DEFAULT_DISTRICT_PROP_SOCKETS[i];
    const propId = PROP_IDS[nextInt(PROP_IDS.length)];
    districtPropLoadout.push({ socketId, propId });
  }

  return {
    villageName,
    omenAtmosphericModifier,
    openingLoreLine: `Sparks wake ${villageName} under ${omenAtmosphericModifier.toLowerCase().replace(/_/g, " ")}.`.slice(
      0,
      110,
    ),
    relationships,
    districtPropLoadout,
    hunterPatrolPreset,
  };
}
