import {
  DEFAULT_DISTRICT_PROP_SOCKETS,
  NPC_IDS,
  OPENING_PROP_SOCKETS,
  PROP_IDS,
  UNSLOP_SYSTEM_BLOCK,
  getDirectedTrustMultiplier,
  type BeliefState,
  type NpcId,
  type PowerType,
  type ProceduralVillageSeed,
  type SensoryIncident,
  type ThemePack,
} from "@wanted/shared";

export function buildSeedSystemPrompt(theme: ThemePack): string {
  return [
    `Generate a procedural run seed for "${theme.title}" (${theme.settingName}).`,
    `Create 6 directed relationship edges among: ${NPC_IDS.join(", ")}.`,
    "Mix allies (1.15-1.5) and rivals (0.35-0.65) with concise concrete grudge or kinship reasons (<=8 words).",
    `Assign props from: ${PROP_IDS.join(", ")}. Keep villageName and openingLoreLine crisp.`,
    `Pin ${OPENING_PROP_SOCKETS[0]} -> ${theme.setup.openingProps[0] ?? "OIL_LANTERN"} and ${OPENING_PROP_SOCKETS[1]} -> ${theme.setup.openingProps[1] ?? "FLOUR_SACK_STACK"}.`,
    `Populate sockets from: ${DEFAULT_DISTRICT_PROP_SOCKETS.join(", ")}.`,
    UNSLOP_SYSTEM_BLOCK,
    "Return JSON strictly matching the schema.",
  ].join("\n");
}

export function buildSeedUserPrompt(theme: ThemePack, entropy: string): string {
  return JSON.stringify({
    setting: theme.settingName,
    subtitle: theme.subtitle,
    entropy,
    npcRoles: Object.fromEntries(
      NPC_IDS.map((id) => [id, theme.npcs[id].roleName]),
    ),
    availableSockets: DEFAULT_DISTRICT_PROP_SOCKETS,
    requiredOpening: [
      { socketId: OPENING_PROP_SOCKETS[0], propId: theme.setup.openingProps[0] ?? "OIL_LANTERN" },
      { socketId: OPENING_PROP_SOCKETS[1], propId: theme.setup.openingProps[1] ?? "FLOUR_SACK_STACK" },
    ],
  });
}

export function buildWitnessSystemPrompt(
  theme: ThemePack,
  villageName?: string,
): string {
  const activeVillage = villageName?.trim() || theme.settingName;
  return [
    `You interpret one raw physical disturbance witnessed by a villager in "${activeVillage}".`,
    "Interpret purely from physical sensory tags, witness clarity, speed, noise radius, prior memories, and the villager's occupation biases.",
    "Multiple explanations can fit the same clues (FIRE_BREATH, FLIGHT, ARMOUR, INVISIBILITY, or MUNDANE). Let the villager's fears and biasWeights tilt their guess naturally.",
    "Never copy or output raw internal enum lists in spokenBark.",
    "Set scepticDoubtHint to a brief concrete physical stunt that would erase this villager's remaining doubt (max 80 chars).",
    theme.npcDialectRules,
    UNSLOP_SYSTEM_BLOCK,
    "Return JSON strictly matching the schema.",
  ].join("\n");
}

export function buildWitnessUserPrompt(
  theme: ThemePack,
  belief: BeliefState,
  npcId: NpcId,
  incident: SensoryIncident,
  villageName?: string,
): string {
  const persona = theme.npcs[npcId];
  const memory = belief.npcBeliefs[npcId];
  const activeVillage = villageName?.trim() || theme.settingName;
  return JSON.stringify({
    villageName: activeVillage,
    npcId,
    role: persona.roleName,
    dialectNote: persona.dialectNote,
    scepticism: persona.scepticism,
    biasWeights: persona.biasWeights,
    priorBelief: {
      hypothesis: memory.hypothesis,
      conviction: memory.conviction,
      priorRumours: memory.priorRumours,
      last3Observations: memory.last3Observations,
      storedDoubtHint: memory.scepticDoubtHint,
    },
    activeVillageMyth: belief.activeTransformation,
    sensoryEvidence: {
      sensoryTags: incident.sensoryTags,
      playerVelocity: incident.playerVelocity,
      witnessClarity: incident.witnessClarity,
      districtId: incident.districtId,
      noiseRadius: incident.noiseRadius,
      elapsedMs: incident.elapsedMs,
      fulfilledDoubtHint: incident.fulfilledDoubtHint ?? null,
    },
  });
}

export function buildGossipSystemPrompt(
  theme: ThemePack,
  villageName?: string,
): string {
  const activeVillage = villageName?.trim() || theme.settingName;
  return [
    `You write one hurried rumour exchange between two villagers in "${activeVillage}".`,
    "Use the directed trustMultiplier (speaker -> listener). High trust (>=1.1) encourages ACCEPTED or EXAGGERATED. Low trust (<0.7) encourages REJECTED or DISTORTED_TO_NEW_MYTH leaning toward the listener's own biasWeights.",
    "Keep speakerLine and listenerReply startled, concrete, and under 12 words each.",
    "wantedPosterEpithet must be a punchy 2-4 word folk title suitable for a Wanted broadsheet (max 42 chars).",
    theme.npcDialectRules,
    UNSLOP_SYSTEM_BLOCK,
    "Return JSON strictly matching the schema.",
  ].join("\n");
}

export function buildGossipUserPrompt(
  theme: ThemePack,
  seed: ProceduralVillageSeed,
  belief: BeliefState,
  speakerId: NpcId,
  listenerId: NpcId,
  districtId: string,
  villageName?: string,
): string {
  const trustMultiplier = getDirectedTrustMultiplier(seed, speakerId, listenerId);
  const edge = seed.relationships.find(
    (entry) => entry.from === speakerId && entry.to === listenerId,
  );
  const activeVillage = (villageName ?? seed.villageName).trim() || theme.settingName;
  return JSON.stringify({
    villageName: activeVillage,
    districtId,
    omen: seed.omenAtmosphericModifier,
    directedTrust: {
      from: speakerId,
      to: listenerId,
      trustMultiplier,
      reason: edge?.reason ?? "Neutral town acquaintance",
    },
    speaker: {
      id: speakerId,
      role: theme.npcs[speakerId].roleName,
      dialectNote: theme.npcs[speakerId].dialectNote,
      hypothesis: belief.npcBeliefs[speakerId].hypothesis,
      conviction: belief.npcBeliefs[speakerId].conviction,
      lastSummary: belief.npcBeliefs[speakerId].lastSummary,
      last3Observations: belief.npcBeliefs[speakerId].last3Observations,
    },
    listener: {
      id: listenerId,
      role: theme.npcs[listenerId].roleName,
      dialectNote: theme.npcs[listenerId].dialectNote,
      scepticism: theme.npcs[listenerId].scepticism,
      biasWeights: theme.npcs[listenerId].biasWeights,
      hypothesis: belief.npcBeliefs[listenerId].hypothesis,
      conviction: belief.npcBeliefs[listenerId].conviction,
      last3Observations: belief.npcBeliefs[listenerId].last3Observations,
    },
  });
}

export function buildPosterArtPrompt(
  theme: ThemePack,
  power: PowerType,
  epithet: string,
): string {
  const form = theme.protagonist.forms[power];
  return [
    theme.posterPromptStyle,
    `Subject: ${form.visual}. Inspired by village rumour "${epithet}".`,
    "Centered portrait inside a decorative printed border, strong silhouette, zero text or letters inside the artwork.",
  ].join(" ");
}
