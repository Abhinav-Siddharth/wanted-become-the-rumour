import {
  NPC_IDS,
  tickBeliefTimers,
  type BeliefState,
  type InferenceMeta,
  type MythHypothesis,
  type NpcId,
  type PatrolPreset,
  type PowerType,
  type ProceduralVillageSeed,
  type SensoryIncident,
  type ThemePack,
} from "@wanted/shared";
import type { TelemetryRecord, WantedApiClient } from "../api/client.js";
import type { WantedAudioEngine } from "../audio/audioEngine.js";
import {
  NPC_PATROL_ROUTES,
  buildExits,
  buildPropsFromSeed,
  buildVillageMap,
  circleIntersectsRect,
  collectStaticObstacles,
  getDistrictAt,
  getHunterSpawnList,
  hasLineOfSight,
  resolveWorldCollision,
  type ObstacleSet,
  type SolidCircleObstacle,
  type SolidRectObstacle,
} from "./map.js";
import {
  METER_PX,
  type AcousticRing,
  type BellState,
  type BrassKeyState,
  type CounterHazardState,
  type DifficultyId,
  type EavesdropBannerState,
  type ExitState,
  type FloatingPopupState,
  type HideoutState,
  type HunterActorState,
  type InteractableHint,
  type MapPropState,
  type NightLevel,
  type NpcActorState,
  type ParticleState,
  type PosterCinematicState,
  type PowerBurstVisual,
  type RunObjectiveStatus,
  type SceneId,
  type SceneTransitionState,
  type VariantHooks,
  type VillageMapData,
  type WardSealState,
  type WatchtowerBeamState,
  type WhisperThread,
  type WorldSnapshot,
} from "./types.js";

const PLAYER_RADIUS = 14;
const PLAYER_BASE_SPEED = 178;
const PLAYER_ACCEL = 1550;
const PLAYER_DECEL = 1250;
const ROLL_SPEED = 335;
const ROLL_DURATION_MS = 240;
const ROLL_IFRAMES_MS = 220;
const STAMINA_RECHARGE_MS = 3000;
const MAX_STAMINA = 2;
const GOSSIP_PROXIMITY_PX = 3.5 * METER_PX;
const GOSSIP_PAUSE_MS = 3000;
const WITNESS_FREEZE_MS = 900;
const CINEMATIC_REAL_MS = 1400;
const CINEMATIC_TIME_SCALE = 0.15;
const SUNRISE_MS = 180_000;
const INTERACT_RANGE_PX = 76;
const HIDEOUT_INTERACT_PX = 74;
const SEAL_SPACE_RANGE_PX = 165;
const SEAL_INTERACT_PX = 84;
const KEY_AUTO_PICKUP_PX = 44;
const KEY_INTERACT_PX = 72;
const SCENE_TRANSITION_MS = 1650;
const SPAWN_GRACE_MS = 3500;
const WATCHTOWER_CENTER_X = 840;
const WATCHTOWER_CENTER_Y = 500;
const WATCHTOWER_ORBIT_RX = 340;
const WATCHTOWER_ORBIT_RY = 210;
const WATCHTOWER_RADIUS = 105;
const MAX_POPUPS = 12;

const POWER_COLORS: Record<PowerType | "MUNDANE", string> = {
  FIRE_BREATH: "#e86428",
  FLIGHT: "#4ea8c4",
  ARMOUR: "#b89f6a",
  INVISIBILITY: "#8b72b5",
  MUNDANE: "#c9b89c",
};

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "near", "from", "into", "that", "this", "see", "saw", "show", "need", "needs",
]);

interface HunterRuntimeState {
  waypoints: Array<{ x: number; y: number }>;
  wpIdx: number;
  trapCooldownMs: number;
  counterCooldownMs: number;
  revealChargeMs: number;
  stuckMs: number;
}

function normalizeAngleDiff(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

function findFulfilledDoubtToken(
  storedHint: string,
  sensoryTags: string[],
  districtId: string,
): string | null {
  if (!storedHint || storedHint.trim().length < 3) return null;
  const hintTokens = storedHint
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  if (hintTokens.length === 0) return null;

  const incidentText = [...sensoryTags, districtId].join(" ").toLowerCase();
  const incidentTokens = new Set(
    incidentText.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOP_WORDS.has(t)),
  );
  for (const tok of hintTokens) {
    if (incidentTokens.has(tok)) {
      return tok;
    }
  }
  return null;
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export interface SimulationCallbacks {
  onSnapshot: (snapshot: WorldSnapshot) => void;
  onManifest: (power: PowerType, epithet: string) => void;
  onPosterArtReady: (imageDataUrl: string | null, epithet: string) => void;
  onPhaseChange: (phase: WorldSnapshot["phase"], reason?: string, exitLabel?: string | null) => void;
  onCrackWarning: () => void;
}

export class WantedSimulation {
  private theme: ThemePack;
  private hooks: VariantHooks;
  private api: WantedApiClient;
  private audio: WantedAudioEngine;
  private callbacks: SimulationCallbacks;

  private map: VillageMapData;
  private staticObstacles: ObstacleSet;
  private paused = false;
  private aimGuideEnabled = true;
  private seed: ProceduralVillageSeed | null = null;
  private belief: BeliefState;
  private phase: WorldSnapshot["phase"] = "title";
  private endReason = "";
  private escapedExitLabel: string | null = null;

  private clockRemainingMs = SUNRISE_MS;
  private elapsedMs = 0;
  private sceneGraceMs = SPAWN_GRACE_MS;
  private difficulty: DifficultyId = "hunted";
  private scene: SceneId = 1;
  private level: NightLevel = 1;
  private startingScene: SceneId = 1;
  private wardsBreached = 0;
  private sealsBrokenTotal = 0;
  private peakStreak = 0;

  private manifestedPowers = new Set<PowerType>();
  private doubtsFulfilledCount = 0;
  private witnessesTriggeredCount = 0;
  private lastWallMs = Date.now();
  private lastHudPushMs = 0;
  private lastActivePower: PowerType | null = null;
  private lastPendingPower: PowerType | null = null;
  private posterArtCallsSent = 0;
  private requestedPosterPowers = new Set<PowerType>();

  private keys = new Set<string>();
  private eavesdropActive = false;
  private inFlightGossip: { speakerId: NpcId; listenerId: NpcId } | null = null;

  private player = {
    x: 410,
    y: 455,
    z: 0,
    vx: 0,
    vy: 0,
    facingX: 1,
    facingY: 0,
    aimDirX: 1,
    aimDirY: 0,
    aimWorldX: 490,
    aimWorldY: 435,
    lastMouseAimMs: -10_000,
    inCrowdBlend: false,
    hidden: false,
    dashing: false,
    bobPhase: 0,
    squash: 1,
    leanAngle: 0,
    squeakCooldownMs: 0,
    powerCooldownMs: 0,
    dashTimerMs: 0,
    flightTimerMs: 0,
    invisTimerMs: 0,
    slowedMs: 0,
    nettedMs: 0,
    revealedMs: 0,
    squeakLabelTimerMs: 0,
    hearts: 3,
    maxHearts: 3,
    invulnMs: 0,
    stamina: MAX_STAMINA,
    maxStamina: MAX_STAMINA,
    staminaRechargeMs: 0,
    rolling: false,
    rollTimerMs: 0,
    rollIFramesMs: 0,
    rollDirX: 1,
    rollDirY: 0,
    rollCloseCallAwarded: false,
    hiddenInId: null as string | null,
    hasBrassKey: false,
    mischiefStreak: 0,
    mischiefTimerMs: 0,
    scamperDustTimerMs: 0,
    hazardPopupCooldownMs: 0,
  };

  private props: MapPropState[] = [];
  private exits: ExitState[] = [];
  private seals: WardSealState[] = [];
  private hideouts: HideoutState[] = [];
  private hazards: CounterHazardState[] = [];
  private brassKey: BrassKeyState | null = null;
  private watchtower: WatchtowerBeamState | null = null;
  private bell: BellState;
  private npcs: NpcActorState[] = [];
  private npcWaypointIdx = new Map<NpcId, number>();
  private npcInvestigateTarget = new Map<NpcId, { x: number; y: number; timerMs: number }>();
  private npcWitnessCooldown = new Map<NpcId, number>();
  private npcGossipCooldown = new Map<NpcId, number>();
  private npcStuckMs = new Map<NpcId, number>();
  private lastArmedCounter: string = "NONE";

  private hunters: HunterActorState[] = [];
  private hunterRuntime = new Map<string, HunterRuntimeState>();
  private hornAlertMs = 0;
  private hitStopMs = 0;
  private sceneTransition: SceneTransitionState | null = null;

  private whispers: WhisperThread[] = [];
  private rings: AcousticRing[] = [];
  private popups: FloatingPopupState[] = [];
  private particles: ParticleState[] = [];
  private powerBursts: PowerBurstVisual[] = [];
  private cameraShake = 0;
  private cinematic: PosterCinematicState | null = null;
  private eavesdropBanner: EavesdropBannerState = {
    active: false,
    speakerId: null,
    listenerId: null,
    speakerLine: "",
    listenerReply: "",
    doubtHint: "",
    fulfilledFlashMs: 0,
  };
  private seqCounter = 0;
  private pendingGossipPairs = new Map<string, number>();

  constructor(
    theme: ThemePack,
    hooks: VariantHooks,
    api: WantedApiClient,
    audio: WantedAudioEngine,
    initialBelief: BeliefState,
    callbacks: SimulationCallbacks,
  ) {
    this.theme = theme;
    this.hooks = hooks;
    this.api = api;
    this.audio = audio;
    this.belief = initialBelief;
    this.callbacks = callbacks;

    this.map = buildVillageMap(theme, 1);
    this.staticObstacles = collectStaticObstacles(this.map);
    this.bell = { ...this.map.bell, ringTimerMs: 0, distractWindowMs: 0, cooldownMs: 0 };
    this.props = buildPropsFromSeed(this.map, theme, null);
    this.exits = buildExits(this.map, theme);
    this.seals = this.createSealsFromMap(this.map);
    this.hideouts = this.createHideoutsFromMap(this.map);
    this.brassKey = this.createBrassKeyFromMap(this.map);
    this.watchtower = this.createWatchtowerFromMap(this.map);
    this.spawnHunters("CLOCKWISE_SWEEP", 1);
    this.npcs = this.createInitialNpcs();
    this.attachDebugHandle();
  }

  public getHunters(): HunterActorState[] {
    return this.hunters;
  }

  public getSeals(): WardSealState[] {
    return this.seals;
  }

  public getHideouts(): HideoutState[] {
    return this.hideouts;
  }

  private getMaxHearts(): number {
    if (this.difficulty === "storybook") return 4;
    if (this.difficulty === "hunted") return 3;
    return 2;
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.lastWallMs = Date.now();
    this.pushSnapshot(true);
  }

  public setAimGuideEnabled(enabled: boolean): void {
    this.aimGuideEnabled = enabled;
  }

  public setAimWorldTarget(wx: number, wy: number): void {
    this.player.aimWorldX = wx;
    this.player.aimWorldY = wy;
    this.player.lastMouseAimMs = this.elapsedMs;
    const dx = wx - this.player.x;
    const dy = wy - this.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 4) {
      this.player.aimDirX = dx / dist;
      this.player.aimDirY = dy / dist;
      if (Math.hypot(this.player.vx, this.player.vy) < 18 && !this.player.rolling) {
        this.player.facingX = this.player.aimDirX;
        this.player.facingY = this.player.aimDirY;
      }
    }
  }

  private buildDynamicObstacles(opts?: { ignoreHideoutId?: string | null; ignorePlayerInside?: boolean }): ObstacleSet {
    const rects: SolidRectObstacle[] = [];
    const circles: SolidCircleObstacle[] = [];

    for (const s of this.seals) {
      if (!s.broken) {
        circles.push({ x: s.x, y: s.y, r: 19, blocksFlight: false });
      }
    }

    for (const h of this.hideouts) {
      if (h.occupied && opts?.ignorePlayerInside !== false) continue;
      if (opts?.ignoreHideoutId && h.id === opts.ignoreHideoutId) continue;
      if (h.kind === "barrel") {
        circles.push({ x: h.x, y: h.y, r: 17, blocksFlight: false });
      } else if (h.kind === "hay_cart") {
        rects.push({ x: h.x - 25, y: h.y - 17, w: 50, h: 34, blocksFlight: false });
      } else {
        rects.push({ x: h.x - 21, y: h.y - 15, w: 42, h: 30, blocksFlight: false });
      }
    }

    for (const p of this.props) {
      if (!p.toppled) {
        circles.push({ x: p.x, y: p.y, r: 13, blocksFlight: false });
      }
    }

    return { rects, circles };
  }

  private computeStartingClockMs(): number {
    const base =
      this.difficulty === "storybook"
        ? 240_000
        : this.difficulty === "witch_hunt"
          ? 150_000
          : this.difficulty === "nightmare"
            ? 120_000
            : SUNRISE_MS;
    const levelPenalty = this.startingScene === 3 ? 25_000 : this.startingScene === 2 ? 15_000 : 0;
    return Math.max(90_000, base - levelPenalty);
  }

  private getHunterSpeedScale(): number {
    if (this.difficulty === "storybook") return 0.78;
    if (this.difficulty === "witch_hunt") return 1.18;
    if (this.difficulty === "nightmare") return 1.28;
    return 1.0;
  }

  private getHunterSightScale(): number {
    if (this.difficulty === "storybook") return 0.85;
    if (this.difficulty === "witch_hunt") return 1.15;
    if (this.difficulty === "nightmare") return 1.25;
    return 1.0;
  }

  private createSealsFromMap(map: VillageMapData): WardSealState[] {
    return (map.sealSpecs ?? []).map((spec) => ({
      id: spec.id,
      label: spec.label,
      x: spec.x,
      y: spec.y,
      hp: 100,
      maxHp: 100,
      broken: false,
      flashMs: 0,
    }));
  }

  private createHideoutsFromMap(map: VillageMapData): HideoutState[] {
    return (map.hideoutSpecs ?? []).map((spec) => ({
      id: spec.id,
      kind: spec.kind,
      label: spec.label,
      x: spec.x,
      y: spec.y,
      occupied: false,
      wobbleMs: 0,
      compromised: false,
    }));
  }

  private createBrassKeyFromMap(map: VillageMapData): BrassKeyState | null {
    if (!map.brassKeyPos) return null;
    return { x: map.brassKeyPos.x, y: map.brassKeyPos.y, collected: false };
  }

  private createWatchtowerFromMap(map: VillageMapData): WatchtowerBeamState | null {
    if (!map.hasWatchtower) return null;
    return {
      x: WATCHTOWER_CENTER_X + WATCHTOWER_ORBIT_RX,
      y: WATCHTOWER_CENTER_Y,
      radius: WATCHTOWER_RADIUS,
      angle: 0,
      alertTriggeredMs: 0,
    };
  }

  private spawnHunters(preset: PatrolPreset, scene: SceneId): void {
    const specs = getHunterSpawnList(preset, scene, this.difficulty);
    this.hunterRuntime.clear();
    this.hunters = specs.map((spec) => {
      const isSentinel = spec.archetype === "sentinel";
      const isTrapper = spec.archetype === "trapper";
      this.hunterRuntime.set(spec.id, {
        waypoints: spec.waypoints,
        wpIdx: spec.waypoints.length > 1 ? 1 : 0,
        trapCooldownMs: isTrapper ? 2400 : 0,
        counterCooldownMs: 0,
        revealChargeMs: 0,
        stuckMs: 0,
      });
      return {
        id: spec.id,
        archetype: spec.archetype,
        x: spec.x,
        y: spec.y,
        facingX: -1,
        facingY: 0,
        sightRange: isSentinel ? 285 : isTrapper ? 245 : 255,
        sightHalfAngleRad: isSentinel ? 0.92 : isTrapper ? 0.65 : 0.68,
        mode: "patrol",
        equippedCounter: this.belief.hunterAdaptation.equippedCounter,
        alertProgress: this.belief.hunterAdaptation.alertProgress,
        targetRackPower: null,
        stunRemainingMs: 0,
        bobPhase: 0,
        lastSeenPlayer: null,
        hornCooldownMs: 0,
        hornActiveMs: 0,
      };
    });
  }

  private createInitialNpcs(): NpcActorState[] {
    return NPC_IDS.map((id, idx) => {
      const route = NPC_PATROL_ROUTES[id];
      const start = route.points[0];
      const next = route.points[1] ?? start;
      const dx = next.x - start.x;
      const dy = next.y - start.y;
      const len = Math.hypot(dx, dy) || 1;
      this.npcWaypointIdx.set(id, 1 % route.points.length);
      this.npcWitnessCooldown.set(id, 0);
      this.npcGossipCooldown.set(id, 0);
      return {
        id,
        roleName: this.theme.npcs[id].roleName,
        x: start.x,
        y: start.y,
        facingX: dx / len,
        facingY: dy / len,
        radius: 15,
        speed: route.speed,
        sightRange: route.sightRange,
        sightHalfAngleRad: route.sightHalfAngleRad,
        districtId: route.districtId,
        mode: "patrol",
        freezeRemainingMs: 0,
        gossipWith: null,
        gossipRemainingMs: 0,
        bark: "",
        barkRemainingMs: 0,
        questionRuneTimerMs: 0,
        hypothesis: "MUNDANE",
        conviction: 0,
        isBeliever: false,
        scepticDoubtHint: "",
        bobPhase: idx * 1.1,
      };
    });
  }

  private resetPlayerToSpawn(keepStreak: boolean, resetHearts: boolean): void {
    const maxHearts = this.getMaxHearts();
    const prevHearts = this.player.hearts;
    const prevStreak = this.player.mischiefStreak;
    const prevStreakTimer = this.player.mischiefTimerMs;

    this.player = {
      x: this.map.spawn.x,
      y: this.map.spawn.y,
      z: 0,
      vx: 0,
      vy: 0,
      facingX: 1,
      facingY: -0.25,
      aimDirX: 1,
      aimDirY: -0.25,
      aimWorldX: this.map.spawn.x + 80,
      aimWorldY: this.map.spawn.y - 20,
      lastMouseAimMs: -10_000,
      inCrowdBlend: false,
      hidden: false,
      dashing: false,
      bobPhase: 0,
      squash: 1,
      leanAngle: 0,
      squeakCooldownMs: 0,
      powerCooldownMs: 0,
      dashTimerMs: 0,
      flightTimerMs: 0,
      invisTimerMs: 0,
      slowedMs: 0,
      nettedMs: 0,
      revealedMs: 0,
      squeakLabelTimerMs: 0,
      hearts: resetHearts ? maxHearts : Math.max(1, prevHearts),
      maxHearts,
      invulnMs: resetHearts ? 0 : 1000,
      stamina: MAX_STAMINA,
      maxStamina: MAX_STAMINA,
      staminaRechargeMs: 0,
      rolling: false,
      rollTimerMs: 0,
      rollIFramesMs: 0,
      rollDirX: 1,
      rollDirY: 0,
      rollCloseCallAwarded: false,
      hiddenInId: null,
      hasBrassKey: false,
      mischiefStreak: keepStreak ? prevStreak : 0,
      mischiefTimerMs: keepStreak ? prevStreakTimer : 0,
      scamperDustTimerMs: 0,
      hazardPopupCooldownMs: 0,
    };
  }

  public configureRun(difficulty: DifficultyId, level: NightLevel): void {
    this.difficulty = difficulty;
    this.level = level;
    this.scene = level;
    this.startingScene = level;
    if (this.phase !== "playing") {
      this.map = buildVillageMap(this.theme, this.scene);
      this.staticObstacles = collectStaticObstacles(this.map);
      this.props = buildPropsFromSeed(this.map, this.theme, this.seed);
      this.exits = buildExits(this.map, this.theme);
      this.seals = this.createSealsFromMap(this.map);
      this.hideouts = this.createHideoutsFromMap(this.map);
      this.hazards = [];
      this.brassKey = this.createBrassKeyFromMap(this.map);
      this.watchtower = this.createWatchtowerFromMap(this.map);
      this.spawnHunters(this.seed?.hunterPatrolPreset ?? "CLOCKWISE_SWEEP", this.scene);
      this.resetPlayerToSpawn(false, true);
      this.clockRemainingMs = this.computeStartingClockMs();
      this.pushSnapshot(true);
    }
  }

  private buildObjectiveStatus(): RunObjectiveStatus {
    const nightTitle = this.map.sceneTitle ?? `Ward ${this.scene}`;
    const active = this.belief.activeTransformation;
    const maxBelievers = Math.max(
      this.belief.believerCounts.FIRE_BREATH,
      this.belief.believerCounts.FLIGHT,
      this.belief.believerCounts.ARMOUR,
      this.belief.believerCounts.INVISIBILITY,
    );
    const unlockedCount = this.exits.filter((e) => e.unlocked).length;
    const brokenSeals = this.seals.filter((s) => s.broken).length;
    const totalSeals = this.seals.length;

    let primaryStep = "1. Topple a prop in sight of a villager (E)";
    if (unlockedCount > 0) {
      primaryStep =
        this.scene < 3
          ? `3. Breach open exit to Ward ${this.scene + 1} (E)`
          : "3. Breach an open Citadel gate to escape (E)";
    } else if (active && brokenSeals < totalSeals) {
      primaryStep = `2. Shatter Ward Seals (${brokenSeals}/${totalSeals}) with [Space] or [E]`;
    } else if (this.witnessesTriggeredCount > 0 || maxBelievers > 0) {
      primaryStep = `2. Spread one rumour to 3/3 villagers (${Math.min(3, maxBelievers)}/3)`;
    }

    let bonusLabel = "Startle 2 villagers before dawn";
    let bonusCompleted = this.witnessesTriggeredCount >= 2;
    if (this.scene === 2) {
      bonusLabel = "Answer a sceptic's doubt or reach 3x streak";
      bonusCompleted = this.doubtsFulfilledCount >= 1 || this.peakStreak >= 3;
    } else if (this.scene === 3) {
      bonusLabel = "Manifest 2 distinct myths or slip out Bell Alley";
      bonusCompleted =
        this.manifestedPowers.size >= 2 ||
        (this.phase === "escaped" && (this.escapedExitLabel?.toLowerCase().includes("bell") ?? false));
    }

    let rank: "S" | "A" | "B" | null = null;
    if (this.phase === "escaped") {
      if (bonusCompleted && this.clockRemainingMs >= 55_000) rank = "S";
      else if (bonusCompleted || this.clockRemainingMs >= 30_000) rank = "A";
      else rank = "B";
    }

    return {
      level: this.scene,
      nightTitle,
      difficulty: this.difficulty,
      primaryStep,
      bonusLabel,
      bonusCompleted,
      transformationsCount: this.manifestedPowers.size,
      doubtsFulfilled: this.doubtsFulfilledCount,
      witnessesTriggered: this.witnessesTriggeredCount,
      sealsBroken: brokenSeals,
      totalSeals,
      peakStreak: this.peakStreak,
      wardsBreached: this.wardsBreached,
      rank,
    };
  }

  public applySeedAndStart(
    seed: ProceduralVillageSeed,
    initialBelief: BeliefState,
    enterPlaying: boolean,
  ): void {
    this.seed = seed;
    this.belief = initialBelief;
    this.scene = this.startingScene;
    this.level = this.startingScene;
    this.map = buildVillageMap(this.theme, this.scene);
    this.staticObstacles = collectStaticObstacles(this.map);
    this.props = buildPropsFromSeed(this.map, this.theme, seed);
    this.exits = buildExits(this.map, this.theme);
    this.seals = this.createSealsFromMap(this.map);
    this.hideouts = this.createHideoutsFromMap(this.map);
    this.hazards = [];
    this.brassKey = this.createBrassKeyFromMap(this.map);
    this.watchtower = this.createWatchtowerFromMap(this.map);
    this.bell = { ...this.map.bell, ringTimerMs: 0, distractWindowMs: 0, cooldownMs: 0 };
    this.spawnHunters(seed.hunterPatrolPreset, this.scene);
    this.npcs = this.createInitialNpcs();
    this.npcInvestigateTarget.clear();
    this.pendingGossipPairs.clear();

    this.resetPlayerToSpawn(false, true);

    this.whispers = [];
    this.rings = [];
    this.popups = [];
    this.particles = [];
    this.powerBursts = [];
    this.cinematic = null;
    this.sceneTransition = null;
    this.cameraShake = 0;
    this.hitStopMs = 0;
    this.hornAlertMs = 0;
    this.sceneGraceMs = SPAWN_GRACE_MS;
    this.clockRemainingMs = this.computeStartingClockMs();
    this.elapsedMs = 0;
    this.wardsBreached = 0;
    this.sealsBrokenTotal = 0;
    this.peakStreak = 0;
    this.manifestedPowers.clear();
    this.doubtsFulfilledCount = 0;
    this.witnessesTriggeredCount = 0;
    this.lastActivePower = null;
    this.lastPendingPower = null;
    this.posterArtCallsSent = 0;
    this.requestedPosterPowers.clear();
    this.endReason = "";
    this.escapedExitLabel = null;
    this.inFlightGossip = null;
    this.lastWallMs = Date.now();
    this.eavesdropBanner = {
      active: false,
      speakerId: null,
      listenerId: null,
      speakerLine: "",
      listenerReply: "",
      doubtHint: "",
      fulfilledFlashMs: 0,
    };

    if (enterPlaying) {
      this.phase = "playing";
      this.callbacks.onPhaseChange("playing");
    }
    this.syncNpcsFromBelief();
    this.pushSnapshot(true);
  }

  public advanceToScene(nextScene: SceneId): void {
    this.scene = nextScene;
    this.level = nextScene;
    this.wardsBreached += 1;
    this.clockRemainingMs += 15_000;
    this.sceneGraceMs = SPAWN_GRACE_MS;
    this.hornAlertMs = 0;
    this.hitStopMs = 0;

    // Preserve active transformation and escalate Hunter alert baseline in deeper wards
    const bumpedAlert = Math.max(this.belief.hunterAdaptation.alertProgress, 0.65);
    this.belief = {
      ...this.belief,
      hunterAdaptation: {
        ...this.belief.hunterAdaptation,
        alertProgress: bumpedAlert,
      },
    };
    this.lastActivePower = this.belief.activeTransformation;

    this.map = buildVillageMap(this.theme, nextScene);
    this.staticObstacles = collectStaticObstacles(this.map);
    this.props = buildPropsFromSeed(this.map, this.theme, this.seed);
    this.exits = buildExits(this.map, this.theme);
    this.seals = this.createSealsFromMap(this.map);
    this.hideouts = this.createHideoutsFromMap(this.map);
    this.hazards = [];
    this.brassKey = this.createBrassKeyFromMap(this.map);
    this.watchtower = this.createWatchtowerFromMap(this.map);
    this.bell = { ...this.map.bell, ringTimerMs: 0, distractWindowMs: 0, cooldownMs: 0 };
    this.spawnHunters(this.seed?.hunterPatrolPreset ?? "CLOCKWISE_SWEEP", nextScene);
    this.npcs = this.createInitialNpcs();
    this.npcInvestigateTarget.clear();
    this.npcStuckMs.clear();
    this.pendingGossipPairs.clear();

    this.whispers = [];
    this.rings = [];
    this.powerBursts = [];
    this.resetPlayerToSpawn(true, false);
    this.syncNpcsFromBelief();
    this.audio.setMusicMood("stealth");
    this.audio.playBell();

    this.sceneTransition = {
      active: true,
      scene: nextScene,
      title: this.map.sceneTitle ?? `Ward ${nextScene}`,
      subtitle: this.map.sceneSubtitle ?? "",
      elapsedMs: 0,
      durationMs: SCENE_TRANSITION_MS,
    };
    this.spawnPopup(this.player.x, this.player.y - 38, "WARD BREACHED! +15s", "#ffd166");
    this.spawnRing(this.player.x, this.player.y, 260, "#ffd166", "WARD BREACHED!");
    this.pushSnapshot(true);
  }

  public startPlaying(): void {
    if (this.phase === "title") {
      this.phase = "playing";
      this.lastWallMs = Date.now();
      this.sceneGraceMs = SPAWN_GRACE_MS;
      this.callbacks.onPhaseChange("playing");
      this.pushSnapshot(true);
    }
  }

  public adoptLateSeed(seed: ProceduralVillageSeed): void {
    if (!this.seed) {
      this.seed = seed;
      this.pushSnapshot(true);
    }
  }

  public setInFlightGossip(pair: { speakerId: NpcId; listenerId: NpcId } | null): void {
    this.inFlightGossip = pair;
  }

  public handleBeliefUpdate(
    nextBelief: BeliefState,
    _meta: InferenceMeta,
    telemetry: TelemetryRecord,
  ): void {
    const prevActive = this.lastActivePower;
    const prevPending = this.lastPendingPower;
    this.belief = nextBelief;
    this.syncNpcsFromBelief();

    if (telemetry.endpoint === "/api/witness") {
      const interp = telemetry.payloadSummary as {
        npcId?: NpcId;
        spokenBark?: string;
        scepticDoubtHint?: string;
      };
      if (interp.npcId) {
        const actor = this.npcs.find((n) => n.id === interp.npcId);
        if (actor && interp.spokenBark) {
          actor.bark = interp.spokenBark;
          actor.barkRemainingMs = 4600;
        }
        if (interp.scepticDoubtHint) {
          this.eavesdropBanner.doubtHint = interp.scepticDoubtHint;
        }
      }
      if (nextBelief.causalityChain.at(-1)?.type === "DOUBT_SPIKE") {
        this.doubtsFulfilledCount += 1;
        this.eavesdropBanner.fulfilledFlashMs = 3000;
        this.bumpMischiefStreak();
        this.spawnPopup(this.player.x, this.player.y - 42, "DOUBT SPIKE!", "#ffd166");
      }
    } else if (telemetry.endpoint === "/api/gossip") {
      const ex = telemetry.payloadSummary as {
        speakerId?: NpcId;
        listenerId?: NpcId;
        speakerLine?: string;
        listenerReply?: string;
        listenerUpdatedHypothesis?: MythHypothesis;
      };
      if (ex.speakerId && ex.listenerId) {
        const speaker = this.npcs.find((n) => n.id === ex.speakerId);
        const listener = this.npcs.find((n) => n.id === ex.listenerId);
        if (speaker && ex.speakerLine) {
          speaker.bark = ex.speakerLine;
          speaker.barkRemainingMs = 3800;
        }
        if (listener && ex.listenerReply) {
          listener.bark = ex.listenerReply;
          listener.barkRemainingMs = 4200;
        }
        this.eavesdropBanner = {
          active: this.eavesdropActive,
          speakerId: ex.speakerId,
          listenerId: ex.listenerId,
          speakerLine: ex.speakerLine ?? "",
          listenerReply: ex.listenerReply ?? "",
          doubtHint: listener?.scepticDoubtHint || speaker?.scepticDoubtHint || this.eavesdropBanner.doubtHint,
          fulfilledFlashMs: this.eavesdropBanner.fulfilledFlashMs,
        };
        if (speaker && listener && ex.listenerUpdatedHypothesis) {
          this.spawnWhisperThread(speaker, listener, ex.listenerUpdatedHypothesis);
          if (
            this.eavesdropActive ||
            Math.hypot(speaker.x - this.player.x, speaker.y - this.player.y) < 360
          ) {
            this.audio.playNpcVoice?.(speaker.id);
          }
        }
      }
    }

    if (nextBelief.pendingTransformation && nextBelief.pendingTransformation !== prevPending) {
      this.lastPendingPower = nextBelief.pendingTransformation;
      this.audio.playCrackWarning();
      this.cameraShake = Math.max(this.cameraShake, 6);
    } else if (!nextBelief.pendingTransformation) {
      this.lastPendingPower = null;
    }

    if (nextBelief.activeTransformation && nextBelief.activeTransformation !== prevActive) {
      this.manifestedPowers.add(nextBelief.activeTransformation);
      this.triggerManifestCinematic(
        nextBelief.activeTransformation,
        nextBelief.latestPosterEpithet ||
          this.theme.protagonist.forms[nextBelief.activeTransformation].name,
      );
    }
  }

  private triggerManifestCinematic(power: PowerType, epithet: string): void {
    this.lastActivePower = power;
    const kiosk = this.findNearestKiosk(this.player.x, this.player.y);
    this.cinematic = {
      active: true,
      power,
      epithet,
      kioskX: kiosk.x,
      kioskY: kiosk.y,
      elapsedRealMs: 0,
      durationRealMs: CINEMATIC_REAL_MS,
      progress: 0,
    };
    this.cameraShake = 14;
    this.audio.playManifestCinematic(power);
    this.spawnInkParticlesToPlayer(kiosk.x, kiosk.y, POWER_COLORS[power], 28);
    this.callbacks.onManifest(power, epithet);

    if (this.posterArtCallsSent < 3 && !this.requestedPosterPowers.has(power)) {
      this.posterArtCallsSent += 1;
      this.requestedPosterPowers.add(power);
      void this.api.requestPosterArt({ power, epithet }).then((res) => {
        if (res) {
          this.callbacks.onPosterArtReady(res.imageDataUrl, res.epithet);
        }
      });
    }
  }

  private syncNpcsFromBelief(): void {
    for (const actor of this.npcs) {
      const mem = this.belief.npcBeliefs[actor.id];
      actor.hypothesis = mem.hypothesis;
      actor.conviction = mem.conviction;
      actor.isBeliever = mem.isBeliever;
      actor.scepticDoubtHint = mem.scepticDoubtHint;
    }
    if (
      this.belief.hunterAdaptation.equippedCounter !== "NONE" &&
      this.belief.hunterAdaptation.equippedCounter !== this.lastArmedCounter
    ) {
      this.lastArmedCounter = this.belief.hunterAdaptation.equippedCounter;
      this.audio.playHunterVoice?.("counter");
    } else if (this.belief.hunterAdaptation.equippedCounter === "NONE") {
      this.lastArmedCounter = "NONE";
    }
    for (const h of this.hunters) {
      h.equippedCounter = this.belief.hunterAdaptation.equippedCounter;
      h.alertProgress = this.belief.hunterAdaptation.alertProgress;
    }
    for (const rack of this.map.racks) {
      rack.armed =
        this.belief.hunterAdaptation.equippedCounter !== "NONE" &&
        rack.counterId === this.belief.hunterAdaptation.equippedCounter;
    }
  }

  public onKeyDown(code: string): void {
    if (this.keys.has(code)) return;
    this.keys.add(code);

    if (code === "ShiftLeft" || code === "ShiftRight") {
      this.eavesdropActive = true;
      this.eavesdropBanner.active = true;
      this.audio.setEavesdrop(true);
    }

    if (this.phase !== "playing" || this.sceneTransition?.active) return;

    if (code === "KeyE") {
      this.tryInteract();
    } else if (code === "Space" || code === "KeyQ") {
      this.trySpaceAction();
    } else if (code === "KeyC") {
      this.triggerDodge();
    }
  }

  public triggerAbility(): void {
    if (this.phase === "playing" && !this.sceneTransition?.active) {
      this.trySpaceAction();
    }
  }

  public triggerDodge(): void {
    if (this.phase !== "playing" || this.sceneTransition?.active) return;
    if (this.player.stamina < 1 || this.player.rolling) return;

    if (this.player.hiddenInId) {
      this.exitCurrentHideout();
    }

    let ix = 0;
    let iy = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iy -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iy += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;

    if (ix === 0 && iy === 0) {
      ix = this.player.facingX || 1;
      iy = this.player.facingY || 0;
    }
    const len = Math.hypot(ix, iy) || 1;
    this.player.rollDirX = ix / len;
    this.player.rollDirY = iy / len;
    this.player.facingX = this.player.rollDirX;
    this.player.facingY = this.player.rollDirY;
    this.player.rolling = true;
    this.player.rollTimerMs = ROLL_DURATION_MS;
    this.player.rollIFramesMs = ROLL_IFRAMES_MS;
    this.player.rollCloseCallAwarded = false;
    this.player.stamina = Math.max(0, this.player.stamina - 1);
    this.player.squash = 0.7;
    this.audio.playDodgeRoll();
    this.spawnDustBurst(this.player.x, this.player.y, 7);
    this.checkRollCloseCall();
  }

  public onKeyUp(code: string): void {
    this.keys.delete(code);
    if (
      (code === "ShiftLeft" || code === "ShiftRight") &&
      !this.keys.has("ShiftLeft") &&
      !this.keys.has("ShiftRight")
    ) {
      this.eavesdropActive = false;
      this.eavesdropBanner.active = false;
      this.audio.setEavesdrop(false);
    }
  }

  public clearKeys(): void {
    this.keys.clear();
    this.eavesdropActive = false;
    this.audio.setEavesdrop(false);
  }

  private findNearestKiosk(x: number, y: number): { x: number; y: number } {
    let best = this.map.kiosks[0];
    let bestDist = Infinity;
    for (const k of this.map.kiosks) {
      const d = Math.hypot(k.x - x, k.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    return best;
  }

  private findNearestInteractable(): InteractableHint | null {
    // 0. If currently hidden in a hideout, prioritize exiting it
    if (this.player.hiddenInId) {
      const current = this.hideouts.find((h) => h.id === this.player.hiddenInId);
      if (current) {
        return {
          kind: "hideout",
          id: current.id,
          x: current.x,
          y: current.y,
          key: "E",
          label: `Exit ${current.label}`,
        };
      }
    }

    // 1. Unlocked exit check
    for (const ex of this.exits) {
      const cx = ex.x + ex.w / 2;
      const cy = ex.y + ex.h / 2;
      if (ex.unlocked && Math.hypot(cx - this.player.x, cy - this.player.y) < 88) {
        return {
          kind: "exit",
          id: ex.id,
          x: cx,
          y: cy,
          key: "E",
          label: this.scene < 3 ? `Breach: ${ex.label}` : `Escape: ${ex.label}`,
        };
      }
    }

    // 2. Brass Key pickup
    if (
      this.brassKey &&
      !this.brassKey.collected &&
      Math.hypot(this.brassKey.x - this.player.x, this.brassKey.y - this.player.y) < KEY_INTERACT_PX
    ) {
      return {
        kind: "key",
        id: "brass_key",
        x: this.brassKey.x,
        y: this.brassKey.y,
        key: "E",
        label: "Take Brass Key",
      };
    }

    // 3. Unbroken Ward Seal while transformed
    if (this.belief.activeTransformation !== null) {
      let bestSeal: WardSealState | null = null;
      let bestSealDist = SEAL_INTERACT_PX;
      for (const s of this.seals) {
        if (s.broken) continue;
        const d = Math.hypot(s.x - this.player.x, s.y - this.player.y);
        if (d < bestSealDist) {
          bestSealDist = d;
          bestSeal = s;
        }
      }
      if (bestSeal) {
        return {
          kind: "seal",
          id: bestSeal.id,
          x: bestSeal.x,
          y: bestSeal.y,
          key: "E",
          label: `Shatter ${bestSeal.label}`,
        };
      }
    }

    // 4. Distraction bell
    if (
      this.bell.cooldownMs <= 0 &&
      Math.hypot(this.bell.x - this.player.x, this.bell.y - this.player.y) < 72
    ) {
      return {
        kind: "bell",
        id: "bell",
        x: this.bell.x,
        y: this.bell.y,
        key: "E",
        label: "Ring Bell (Distract)",
      };
    }

    // 5. Nearest non-toppled prop (higher priority than hideouts so E topples props reliably)
    let bestProp: MapPropState | null = null;
    let bestDist = INTERACT_RANGE_PX;
    for (const prop of this.props) {
      if (prop.toppled && prop.cooldownRemainingMs > 0) continue;
      const d = Math.hypot(prop.x - this.player.x, prop.y - this.player.y);
      if (d < bestDist) {
        bestDist = d;
        bestProp = prop;
      }
    }
    if (bestProp) {
      return {
        kind: "prop",
        id: bestProp.socketId,
        x: bestProp.x,
        y: bestProp.y,
        key: "E",
        label: `Topple ${bestProp.label}`,
      };
    }

    // 6. Nearby unoccupied hideout
    let bestHideout: HideoutState | null = null;
    let bestHideDist = HIDEOUT_INTERACT_PX;
    for (const h of this.hideouts) {
      if (h.occupied) continue;
      const d = Math.hypot(h.x - this.player.x, h.y - this.player.y);
      if (d < bestHideDist) {
        bestHideDist = d;
        bestHideout = h;
      }
    }
    if (bestHideout) {
      return {
        kind: "hideout",
        id: bestHideout.id,
        x: bestHideout.x,
        y: bestHideout.y,
        key: "E",
        label: `Hide in ${bestHideout.label}`,
      };
    }
    return null;
  }

  private tryInteract(): void {
    const hint = this.findNearestInteractable();
    if (!hint) return;

    if (hint.kind === "hideout") {
      if (this.player.hiddenInId) {
        this.exitCurrentHideout();
      } else {
        const hideout = this.hideouts.find((h) => h.id === hint.id);
        if (hideout) this.enterHideout(hideout);
      }
      return;
    }

    if (hint.kind === "key") {
      this.collectBrassKey();
      return;
    }

    if (hint.kind === "seal") {
      const seal = this.seals.find((s) => s.id === hint.id && !s.broken);
      if (seal && this.belief.activeTransformation) {
        this.hitSeal(seal, this.belief.activeTransformation);
      }
      return;
    }

    if (hint.kind === "exit") {
      const exit = this.exits.find((e) => e.id === hint.id);
      if (exit && exit.unlocked) {
        this.handleExitBreach(exit);
      }
      return;
    }

    if (hint.kind === "bell") {
      this.ringBell();
      return;
    }

    const prop = this.props.find((p) => p.socketId === hint.id);
    if (prop) {
      this.toppleProp(prop);
    }
  }

  private enterHideout(hideout: HideoutState): void {
    this.player.hiddenInId = hideout.id;
    this.player.x = hideout.x;
    this.player.y = hideout.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.rolling = false;
    this.player.rollTimerMs = 0;
    hideout.occupied = true;
    hideout.wobbleMs = 300;
    this.audio.playHideoutPop(true);
    this.spawnDustBurst(hideout.x, hideout.y, 6);

    // Check if any Hunter directly saw the player enter within 165px
    for (const h of this.hunters) {
      const dist = Math.hypot(h.x - hideout.x, h.y - hideout.y);
      if (dist <= 165 && hasLineOfSight(h.x, h.y, hideout.x, hideout.y, this.map.walls)) {
        hideout.compromised = true;
        h.mode = "chase";
        h.lastSeenPlayer = { x: hideout.x, y: hideout.y };
        this.spawnPopup(hideout.x, hideout.y - 38, "SPOTTED!", "#ff6b6b");
      }
    }
  }

  private exitCurrentHideout(): void {
    const id = this.player.hiddenInId;
    if (!id) return;
    const hideout = this.hideouts.find((h) => h.id === id);
    this.player.hiddenInId = null;
    if (hideout) {
      hideout.occupied = false;
      hideout.compromised = false;
      hideout.wobbleMs = 260;
      const dirX = this.player.aimDirX || this.player.facingX || 1;
      const dirY = this.player.aimDirY || this.player.facingY || 0;
      const len = Math.hypot(dirX, dirY) || 1;
      const candX = hideout.x + (dirX / len) * 44;
      const candY = hideout.y + (dirY / len) * 44;
      const dynObs = this.buildDynamicObstacles({ ignorePlayerInside: false });
      const resolved = resolveWorldCollision(candX, candY, PLAYER_RADIUS, this.staticObstacles, dynObs, {
        flying: false,
        mapW: this.map.width,
        mapH: this.map.height,
      });
      this.player.x = resolved.x;
      this.player.y = resolved.y;
      this.spawnDustBurst(hideout.x, hideout.y, 8);
    }
    this.audio.playHideoutPop(false);
  }

  private collectBrassKey(): void {
    if (!this.brassKey || this.brassKey.collected) return;
    this.brassKey.collected = true;
    this.player.hasBrassKey = true;
    this.bumpMischiefStreak();
    this.spawnRing(this.brassKey.x, this.brassKey.y, 160, "#f6c453", "BRASS KEY!");
    this.spawnPopup(this.brassKey.x, this.brassKey.y - 32, "BRASS KEY!", "#ffd166");
    this.audio.playKeyPickupSting?.();
  }

  private hitSeal(seal: WardSealState, activePower: PowerType): void {
    if (seal.broken) return;
    const dmg = this.scene === 1 || activePower === "ARMOUR" ? 100 : 55;
    seal.hp = Math.max(0, seal.hp - dmg);
    seal.flashMs = 240;
    this.hitStopMs = 75;
    this.cameraShake = Math.max(this.cameraShake, 13);
    this.audio.playSealShatter();

    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 145;
      this.particles.push({
        x: seal.x,
        y: seal.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3 + Math.random() * 4,
        color: i % 2 === 0 ? "#ffd166" : POWER_COLORS[activePower],
        alpha: 1,
        lifeMs: 420 + Math.random() * 280,
        maxLifeMs: 700,
        kind: "spark",
      });
    }

    if (seal.hp <= 0) {
      seal.broken = true;
      this.sealsBrokenTotal += 1;
      this.bumpMischiefStreak();
      this.spawnRing(seal.x, seal.y, 240, "#ffd166", "SEAL SHATTERED!");
      this.spawnPopup(seal.x, seal.y - 38, "SEAL SHATTERED!", "#ffd166");
      for (const h of this.hunters) {
        if (Math.hypot(h.x - seal.x, h.y - seal.y) < 560 && h.mode !== "stunned") {
          h.mode = "investigate";
          h.lastSeenPlayer = { x: seal.x, y: seal.y };
        }
      }
      this.updateExits();
    } else {
      this.spawnRing(seal.x, seal.y, 165, "#f4a261", "SEAL HIT!");
      this.spawnPopup(seal.x, seal.y - 38, "SEAL HIT!", "#f4a261");
    }
  }

  private ringBell(): void {
    this.bell.ringTimerMs = 1500;
    this.bell.distractWindowMs = 16_000;
    this.bell.cooldownMs = 7000;
    this.audio.playBell();
    this.cameraShake = Math.max(this.cameraShake, 6);

    const acousticScale = this.hooks.getAcousticRingScale?.() ?? this.theme.setup.acousticRingScale;
    this.spawnRing(this.bell.x, this.bell.y, 330 * acousticScale, this.theme.palette.accent, "CLANG!");

    for (const npc of this.npcs) {
      if (Math.hypot(npc.x - this.bell.x, npc.y - this.bell.y) < 380) {
        if (npc.mode === "gossip") {
          npc.mode = "investigate";
          npc.gossipWith = null;
          npc.gossipRemainingMs = 0;
          npc.bark = "That bell again!";
          npc.barkRemainingMs = 2400;
        }
        this.npcInvestigateTarget.set(npc.id, {
          x: this.bell.x,
          y: this.bell.y,
          timerMs: 5000,
        });
      }
    }
    for (const h of this.hunters) {
      if (Math.hypot(h.x - this.bell.x, h.y - this.bell.y) < 560 && h.mode !== "stunned") {
        h.mode = "investigate";
        h.lastSeenPlayer = { x: this.bell.x, y: this.bell.y };
      }
    }
  }

  private toppleProp(prop: MapPropState): void {
    prop.toppled = true;
    prop.toppledAtMs = Date.now();
    prop.cooldownRemainingMs = 9500;
    prop.shakeTimer = 400;
    this.cameraShake = Math.max(this.cameraShake, 8);
    this.player.squash = 0.72;
    this.audio.playPropTopple(prop.sensoryTags);

    const acousticScale = this.hooks.getAcousticRingScale?.() ?? this.theme.setup.acousticRingScale;
    const noiseRadius = 295 * acousticScale;
    this.spawnRing(prop.x, prop.y, noiseRadius, this.theme.palette.accent, "*CLATTER!*");
    this.spawnPropParticles(prop);

    let witnessedAny = false;
    const sorted = [...this.npcs].sort(
      (a, b) => Math.hypot(a.x - prop.x, a.y - prop.y) - Math.hypot(b.x - prop.x, b.y - prop.y),
    );
    for (const npc of sorted) {
      const dist = Math.hypot(npc.x - prop.x, npc.y - prop.y);
      const cd = this.npcWitnessCooldown.get(npc.id) ?? 0;
      if (cd > 0) continue;

      const los = hasLineOfSight(npc.x, npc.y, prop.x, prop.y, this.map.walls);
      const inEarshot = dist <= noiseRadius * 1.15;
      const inSight = dist <= npc.sightRange + 95 && los;
      if (!inEarshot && !inSight) continue;

      const playerElevated =
        (this.hooks.getElevationAt?.(this.player.x, this.player.y) ?? 0) === 1 ||
        this.player.z > 0.2;
      const elevationClarityScale = playerElevated ? 0.75 : 1.0;
      const clarity = Math.max(
        0.18,
        Math.min(
          1,
          ((los ? 0.92 : 0.45) - dist / (noiseRadius * 2.1)) * elevationClarityScale,
        ),
      );
      this.triggerLocalWitness(npc, prop, clarity, noiseRadius);
      witnessedAny = true;
      if (sorted.filter((n) => (this.npcWitnessCooldown.get(n.id) ?? 0) > 2800).length >= 2) {
        break;
      }
    }

    if (witnessedAny) {
      this.bumpMischiefStreak();
    }

    for (const h of this.hunters) {
      if (Math.hypot(h.x - prop.x, h.y - prop.y) < 420 && h.mode !== "stunned") {
        h.mode = "investigate";
        h.lastSeenPlayer = { x: prop.x, y: prop.y };
      }
    }

    if (!witnessedAny) {
      const nearest = sorted[0];
      if (nearest) {
        this.npcInvestigateTarget.set(nearest.id, {
          x: prop.x,
          y: prop.y,
          timerMs: 4200,
        });
      }
    }
  }

  private triggerLocalWitness(
    npc: NpcActorState,
    prop: MapPropState,
    clarity: number,
    noiseRadius: number,
  ): void {
    npc.mode = "gasp";
    npc.freezeRemainingMs = WITNESS_FREEZE_MS;
    npc.gossipWith = null;
    npc.gossipRemainingMs = 0;
    npc.questionRuneTimerMs = 1800;
    const dx = prop.x - npc.x;
    const dy = prop.y - npc.y;
    const len = Math.hypot(dx, dy) || 1;
    npc.facingX = dx / len;
    npc.facingY = dy / len;
    npc.bark = "What fell over there?!";
    npc.barkRemainingMs = 1400;
    this.npcWitnessCooldown.set(npc.id, 3000);
    if (this.audio.playNpcVoice) this.audio.playNpcVoice(npc.id);
    else this.audio.playGasp();

    const fulfilledHint = findFulfilledDoubtToken(
      npc.scepticDoubtHint,
      prop.sensoryTags,
      prop.districtId,
    );

    const speed = Math.hypot(this.player.vx, this.player.vy);
    const incident: SensoryIncident = {
      propSocketId: prop.socketId,
      sensoryTags: prop.sensoryTags,
      playerVelocity: {
        vx: Number(this.player.vx.toFixed(2)),
        vy: Number(this.player.vy.toFixed(2)),
        vz: Number((this.player.z * 10).toFixed(2)),
        speed: Number(speed.toFixed(2)),
      },
      witnessClarity: Number(clarity.toFixed(3)),
      districtId: prop.districtId,
      noiseRadius: Math.round(noiseRadius),
      elapsedMs: Math.round(this.elapsedMs),
      fulfilledDoubtHint: fulfilledHint,
    };

    this.witnessesTriggeredCount += 1;
    void this.api.enqueueWitness({
      npcId: npc.id,
      incident,
      clockRemainingMs: this.clockRemainingMs,
      playerActionInFlight: this.isPlayerActionInFlight(),
    });
  }

  private trySpaceAction(): void {
    // Muffled Barrel Squeak when inside a physical hideout
    if (this.player.hiddenInId) {
      if (this.player.squeakCooldownMs > 0) return;
      const hideout = this.hideouts.find((h) => h.id === this.player.hiddenInId);
      if (!hideout) return;
      this.player.squeakCooldownMs = 1100;
      hideout.wobbleMs = 520;
      this.audio.playSqueak();
      const acousticScale = this.hooks.getAcousticRingScale?.() ?? this.theme.setup.acousticRingScale;
      const lureRadius = 210 * acousticScale;
      this.spawnRing(hideout.x, hideout.y, lureRadius, this.theme.palette.parchment, "*thump?*");
      this.spawnPopup(hideout.x, hideout.y - 34, "*thump?*", "#e8d8b9");
      for (const npc of this.npcs) {
        if (Math.hypot(npc.x - hideout.x, npc.y - hideout.y) <= lureRadius) {
          this.npcInvestigateTarget.set(npc.id, {
            x: hideout.x,
            y: hideout.y,
            timerMs: 3400,
          });
          npc.questionRuneTimerMs = Math.max(npc.questionRuneTimerMs, 1100);
        }
      }
      return;
    }

    const active = this.belief.activeTransformation;
    if (!active) {
      if (this.player.squeakCooldownMs > 0) return;
      this.player.squeakCooldownMs = 1100;
      this.player.squeakLabelTimerMs = 950;
      this.player.squash = 1.28;
      this.audio.playSqueak();
      const acousticScale = this.hooks.getAcousticRingScale?.() ?? this.theme.setup.acousticRingScale;
      const lureRadius = 240 * acousticScale;
      this.spawnRing(this.player.x, this.player.y, lureRadius, this.theme.palette.parchment, "*meep!*");

      for (const npc of this.npcs) {
        if (Math.hypot(npc.x - this.player.x, npc.y - this.player.y) <= lureRadius) {
          this.npcInvestigateTarget.set(npc.id, {
            x: this.player.x,
            y: this.player.y,
            timerMs: 3600,
          });
          npc.questionRuneTimerMs = Math.max(npc.questionRuneTimerMs, 1100);
        }
      }
      return;
    }

    if (this.player.powerCooldownMs > 0) return;
    this.player.powerCooldownMs = active === "INVISIBILITY" ? 4200 : 1900;
    this.player.squash = 1.32;
    this.audio.playPowerBurst(active);
    this.cameraShake = Math.max(this.cameraShake, 9);

    const rawDx = this.player.aimDirX || this.player.facingX || 1;
    const rawDy = this.player.aimDirY || this.player.facingY || 0;
    const rawLen = Math.hypot(rawDx, rawDy) || 1;
    const dirX = rawDx / rawLen;
    const dirY = rawDy / rawLen;
    this.player.facingX = dirX;
    this.player.facingY = dirY;

    const burstMs =
      active === "FIRE_BREATH"
        ? 1200
        : active === "FLIGHT"
          ? 1400
          : active === "ARMOUR"
            ? 1150
            : 1400;
    this.powerBursts.push({
      power: active,
      x: this.player.x,
      y: this.player.y,
      dirX,
      dirY,
      lifeMs: burstMs,
      maxLifeMs: burstMs,
    });

    // Physical Ward Seal shatter check within 165px (preferring seals inside aim cone!)
    const aimAngle = Math.atan2(dirY, dirX);
    const nearestSeal = this.seals
      .filter((s) => !s.broken && Math.hypot(s.x - this.player.x, s.y - this.player.y) <= SEAL_SPACE_RANGE_PX)
      .sort((a, b) => {
        const angA = normalizeAngleDiff(Math.atan2(a.y - this.player.y, a.x - this.player.x), aimAngle);
        const angB = normalizeAngleDiff(Math.atan2(b.y - this.player.y, b.x - this.player.x), aimAngle);
        const scoreA = Math.hypot(a.x - this.player.x, a.y - this.player.y) + (angA < 0.85 ? -70 : 0);
        const scoreB = Math.hypot(b.x - this.player.x, b.y - this.player.y) + (angB < 0.85 ? -70 : 0);
        return scoreA - scoreB;
      })[0];
    if (nearestSeal) {
      this.hitSeal(nearestSeal, active);
    }

    if (active === "FIRE_BREATH") {
      for (let i = 0; i < 22; i++) {
        const spread = (Math.random() - 0.5) * 0.7;
        const baseAng = Math.atan2(dirY, dirX) + spread;
        const spd = 140 + Math.random() * 140;
        this.particles.push({
          x: this.player.x + dirX * 16,
          y: this.player.y + dirY * 16,
          vx: Math.cos(baseAng) * spd,
          vy: Math.sin(baseAng) * spd,
          size: 4 + Math.random() * 5,
          color: i % 2 === 0 ? this.theme.palette.fire : "#f8c15c",
          alpha: 1,
          lifeMs: 420 + Math.random() * 240,
          maxLifeMs: 660,
          kind: "ember",
        });
      }
      for (const npc of this.npcs) {
        const dx = npc.x - this.player.x;
        const dy = npc.y - this.player.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 155 && normalizeAngleDiff(Math.atan2(dy, dx), Math.atan2(dirY, dirX)) < 0.72) {
          npc.bark = "Fire! Run back!";
          npc.barkRemainingMs = 2000;
          const pushRes = resolveWorldCollision(
            npc.x + (dx / (dist || 1)) * 28,
            npc.y + (dy / (dist || 1)) * 28,
            npc.radius,
            this.staticObstacles,
            this.buildDynamicObstacles(),
            { flying: false, mapW: this.map.width, mapH: this.map.height },
          );
          npc.x = pushRes.x;
          npc.y = pushRes.y;
        }
      }
      for (const h of this.hunters) {
        if (Math.hypot(h.x - this.player.x, h.y - this.player.y) < 150) {
          h.stunRemainingMs = 1500;
          h.mode = "stunned";
        }
      }
      this.checkPowerExitBreach(active, 115);
    } else if (active === "FLIGHT") {
      this.player.flightTimerMs = 1400;
      this.player.dashTimerMs = 450;
      for (let i = 0; i < 16; i++) {
        this.particles.push({
          x: this.player.x + (Math.random() - 0.5) * 24,
          y: this.player.y + (Math.random() - 0.5) * 24,
          vx: (Math.random() - 0.5) * 80,
          vy: (Math.random() - 0.5) * 80 + 25,
          size: 4 + Math.random() * 3,
          color: i % 2 === 0 ? this.theme.palette.flight : "#e9e0d2",
          alpha: 0.95,
          lifeMs: 650,
          maxLifeMs: 650,
          kind: "feather",
        });
      }
      this.checkPowerExitBreach(active, 120);
    } else if (active === "ARMOUR") {
      this.player.dashTimerMs = 520;
      this.player.vx = dirX * 420;
      this.player.vy = dirY * 420;
      this.spawnRing(this.player.x, this.player.y, 175, this.theme.palette.armour, "*CLANG!*");
      for (const h of this.hunters) {
        if (Math.hypot(h.x - this.player.x, h.y - this.player.y) < 120) {
          h.stunRemainingMs = 2400;
          h.mode = "stunned";
          const dx = h.x - this.player.x;
          const dy = h.y - this.player.y;
          const len = Math.hypot(dx, dy) || 1;
          const pushRes = resolveWorldCollision(
            h.x + (dx / len) * 52,
            h.y + (dy / len) * 52,
            16,
            this.staticObstacles,
            this.buildDynamicObstacles(),
            { flying: false, mapW: this.map.width, mapH: this.map.height },
          );
          h.x = pushRes.x;
          h.y = pushRes.y;
        }
      }
      this.checkPowerExitBreach(active, 125);
    } else if (active === "INVISIBILITY") {
      this.player.invisTimerMs = 3600;
      this.player.hidden = true;
      for (let i = 0; i < 18; i++) {
        this.particles.push({
          x: this.player.x + (Math.random() - 0.5) * 26,
          y: this.player.y + (Math.random() - 0.5) * 26,
          vx: (Math.random() - 0.5) * 45,
          vy: -25 - Math.random() * 35,
          size: 5 + Math.random() * 4,
          color: this.theme.palette.invisibility,
          alpha: 0.75,
          lifeMs: 750,
          maxLifeMs: 750,
          kind: "smoke",
        });
      }
      this.checkPowerExitBreach(active, 110);
    }
  }

  private checkPowerExitBreach(power: PowerType, radius: number): void {
    for (const ex of this.exits) {
      if (ex.requiredPower === power && ex.unlocked) {
        const cx = ex.x + ex.w / 2;
        const cy = ex.y + ex.h / 2;
        if (Math.hypot(cx - this.player.x, cy - this.player.y) < radius) {
          this.handleExitBreach(ex);
          return;
        }
      }
    }
  }

  private handleExitBreach(exit: ExitState): void {
    if (this.phase !== "playing" || this.sceneTransition?.active) return;
    if (this.scene < 3) {
      this.advanceToScene((this.scene + 1) as SceneId);
      return;
    }
    this.winEscape(exit);
  }

  private winEscape(exit: ExitState): void {
    if (this.phase !== "playing") return;
    this.phase = "escaped";
    this.endReason = `Cleared all wards of ${this.seed?.villageName ?? this.theme.title} via ${exit.label}.`;
    this.escapedExitLabel = exit.label;
    this.audio.setMusicMood("stealth");
    this.callbacks.onPhaseChange("escaped", this.endReason, exit.label);
    this.pushSnapshot(true);
  }

  private isPlayerActionInFlight(): boolean {
    return this.player.dashTimerMs > 0 || this.player.flightTimerMs > 0 || this.powerBursts.length > 0;
  }

  public step(rawDtSec: number): void {
    const dt = Math.min(Math.max(rawDtSec, 0), 0.05);
    const clockTickMs = Math.min(Math.max(rawDtSec, 0), 0.25) * 1000;
    const realDtMs = dt * 1000;
    const nowWall = Date.now();
    this.lastWallMs = nowWall;

    // Scene transition banner advances with real time
    if (this.sceneTransition && this.sceneTransition.active) {
      this.sceneTransition.elapsedMs += realDtMs;
      this.updatePopups(realDtMs);
      this.updateRings(realDtMs);
      this.updateParticles(dt, realDtMs);
      this.cameraShake = Math.max(0, this.cameraShake - dt * 28);
      if (this.sceneTransition.elapsedMs >= this.sceneTransition.durationMs) {
        this.sceneTransition = null;
        this.pushSnapshot(true);
      } else {
        this.pushSnapshot(false);
      }
      return;
    }

    // Crisp arcade impact freeze frame
    if (this.hitStopMs > 0 && this.phase === "playing") {
      this.hitStopMs = Math.max(0, this.hitStopMs - realDtMs);
      this.updatePopups(realDtMs * 0.25);
      this.pushSnapshot(false);
      return;
    }

    let timeScale = 1;
    if (this.cinematic && this.cinematic.active) {
      this.cinematic.elapsedRealMs += realDtMs;
      this.cinematic.progress = Math.min(1, this.cinematic.elapsedRealMs / this.cinematic.durationRealMs);
      timeScale = CINEMATIC_TIME_SCALE;
      if (this.cinematic.elapsedRealMs >= this.cinematic.durationRealMs) {
        this.cinematic.active = false;
        this.cinematic = null;
      }
    }
    const simDt = dt * timeScale;
    const simDtMs = simDt * 1000;

    if (this.phase === "title") {
      this.elapsedMs += simDtMs;
      this.audio.setUrgency?.(this.clockRemainingMs, 0, false);
      this.updateNpcs(simDt, simDtMs, true);
      this.updateAmbientParticles(simDt);
      this.pushSnapshot(false);
      return;
    }

    if (this.phase !== "playing") {
      this.audio.setUrgency?.(this.clockRemainingMs, 0, false);
      this.updateParticles(dt, realDtMs);
      this.updatePopups(realDtMs);
      this.pushSnapshot(false);
      return;
    }

    if (this.paused) {
      this.audio.setUrgency?.(this.clockRemainingMs, this.belief.hunterAdaptation.alertProgress, false);
      this.pushSnapshot(false);
      return;
    }

    this.audio.setUrgency?.(this.clockRemainingMs, this.belief.hunterAdaptation.alertProgress, true);

    const prevActive = this.belief.activeTransformation;
    const ticked = tickBeliefTimers(this.belief, nowWall, this.isPlayerActionInFlight());
    this.belief = ticked;
    if (ticked.activeTransformation && ticked.activeTransformation !== prevActive) {
      this.manifestedPowers.add(ticked.activeTransformation);
      this.triggerManifestCinematic(
        ticked.activeTransformation,
        ticked.latestPosterEpithet ||
          this.theme.protagonist.forms[ticked.activeTransformation].name,
      );
    }
    this.syncNpcsFromBelief();

    this.clockRemainingMs = Math.max(0, this.clockRemainingMs - clockTickMs);
    this.elapsedMs += simDtMs;
    this.sceneGraceMs = Math.max(0, this.sceneGraceMs - simDtMs);
    this.hornAlertMs = Math.max(0, this.hornAlertMs - simDtMs);

    if (this.clockRemainingMs <= 0) {
      this.phase = "sunrise";
      this.endReason = "Sunrise caught you in the cobbles before escaping.";
      this.audio.setMusicMood("stealth");
      this.callbacks.onPhaseChange("sunrise", this.endReason, null);
      this.pushSnapshot(true);
      return;
    }

    this.updatePlayer(simDt, simDtMs);
    this.updateSeals(simDtMs);
    this.updateHideouts(simDtMs);
    this.updateHazards(simDtMs);
    this.updateWatchtower(simDt, simDtMs);
    this.updateProps(simDtMs);
    this.updateBell(simDtMs);
    this.updateExits();
    this.updateNpcs(simDt, simDtMs, false);
    this.updateGossipProximity(simDtMs);
    this.updateHunters(simDt, simDtMs);
    this.updateWhispers(realDtMs);
    this.updateRings(simDtMs);
    this.updatePopups(realDtMs);
    this.updatePowerBursts(simDtMs);
    this.updateParticles(dt, realDtMs);
    this.updateAmbientParticles(simDt);

    if (this.eavesdropBanner.fulfilledFlashMs > 0) {
      this.eavesdropBanner.fulfilledFlashMs = Math.max(0, this.eavesdropBanner.fulfilledFlashMs - realDtMs);
    }
    this.cameraShake = Math.max(0, this.cameraShake - dt * 28);

    this.pushSnapshot(false);
  }

  private updatePlayer(simDt: number, simDtMs: number): void {
    this.player.squeakCooldownMs = Math.max(0, this.player.squeakCooldownMs - simDtMs);
    this.player.powerCooldownMs = Math.max(0, this.player.powerCooldownMs - simDtMs);
    this.player.dashTimerMs = Math.max(0, this.player.dashTimerMs - simDtMs);
    this.player.flightTimerMs = Math.max(0, this.player.flightTimerMs - simDtMs);
    this.player.invisTimerMs = Math.max(0, this.player.invisTimerMs - simDtMs);
    this.player.slowedMs = Math.max(0, this.player.slowedMs - simDtMs);
    this.player.nettedMs = Math.max(0, this.player.nettedMs - simDtMs);
    this.player.revealedMs = Math.max(0, this.player.revealedMs - simDtMs);
    this.player.squeakLabelTimerMs = Math.max(0, this.player.squeakLabelTimerMs - simDtMs);
    this.player.invulnMs = Math.max(0, this.player.invulnMs - simDtMs);
    this.player.rollIFramesMs = Math.max(0, this.player.rollIFramesMs - simDtMs);
    this.player.hazardPopupCooldownMs = Math.max(0, this.player.hazardPopupCooldownMs - simDtMs);

    if (this.player.mischiefTimerMs > 0) {
      this.player.mischiefTimerMs = Math.max(0, this.player.mischiefTimerMs - simDtMs);
      if (this.player.mischiefTimerMs <= 0) {
        this.player.mischiefStreak = 0;
      }
    }

    // Stamina recharge (+1 every 3000ms up to maxStamina)
    if (this.player.stamina < this.player.maxStamina) {
      this.player.staminaRechargeMs += simDtMs;
      if (this.player.staminaRechargeMs >= STAMINA_RECHARGE_MS) {
        this.player.staminaRechargeMs -= STAMINA_RECHARGE_MS;
        this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + 1);
      }
    } else {
      this.player.staminaRechargeMs = 0;
    }

    // Auto-collect Brass Key when nearby
    if (
      this.brassKey &&
      !this.brassKey.collected &&
      !this.player.hiddenInId &&
      Math.hypot(this.brassKey.x - this.player.x, this.brassKey.y - this.player.y) <= KEY_AUTO_PICKUP_PX
    ) {
      this.collectBrassKey();
    }

    this.player.z =
      this.player.flightTimerMs > 0
        ? Math.min(1, this.player.z + simDt * 4)
        : Math.max(0, this.player.z - simDt * 3);
    this.player.hidden =
      Boolean(this.player.hiddenInId) || (this.player.invisTimerMs > 0 && this.player.revealedMs <= 0);
    this.player.dashing = this.player.dashTimerMs > 0;
    this.player.squash += (1 - this.player.squash) * Math.min(1, simDt * 12);

    if (this.player.hiddenInId) {
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.leanAngle += (0 - this.player.leanAngle) * Math.min(1, simDt * 12);
      return;
    }

    let ix = 0;
    let iy = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iy -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iy += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;

    if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
      if (!this.player.rolling) {
        this.player.facingX = ix;
        this.player.facingY = iy;
      }
      this.player.bobPhase += simDt * 11;
    }

    if (this.player.rolling) {
      this.player.rollTimerMs = Math.max(0, this.player.rollTimerMs - simDtMs);
      this.player.vx = this.player.rollDirX * ROLL_SPEED;
      this.player.vy = this.player.rollDirY * ROLL_SPEED;
      this.checkRollCloseCall();
      if (this.player.rollTimerMs <= 0) {
        this.player.rolling = false;
      }
    } else if (this.player.dashTimerMs > 0 && this.belief.activeTransformation === "ARMOUR") {
      // preserve armour charge burst velocity
    } else {
      let speedMult = 1;
      if (this.player.nettedMs > 0) speedMult = 0.25;
      else if (this.player.slowedMs > 0) speedMult = 0.55;
      else if (this.eavesdropActive) speedMult = 0.6;
      if (this.player.flightTimerMs > 0) speedMult *= 1.38;

      const targetVx = ix * PLAYER_BASE_SPEED * speedMult;
      const targetVy = iy * PLAYER_BASE_SPEED * speedMult;
      const accel = ix !== 0 || iy !== 0 ? PLAYER_ACCEL : PLAYER_DECEL;
      this.player.vx = moveToward(this.player.vx, targetVx, accel * simDt);
      this.player.vy = moveToward(this.player.vy, targetVy, accel * simDt);
    }

    const targetLean = Math.max(-1, Math.min(1, this.player.vx / PLAYER_BASE_SPEED)) * 0.14;
    this.player.leanAngle += (targetLean - this.player.leanAngle) * Math.min(1, simDt * 12);

    // Sub-stepped MTV world collision & smooth corner-sliding so zero object pass-through ever occurs
    const flying = this.player.z > 0.35;
    const dynObs = this.buildDynamicObstacles({ ignoreHideoutId: this.player.hiddenInId });
    const moveDx = this.player.vx * simDt;
    const moveDy = this.player.vy * simDt;
    const moveDist = Math.hypot(moveDx, moveDy);
    const subSteps = Math.max(1, Math.ceil(moveDist / 9));
    let anyCollided = false;

    for (let s = 0; s < subSteps; s++) {
      const nextX = this.player.x + moveDx / subSteps;
      const nextY = this.player.y + moveDy / subSteps;
      const res = resolveWorldCollision(
        nextX,
        nextY,
        PLAYER_RADIUS,
        this.staticObstacles,
        dynObs,
        { flying, mapW: this.map.width, mapH: this.map.height },
      );
      this.player.x = res.x;
      this.player.y = res.y;
      if (res.collided) anyCollided = true;
    }

    // Also run one safety depenetration pass if stationary and an obstacle became solid
    if (subSteps === 1 && moveDist < 0.01) {
      const safe = resolveWorldCollision(
        this.player.x,
        this.player.y,
        PLAYER_RADIUS,
        this.staticObstacles,
        dynObs,
        { flying, mapW: this.map.width, mapH: this.map.height },
      );
      this.player.x = safe.x;
      this.player.y = safe.y;
    }

    if (anyCollided && this.player.rolling) {
      // Allow sliding smoothly along walls rather than sticking dead
      this.player.vx *= 0.85;
      this.player.vy *= 0.85;
    }

    // Keep hybrid aim vector synced: mouse cursor wins when recently moved, otherwise follows facing
    if (this.elapsedMs - this.player.lastMouseAimMs <= 2500) {
      const adx = this.player.aimWorldX - this.player.x;
      const ady = this.player.aimWorldY - this.player.y;
      const alen = Math.hypot(adx, ady);
      if (alen > 4) {
        this.player.aimDirX = adx / alen;
        this.player.aimDirY = ady / alen;
      }
    } else {
      const fLen = Math.hypot(this.player.facingX, this.player.facingY) || 1;
      this.player.aimDirX = this.player.facingX / fLen;
      this.player.aimDirY = this.player.facingY / fLen;
      this.player.aimWorldX = this.player.x + this.player.aimDirX * 92;
      this.player.aimWorldY = this.player.y + this.player.aimDirY * 92;
    }

    // Scamper dust particles while moving along the ground
    const speed = Math.hypot(this.player.vx, this.player.vy);
    this.player.scamperDustTimerMs = Math.max(0, this.player.scamperDustTimerMs - simDtMs);
    if (speed > 45 && !this.player.hidden && this.player.z < 0.2 && this.player.scamperDustTimerMs <= 0) {
      this.player.scamperDustTimerMs = this.player.rolling ? 55 : 140;
      this.particles.push({
        x: this.player.x + (Math.random() - 0.5) * 10,
        y: this.player.y + 8 + (Math.random() - 0.5) * 6,
        vx: -this.player.vx * 0.14 + (Math.random() - 0.5) * 18,
        vy: -10 + (Math.random() - 0.5) * 14,
        size: this.player.rolling ? 4.2 : 2.8,
        color: "#cfc0a3",
        alpha: 0.55,
        lifeMs: 320,
        maxLifeMs: 320,
        kind: "dust",
      });
    }

    const blendFactor = this.hooks.getCrowdStealthFactor?.(
      this.player.x,
      this.player.y,
      this.buildSnapshot(),
    );
    this.player.inCrowdBlend = typeof blendFactor === "number" && blendFactor < 0.7;

    // Advance scene or escape when walking into an unlocked exit
    for (const ex of this.exits) {
      if (!ex.unlocked) continue;
      if (circleIntersectsRect(this.player.x, this.player.y, PLAYER_RADIUS + 14, ex)) {
        this.handleExitBreach(ex);
        break;
      }
    }
  }

  private checkRollCloseCall(): void {
    if (this.player.rollCloseCallAwarded) return;
    for (const h of this.hunters) {
      if (h.mode === "chase" && Math.hypot(h.x - this.player.x, h.y - this.player.y) <= 90) {
        this.player.rollCloseCallAwarded = true;
        this.bumpMischiefStreak();
        this.audio.playCloseDodgeSting?.();
        this.spawnPopup(this.player.x, this.player.y - 36, "CLOSE DODGE!", "#ffd166");
        break;
      }
    }
  }

  private updateSeals(simDtMs: number): void {
    for (const s of this.seals) {
      if (s.flashMs > 0) s.flashMs = Math.max(0, s.flashMs - simDtMs);
    }
  }

  private updateHideouts(simDtMs: number): void {
    for (const h of this.hideouts) {
      if (h.wobbleMs > 0) h.wobbleMs = Math.max(0, h.wobbleMs - simDtMs);
    }
  }

  private updateHazards(simDtMs: number): void {
    const activePower = this.belief.activeTransformation;
    for (const haz of this.hazards) {
      haz.lifeMs -= simDtMs;
      if (
        haz.lifeMs > 0 &&
        !this.player.hiddenInId &&
        this.player.rollIFramesMs <= 0 &&
        this.player.z <= 0.35 &&
        Math.hypot(this.player.x - haz.x, this.player.y - haz.y) <= haz.radius
      ) {
        if (haz.kind === "water") {
          this.player.slowedMs = Math.max(
            this.player.slowedMs,
            activePower === "FIRE_BREATH" ? 2400 : 1600,
          );
          if (this.player.hazardPopupCooldownMs <= 0) {
            this.player.hazardPopupCooldownMs = 1300;
            this.spawnPopup(this.player.x, this.player.y - 32, "SOAKED!", "#5ec2e6");
          }
        } else if (haz.kind === "net") {
          this.player.nettedMs = Math.max(this.player.nettedMs, 1100);
          this.player.flightTimerMs = 0;
          if (this.player.hazardPopupCooldownMs <= 0) {
            this.player.hazardPopupCooldownMs = 1300;
            this.spawnPopup(this.player.x, this.player.y - 32, "SNARED!", "#d4b483");
          }
        } else if (haz.kind === "pitch") {
          this.player.slowedMs = Math.max(this.player.slowedMs, 1800);
          if (this.player.hazardPopupCooldownMs <= 0) {
            this.player.hazardPopupCooldownMs = 1300;
            this.spawnPopup(this.player.x, this.player.y - 32, "PITCH!", "#c29970");
          }
        } else if (haz.kind === "flour") {
          this.player.revealedMs = Math.max(this.player.revealedMs, 2600);
          this.player.invisTimerMs = 0;
          this.player.hidden = false;
          if (this.player.hazardPopupCooldownMs <= 0) {
            this.player.hazardPopupCooldownMs = 1300;
            this.spawnPopup(this.player.x, this.player.y - 32, "DUSTED!", "#f2e5ce");
          }
        }
      }
    }
    this.hazards = this.hazards.filter((h) => h.lifeMs > 0);
  }

  private updateWatchtower(simDt: number, simDtMs: number): void {
    const wt = this.watchtower;
    if (!wt) return;
    wt.angle += simDt * 0.52;
    wt.x = WATCHTOWER_CENTER_X + Math.cos(wt.angle) * WATCHTOWER_ORBIT_RX;
    wt.y = WATCHTOWER_CENTER_Y + Math.sin(wt.angle) * WATCHTOWER_ORBIT_RY;
    wt.alertTriggeredMs = Math.max(0, wt.alertTriggeredMs - simDtMs);

    if (
      !this.player.hiddenInId &&
      !this.player.hidden &&
      Math.hypot(this.player.x - wt.x, this.player.y - wt.y) <= wt.radius
    ) {
      if (wt.alertTriggeredMs <= 0) {
        wt.alertTriggeredMs = 4500;
        this.hornAlertMs = Math.max(this.hornAlertMs, 4500);
        this.spawnRing(this.player.x, this.player.y, 380, "#f4a261", "WATCHTOWER!");
        this.spawnPopup(this.player.x, this.player.y - 38, "WATCHTOWER!", "#ff9f43");
        this.audio.playHornBlast();
        this.audio.setMusicMood("chase");
        const nearest = [...this.hunters]
          .sort(
            (a, b) =>
              Math.hypot(a.x - this.player.x, a.y - this.player.y) -
              Math.hypot(b.x - this.player.x, b.y - this.player.y),
          )
          .slice(0, 2);
        for (const h of nearest) {
          if (h.mode !== "stunned") {
            h.mode = "chase";
            h.lastSeenPlayer = { x: this.player.x, y: this.player.y };
          }
        }
      }
    }
  }

  private updateProps(simDtMs: number): void {
    for (const prop of this.props) {
      if (prop.shakeTimer > 0) prop.shakeTimer = Math.max(0, prop.shakeTimer - simDtMs);
      if (prop.cooldownRemainingMs > 0) {
        prop.cooldownRemainingMs = Math.max(0, prop.cooldownRemainingMs - simDtMs);
        if (prop.cooldownRemainingMs <= 0) {
          prop.toppled = false;
        }
      }
    }
  }

  private updateBell(simDtMs: number): void {
    this.bell.ringTimerMs = Math.max(0, this.bell.ringTimerMs - simDtMs);
    this.bell.distractWindowMs = Math.max(0, this.bell.distractWindowMs - simDtMs);
    this.bell.cooldownMs = Math.max(0, this.bell.cooldownMs - simDtMs);
  }

  private updateExits(): void {
    const allSealsBroken = this.seals.every((s) => s.broken);
    for (const ex of this.exits) {
      if (ex.requiredPower === "MUNDANE") {
        ex.mundaneWindowMs = this.bell.distractWindowMs;
        ex.unlocked = this.player.hasBrassKey && this.bell.distractWindowMs > 0;
      } else {
        ex.unlocked = allSealsBroken && this.belief.activeTransformation === ex.requiredPower;
      }
    }
  }

  private updateNpcs(simDt: number, simDtMs: number, ambientOnly: boolean): void {
    for (const npc of this.npcs) {
      npc.barkRemainingMs = Math.max(0, npc.barkRemainingMs - simDtMs);
      npc.questionRuneTimerMs = Math.max(0, npc.questionRuneTimerMs - simDtMs);
      this.npcWitnessCooldown.set(npc.id, Math.max(0, (this.npcWitnessCooldown.get(npc.id) ?? 0) - simDtMs));
      this.npcGossipCooldown.set(npc.id, Math.max(0, (this.npcGossipCooldown.get(npc.id) ?? 0) - simDtMs));

      if (npc.freezeRemainingMs > 0) {
        npc.freezeRemainingMs = Math.max(0, npc.freezeRemainingMs - simDtMs);
        if (npc.freezeRemainingMs <= 0 && npc.mode === "gasp") {
          npc.mode = "patrol";
        }
        continue;
      }

      if (npc.gossipRemainingMs > 0) {
        npc.gossipRemainingMs = Math.max(0, npc.gossipRemainingMs - simDtMs);
        if (npc.gossipRemainingMs <= 0) {
          npc.mode = "patrol";
          npc.gossipWith = null;
        }
        continue;
      }

      const inv = this.npcInvestigateTarget.get(npc.id);
      let targetX: number;
      let targetY: number;
      if (!ambientOnly && inv && inv.timerMs > 0) {
        inv.timerMs -= simDtMs;
        targetX = inv.x;
        targetY = inv.y;
        npc.mode = "investigate";
        if (Math.hypot(targetX - npc.x, targetY - npc.y) < 34 || inv.timerMs <= 0) {
          this.npcInvestigateTarget.delete(npc.id);
          npc.mode = "patrol";
        }
      } else {
        npc.mode = "patrol";
        const route = NPC_PATROL_ROUTES[npc.id];
        const idx = this.npcWaypointIdx.get(npc.id) ?? 0;
        const wp = route.points[idx];
        targetX = wp.x;
        targetY = wp.y;
        if (Math.hypot(targetX - npc.x, targetY - npc.y) < 16) {
          this.npcWaypointIdx.set(npc.id, (idx + 1) % route.points.length);
        }
      }

      const dx = targetX - npc.x;
      const dy = targetY - npc.y;
      const dist = Math.hypot(dx, dy) || 1;
      const stepDist = Math.min(dist, npc.speed * simDt);
      const prevX = npc.x;
      const prevY = npc.y;
      let moveX = (dx / dist) * stepDist;
      let moveY = (dy / dist) * stepDist;
      const stuckMs = this.npcStuckMs.get(npc.id) ?? 0;
      if (stuckMs > 400) {
        // Tangent steer around solid kiosks, wells, or barrels
        const tx = -moveY;
        const ty = moveX;
        moveX = tx;
        moveY = ty;
      }
      npc.facingX = dx / dist;
      npc.facingY = dy / dist;
      npc.districtId = getDistrictAt(npc.x, npc.y);

      const resolved = resolveWorldCollision(
        npc.x + moveX,
        npc.y + moveY,
        npc.radius,
        this.staticObstacles,
        this.buildDynamicObstacles(),
        { flying: false, mapW: this.map.width, mapH: this.map.height },
      );
      npc.x = resolved.x;
      npc.y = resolved.y;

      const moved = Math.hypot(npc.x - prevX, npc.y - prevY);
      if (stepDist > 0.25 && moved < stepDist * 0.25) {
        const nextStuck = stuckMs + simDtMs;
        this.npcStuckMs.set(npc.id, nextStuck);
        if (nextStuck > 900) {
          const route = NPC_PATROL_ROUTES[npc.id];
          const idx = this.npcWaypointIdx.get(npc.id) ?? 0;
          this.npcWaypointIdx.set(npc.id, (idx + 1) % route.points.length);
          this.npcStuckMs.set(npc.id, 0);
        }
      } else {
        this.npcStuckMs.set(npc.id, 0);
      }
      npc.bobPhase += simDt * 7;
    }
  }

  private updateGossipProximity(simDtMs: number): void {
    for (const [k, v] of this.pendingGossipPairs.entries()) {
      const next = v - simDtMs;
      if (next <= 0) this.pendingGossipPairs.delete(k);
      else this.pendingGossipPairs.set(k, next);
    }

    for (let i = 0; i < this.npcs.length; i++) {
      const a = this.npcs[i];
      if (a.freezeRemainingMs > 0 || a.gossipRemainingMs > 0) continue;
      if ((this.npcGossipCooldown.get(a.id) ?? 0) > 0) continue;

      for (let j = i + 1; j < this.npcs.length; j++) {
        const b = this.npcs[j];
        if (b.freezeRemainingMs > 0 || b.gossipRemainingMs > 0) continue;
        if ((this.npcGossipCooldown.get(b.id) ?? 0) > 0) continue;

        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist > GOSSIP_PROXIMITY_PX) continue;

        const aKnows = this.belief.npcBeliefs[a.id].conviction >= 0.25 || this.belief.npcBeliefs[a.id].priorRumours > 0;
        const bKnows = this.belief.npcBeliefs[b.id].conviction >= 0.25 || this.belief.npcBeliefs[b.id].priorRumours > 0;
        if (!aKnows && !bKnows) continue;

        const speaker =
          this.belief.npcBeliefs[a.id].conviction >= this.belief.npcBeliefs[b.id].conviction ? a : b;
        const listener = speaker.id === a.id ? b : a;
        const pairKey = `${speaker.id}->${listener.id}`;
        if (this.pendingGossipPairs.has(pairKey)) continue;

        const relayMult =
          this.hooks.getGossipRelayMultiplier?.(dist, speaker.id, listener.id) ??
          this.theme.setup.gossipRelayMultiplier;
        const pauseMs = Math.max(1200, Math.round(GOSSIP_PAUSE_MS / Math.max(0.5, relayMult)));

        speaker.mode = "gossip";
        listener.mode = "gossip";
        speaker.gossipWith = listener.id;
        listener.gossipWith = speaker.id;
        speaker.gossipRemainingMs = pauseMs;
        listener.gossipRemainingMs = pauseMs;
        this.npcGossipCooldown.set(speaker.id, 6500);
        this.npcGossipCooldown.set(listener.id, 6500);
        this.pendingGossipPairs.set(pairKey, 9000);

        const sdx = listener.x - speaker.x;
        const sdy = listener.y - speaker.y;
        const slen = Math.hypot(sdx, sdy) || 1;
        speaker.facingX = sdx / slen;
        speaker.facingY = sdy / slen;
        listener.facingX = -sdx / slen;
        listener.facingY = -sdy / slen;

        speaker.bark = "Did you hear what slipped past?";
        speaker.barkRemainingMs = 2000;
        this.spawnWhisperThread(speaker, listener, this.belief.npcBeliefs[speaker.id].hypothesis);

        void this.api.enqueueGossip({
          speakerId: speaker.id,
          listenerId: listener.id,
          districtId: speaker.districtId,
          clockRemainingMs: this.clockRemainingMs,
          playerActionInFlight: this.isPlayerActionInFlight(),
        });
        return;
      }
    }
  }

  private updateHunters(simDt: number, simDtMs: number): void {
    const activePower = this.belief.activeTransformation;
    const armed = this.belief.hunterAdaptation.equippedCounter;
    const alertProgress = this.belief.hunterAdaptation.alertProgress;
    const speedScale = this.getHunterSpeedScale();
    const sightScale = this.getHunterSightScale();
    let anyChasing = false;

    for (let idx = 0; idx < this.hunters.length; idx++) {
      const h = this.hunters[idx];
      const rt = this.hunterRuntime.get(h.id ?? `hunter_${idx}`);
      if (!rt) continue;

      h.hornCooldownMs = Math.max(0, (h.hornCooldownMs ?? 0) - simDtMs);
      h.hornActiveMs = Math.max(0, (h.hornActiveMs ?? 0) - simDtMs);
      rt.trapCooldownMs = Math.max(0, rt.trapCooldownMs - simDtMs);
      rt.counterCooldownMs = Math.max(0, rt.counterCooldownMs - simDtMs);

      if (h.stunRemainingMs > 0) {
        h.stunRemainingMs = Math.max(0, h.stunRemainingMs - simDtMs);
        h.mode = "stunned";
        continue;
      }

      const pdx = this.player.x - h.x;
      const pdy = this.player.y - h.y;
      const pdist = Math.hypot(pdx, pdy);
      const los = hasLineOfSight(h.x, h.y, this.player.x, this.player.y, this.map.walls);
      const inAngle =
        normalizeAngleDiff(Math.atan2(pdy, pdx), Math.atan2(h.facingY, h.facingX)) <=
        h.sightHalfAngleRad;
      const playerElevated =
        (this.hooks.getElevationAt?.(this.player.x, this.player.y) ?? 0) === 1 ||
        this.player.z > 0.2;

      // Sentinel beam burns invisibility in ~1.1s
      if (
        h.archetype === "sentinel" &&
        this.player.hidden &&
        !this.player.hiddenInId &&
        pdist <= h.sightRange * sightScale &&
        inAngle &&
        los
      ) {
        rt.revealChargeMs += simDtMs;
        this.player.invisTimerMs = Math.max(0, this.player.invisTimerMs - simDtMs * 2.4);
        if (rt.revealChargeMs >= 1100 || this.player.invisTimerMs <= 0) {
          this.player.revealedMs = Math.max(this.player.revealedMs, 3000);
          this.player.invisTimerMs = 0;
          this.player.hidden = false;
          rt.revealChargeMs = 0;
          h.mode = "chase";
          h.lastSeenPlayer = { x: this.player.x, y: this.player.y };
          this.spawnPopup(this.player.x, this.player.y - 36, "REVEALED!", "#d8c7ff");
          this.spawnRing(this.player.x, this.player.y, 130, "#c8b6ff", "SPOTTED!");
        }
      } else {
        rt.revealChargeMs = Math.max(0, rt.revealChargeMs - simDtMs * 0.6);
      }

      const baseRange = this.player.hiddenInId
        ? 0
        : this.player.hidden
          ? 42
          : this.player.inCrowdBlend
            ? 110
            : h.sightRange * sightScale;
      const effectiveRange = playerElevated ? baseRange * 0.75 : baseRange;
      const canSee = pdist <= effectiveRange && inAngle && los;

      if (canSee) {
        const wasChasing = h.mode === "chase";
        h.lastSeenPlayer = { x: this.player.x, y: this.player.y };
        h.mode = "chase";
        anyChasing = true;

        if (!wasChasing) {
          this.audio.playHunterVoice?.("spot");
        }

        // Captain rallies the entire pack with a Horn Blast!
        if (h.archetype === "captain" && (h.hornCooldownMs ?? 0) <= 0) {
          h.hornCooldownMs = 9000;
          h.hornActiveMs = 5500;
          this.hornAlertMs = 5500;
          this.spawnRing(h.x, h.y, 440, "#e63946", "! HORN !");
          this.spawnPopup(h.x, h.y - 34, "! HORN !", "#ff5c5c");
          this.audio.playHornBlast();
          this.audio.playHunterVoice?.("horn");
          for (const ally of this.hunters) {
            if (ally === h || ally.mode === "stunned") continue;
            ally.mode = Math.hypot(ally.x - this.player.x, ally.y - this.player.y) < 340 ? "chase" : "investigate";
            ally.lastSeenPlayer = { x: this.player.x, y: this.player.y };
          }
        }
      }

      let targetX = h.x;
      let targetY = h.y;
      let speed = 86;

      if (idx === 0 && activePower && armed === "NONE" && alertProgress >= 0.72) {
        const rack = this.map.racks.find((r) => r.power === activePower);
        if (rack) {
          h.mode = "arming";
          h.targetRackPower = activePower;
          targetX = rack.x;
          targetY = rack.y + 32;
          speed = 116;
        }
      } else if (h.mode === "chase" && h.lastSeenPlayer) {
        anyChasing = true;
        if (h.archetype === "trapper" && canSee) {
          targetX = Math.max(48, Math.min(this.map.width - 48, this.player.x + this.player.vx * 0.62));
          targetY = Math.max(48, Math.min(this.map.height - 48, this.player.y + this.player.vy * 0.62));
        } else {
          targetX = h.lastSeenPlayer.x;
          targetY = h.lastSeenPlayer.y;
        }
        speed = h.archetype === "captain" && (h.hornActiveMs ?? 0) > 0 ? 166 : 144;
        if (Math.hypot(targetX - h.x, targetY - h.y) < 24 && !canSee) {
          h.mode = "patrol";
          h.lastSeenPlayer = null;
        }
      } else if (h.mode === "investigate" && h.lastSeenPlayer) {
        targetX = h.lastSeenPlayer.x;
        targetY = h.lastSeenPlayer.y;
        speed = 114;
        if (Math.hypot(targetX - h.x, targetY - h.y) < 28) {
          h.mode = "patrol";
          h.lastSeenPlayer = null;
        }
      } else {
        h.mode = "patrol";
        const wp = rt.waypoints[rt.wpIdx] ?? rt.waypoints[0] ?? { x: h.x, y: h.y };
        targetX = wp.x;
        targetY = wp.y;
        if (Math.hypot(targetX - h.x, targetY - h.y) < 24) {
          rt.wpIdx = (rt.wpIdx + 1) % rt.waypoints.length;
        }
      }

      const dx = targetX - h.x;
      const dy = targetY - h.y;
      const dist = Math.hypot(dx, dy) || 1;
      h.facingX = dx / dist;
      h.facingY = dy / dist;
      const stepDist = Math.min(dist, speed * speedScale * simDt);
      const prevHx = h.x;
      const prevHy = h.y;
      let moveX = (dx / dist) * stepDist;
      let moveY = (dy / dist) * stepDist;
      if (rt.stuckMs > 380) {
        const tx = -moveY;
        const ty = moveX;
        moveX = tx;
        moveY = ty;
      }

      const hRes = resolveWorldCollision(
        h.x + moveX,
        h.y + moveY,
        16,
        this.staticObstacles,
        this.buildDynamicObstacles(),
        { flying: false, mapW: this.map.width, mapH: this.map.height },
      );
      h.x = hRes.x;
      h.y = hRes.y;

      const hMoved = Math.hypot(h.x - prevHx, h.y - prevHy);
      if (stepDist > 0.25 && hMoved < stepDist * 0.25) {
        rt.stuckMs += simDtMs;
        if (rt.stuckMs > 950 && h.mode === "patrol") {
          rt.wpIdx = (rt.wpIdx + 1) % rt.waypoints.length;
          rt.stuckMs = 0;
        }
      } else {
        rt.stuckMs = 0;
      }
      h.bobPhase += simDt * 8;

      // Trapper drops persistent ground counter hazards every 4800ms
      if (
        h.archetype === "trapper" &&
        rt.trapCooldownMs <= 0 &&
        h.mode === "chase" &&
        pdist <= 230
      ) {
        rt.trapCooldownMs = 4800;
        const hazKind: CounterHazardState["kind"] =
          armed === "WATER_BUCKETS"
            ? "water"
            : armed === "CAPTURE_NETS"
              ? "net"
              : armed === "FLOUR_CLOUDS"
                ? "flour"
                : "pitch";
        this.seqCounter += 1;
        this.hazards.push({
          id: `haz-${this.seqCounter}`,
          kind: hazKind,
          x: Math.max(80, Math.min(this.map.width - 80, h.x + h.facingX * 26)),
          y: Math.max(80, Math.min(this.map.height - 80, h.y + h.facingY * 26)),
          radius: hazKind === "flour" ? 72 : 56,
          lifeMs: 3500,
          maxLifeMs: 3500,
        });
        this.spawnPopup(h.x, h.y - 30, hazKind.toUpperCase() + "!", "#f4a261");
      }

      // Direct armed counter burst against visible player
      if (armed !== "NONE" && rt.counterCooldownMs <= 0 && pdist < 130 && canSee) {
        rt.counterCooldownMs = 4500;
        if (armed === "WATER_BUCKETS" && activePower === "FIRE_BREATH") {
          this.player.slowedMs = 2000;
          this.spawnRing(h.x, h.y, 130, "#4ea8c4", "SPLASH!");
        } else if (armed === "CAPTURE_NETS" && activePower === "FLIGHT") {
          this.player.nettedMs = 1500;
          this.player.flightTimerMs = 0;
          this.spawnRing(this.player.x, this.player.y, 90, "#b89f6a", "NETTED!");
        } else if (armed === "SLOWING_TRAPS" && activePower === "ARMOUR") {
          this.player.slowedMs = 2400;
          this.spawnRing(this.player.x, this.player.y, 90, "#3b2c20", "PITCH!");
        } else if (armed === "FLOUR_CLOUDS" && activePower === "INVISIBILITY") {
          this.player.revealedMs = 3500;
          this.player.hidden = false;
          this.spawnRing(this.player.x, this.player.y, 120, "#f2e5ce", "FLOUR!");
        }
      }

      // Compromised Hideout yank-out!
      if (this.player.hiddenInId) {
        const occupied = this.hideouts.find((hd) => hd.id === this.player.hiddenInId);
        if (
          occupied &&
          occupied.compromised &&
          Math.hypot(h.x - occupied.x, h.y - occupied.y) <= 44
        ) {
          this.player.hiddenInId = null;
          occupied.occupied = false;
          occupied.compromised = false;
          this.spawnPopup(occupied.x, occupied.y - 42, "YANKED OUT!", "#ff5c5c");
          if (this.applyPlayerHit(h)) return;
          continue;
        }
      }

      // Catch & Scarf Heart damage check
      const catchDist = this.player.z > 0.65 || this.player.hidden ? 12 : 28;
      if (
        this.sceneGraceMs <= 0 &&
        this.player.invulnMs <= 0 &&
        this.player.rollIFramesMs <= 0 &&
        this.player.hiddenInId === null &&
        this.player.z <= 0.65 &&
        !(this.player.dashing && activePower === "ARMOUR") &&
        pdist < catchDist
      ) {
        if (this.applyPlayerHit(h)) return;
      }
    }

    this.audio.setMusicMood(anyChasing || this.hornAlertMs > 0 ? "chase" : "stealth");
  }

  private applyPlayerHit(attacker: HunterActorState): boolean {
    this.player.hearts = Math.max(0, this.player.hearts - 1);
    this.player.invulnMs = 1450;
    this.hitStopMs = 85;
    this.cameraShake = 15;
    attacker.stunRemainingMs = 800;
    attacker.mode = "stunned";

    // Safe ~64px knockback away from attacker (full MTV obstacle collision)
    const dx = this.player.x - attacker.x;
    const dy = this.player.y - attacker.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const dynObs = this.buildDynamicObstacles();
    for (let step = 0; step < 8; step++) {
      const res = resolveWorldCollision(
        this.player.x + nx * 8,
        this.player.y + ny * 8,
        PLAYER_RADIUS,
        this.staticObstacles,
        dynObs,
        { flying: false, mapW: this.map.width, mapH: this.map.height },
      );
      this.player.x = res.x;
      this.player.y = res.y;
      if (res.collided) break;
    }

    this.audio.playHeartHit();
    this.spawnPopup(this.player.x, this.player.y - 36, "SCARF TORN!", "#ff5c5c");
    this.spawnRing(this.player.x, this.player.y, 115, "#ff5c5c", "HIT!");

    if (this.player.hearts <= 0) {
      this.phase = "caught";
      this.endReason = "The Hunter pack tore your last scarf heart before dawn broke.";
      this.audio.setMusicMood("stealth");
      this.callbacks.onPhaseChange("caught", this.endReason, null);
      this.pushSnapshot(true);
      return true;
    }
    return false;
  }

  private bumpMischiefStreak(): void {
    this.player.mischiefStreak = Math.min(4, this.player.mischiefStreak + 1);
    this.player.mischiefTimerMs = 13_000;
    this.peakStreak = Math.max(this.peakStreak, this.player.mischiefStreak);
    this.audio.playStreakSting?.(this.player.mischiefStreak);
  }

  private spawnPopup(x: number, y: number, text: string, color: string): void {
    this.seqCounter += 1;
    this.popups.push({
      id: `pop-${this.seqCounter}`,
      x,
      y,
      text,
      color,
      ageMs: 0,
      maxAgeMs: 1150,
    });
    if (this.popups.length > MAX_POPUPS) {
      this.popups.shift();
    }
  }

  private updatePopups(dtMs: number): void {
    for (const p of this.popups) {
      p.ageMs += dtMs;
      p.y -= dtMs * 0.028;
    }
    this.popups = this.popups.filter((p) => p.ageMs < p.maxAgeMs);
  }

  private spawnWhisperThread(
    speaker: NpcActorState,
    listener: NpcActorState,
    power: MythHypothesis,
  ): void {
    this.seqCounter += 1;
    this.whispers.push({
      id: `wh-${this.seqCounter}`,
      fromId: speaker.id,
      toId: listener.id,
      fromX: speaker.x,
      fromY: speaker.y - 26,
      toX: listener.x,
      toY: listener.y - 26,
      power,
      ageMs: 0,
      durationMs: 3200,
    });
  }

  private spawnRing(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    label?: string,
  ): void {
    this.seqCounter += 1;
    this.rings.push({
      id: `ring-${this.seqCounter}`,
      x,
      y,
      radius: 12,
      maxRadius,
      color,
      alpha: 0.9,
      label,
    });
  }

  private spawnDustBurst(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.4;
      const spd = 28 + Math.random() * 55;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3 + Math.random() * 3,
        color: "#d8c7a4",
        alpha: 0.72,
        lifeMs: 360 + Math.random() * 180,
        maxLifeMs: 540,
        kind: "dust",
      });
    }
  }

  private spawnPropParticles(prop: MapPropState): void {
    const joined = prop.sensoryTags.join(" ");
    const isFlour = /flour|white|dust/.test(joined);
    const isFire = /spark|ember|tallow|sulfur|flash/.test(joined);
    const isFeather = /feather|canvas|upward/.test(joined);
    const kind = isFlour ? "flour" : isFire ? "ember" : isFeather ? "feather" : "spark";
    const color = isFlour
      ? "#f2e7d2"
      : isFire
        ? this.theme.palette.fire
        : isFeather
          ? this.theme.palette.flight
          : this.theme.palette.armour;

    for (let i = 0; i < 20; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 95;
      this.particles.push({
        x: prop.x,
        y: prop.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        size: isFlour ? 6 + Math.random() * 5 : 3 + Math.random() * 4,
        color,
        alpha: 0.95,
        lifeMs: 550 + Math.random() * 420,
        maxLifeMs: 970,
        kind,
      });
    }
  }

  private spawnInkParticlesToPlayer(
    fromX: number,
    fromY: number,
    accentHex: string,
    count: number,
  ): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: fromX + (Math.random() - 0.5) * 44,
        y: fromY + (Math.random() - 0.5) * 44,
        vx: (Math.random() - 0.5) * 140,
        vy: (Math.random() - 0.5) * 140,
        size: 4 + Math.random() * 4,
        color: i % 3 === 0 ? accentHex : "#1c1510",
        alpha: 1,
        lifeMs: 1200,
        maxLifeMs: 1200,
        kind: "ink",
        targetX: this.player.x,
        targetY: this.player.y,
      });
    }
  }

  private updateWhispers(dtMs: number): void {
    for (const w of this.whispers) {
      w.ageMs += dtMs;
      const fromNpc = this.npcs.find((n) => n.id === w.fromId);
      const toNpc = this.npcs.find((n) => n.id === w.toId);
      if (fromNpc) {
        w.fromX = fromNpc.x;
        w.fromY = fromNpc.y - 28;
      }
      if (toNpc) {
        w.toX = toNpc.x;
        w.toY = toNpc.y - 28;
      }
    }
    this.whispers = this.whispers.filter((w) => w.ageMs < w.durationMs);
  }

  private updateRings(dtMs: number): void {
    for (const r of this.rings) {
      r.radius += (r.maxRadius - r.radius) * Math.min(1, dtMs / 180) + dtMs * 0.14;
      r.alpha = Math.max(0, 1 - r.radius / r.maxRadius);
    }
    this.rings = this.rings.filter((r) => r.radius < r.maxRadius && r.alpha > 0.02);
  }

  private updatePowerBursts(dtMs: number): void {
    for (const b of this.powerBursts) {
      b.lifeMs -= dtMs;
    }
    this.powerBursts = this.powerBursts.filter((b) => b.lifeMs > 0);
  }

  private updateParticles(dt: number, dtMs: number): void {
    for (const p of this.particles) {
      p.lifeMs -= dtMs;
      if (p.kind === "ink" && p.targetX !== undefined && p.targetY !== undefined) {
        const dx = this.player.x - p.x;
        const dy = this.player.y - p.y;
        p.vx += dx * dt * 11;
        p.vy += dy * dt * 11;
        p.vx *= 0.91;
        p.vy *= 0.91;
      } else {
        p.vx *= 0.95;
        p.vy *= 0.95;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = Math.max(0, p.lifeMs / p.maxLifeMs);
    }
    this.particles = this.particles.filter((p) => p.lifeMs > 0);
  }

  private updateAmbientParticles(simDt: number): void {
    if (this.particles.length > 90 || Math.random() > simDt * 8) return;
    const lamp = this.map.lanterns[Math.floor(Math.random() * this.map.lanterns.length)];
    if (!lamp) return;
    this.particles.push({
      x: lamp.x + (Math.random() - 0.5) * 44,
      y: lamp.y + (Math.random() - 0.5) * 28,
      vx: (Math.random() - 0.5) * 14,
      vy: -14 - Math.random() * 18,
      size: 2.2,
      color: lamp.color,
      alpha: 0.72,
      lifeMs: 1400,
      maxLifeMs: 1400,
      kind: "dust",
    });
  }

  public buildSnapshot(): WorldSnapshot {
    return {
      theme: this.theme,
      belief: this.belief,
      clockRemainingMs: this.clockRemainingMs,
      elapsedMs: this.elapsedMs,
      difficulty: this.difficulty,
      level: this.scene,
      scene: this.scene,
      totalScenes: 3,
      objectives: this.buildObjectiveStatus(),
      player: {
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        vx: this.player.vx,
        vy: this.player.vy,
        facingX: this.player.facingX,
        facingY: this.player.facingY,
        aimDirX: this.player.aimDirX,
        aimDirY: this.player.aimDirY,
        aimWorldX: this.player.aimWorldX,
        aimWorldY: this.player.aimWorldY,
        usingMouseAim: this.elapsedMs - this.player.lastMouseAimMs <= 2500,
        activePower: this.belief.activeTransformation,
        inCrowdBlend: this.player.inCrowdBlend,
        hidden: this.player.hidden,
        dashing: this.player.dashing,
        bobPhase: this.player.bobPhase,
        squash: this.player.squash,
        squeakCooldownMs: this.player.squeakCooldownMs,
        powerCooldownMs: this.player.powerCooldownMs,
        slowedMs: this.player.slowedMs,
        nettedMs: this.player.nettedMs,
        revealedMs: this.player.revealedMs,
        squeakLabelTimerMs: this.player.squeakLabelTimerMs,
        districtId: getDistrictAt(this.player.x, this.player.y),
        hearts: this.player.hearts,
        maxHearts: this.player.maxHearts,
        invulnMs: this.player.invulnMs,
        stamina: this.player.stamina,
        maxStamina: this.player.maxStamina,
        rolling: this.player.rolling,
        leanAngle: this.player.leanAngle,
        hiddenInId: this.player.hiddenInId,
        hasBrassKey: this.player.hasBrassKey,
        mischiefStreak: this.player.mischiefStreak,
        mischiefTimerMs: this.player.mischiefTimerMs,
      },
      aimGuideEnabled: this.aimGuideEnabled,
      paused: this.paused,
      eavesdropActive: this.eavesdropActive,
      phase: this.phase,
      endReason: this.endReason,
      seed: this.seed ?? undefined,
      map: this.map,
      npcs: this.npcs,
      hunter: this.hunters[0],
      hunters: this.hunters,
      seals: this.seals,
      hideouts: this.hideouts,
      hazards: this.hazards,
      watchtower: this.watchtower,
      popups: this.popups,
      sceneTransition: this.sceneTransition,
      brassKey: this.brassKey,
      hitStopMs: this.hitStopMs,
      hornAlertMs: this.hornAlertMs,
      props: this.props,
      kiosks: this.map.kiosks,
      racks: this.map.racks,
      bell: this.bell,
      exits: this.exits,
      activeWhispers: this.whispers,
      acousticRings: this.rings,
      particles: this.particles,
      powerBursts: this.powerBursts,
      cameraShake: this.cameraShake,
      posterCinematic: this.cinematic,
      eavesdropBanner: this.eavesdropBanner,
      nearestInteractable: this.phase === "playing" ? this.findNearestInteractable() : null,
      inFlightGossip: this.inFlightGossip,
      escapedExitLabel: this.escapedExitLabel,
    };
  }

  private pushSnapshot(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudPushMs < 110) return;
    this.lastHudPushMs = now;
    this.callbacks.onSnapshot(this.buildSnapshot());
  }

  private attachDebugHandle(): void {
    const win = window as unknown as Record<string, unknown>;
    win.__WANTED_DEBUG__ = {
      getState: () => this.buildSnapshot(),
      getCoords: () => ({
        scene: this.scene,
        player: {
          x: Math.round(this.player.x),
          y: Math.round(this.player.y),
          hearts: this.player.hearts,
          maxHearts: this.player.maxHearts,
          hasBrassKey: this.player.hasBrassKey,
          hiddenInId: this.player.hiddenInId,
        },
        props: this.props.map((p) => ({
          socketId: p.socketId,
          propId: p.propId,
          x: p.x,
          y: p.y,
          toppled: p.toppled,
        })),
        npcs: this.npcs.map((n) => ({
          id: n.id,
          x: Math.round(n.x),
          y: Math.round(n.y),
          hypothesis: n.hypothesis,
          conviction: n.conviction,
          isBeliever: n.isBeliever,
          mode: n.mode,
        })),
        seals: this.seals.map((s) => ({
          id: s.id,
          label: s.label,
          x: s.x,
          y: s.y,
          hp: s.hp,
          broken: s.broken,
        })),
        hideouts: this.hideouts.map((h) => ({
          id: h.id,
          kind: h.kind,
          x: h.x,
          y: h.y,
          occupied: h.occupied,
          compromised: h.compromised,
        })),
        hunters: this.hunters.map((h) => ({
          id: h.id,
          archetype: h.archetype,
          x: Math.round(h.x),
          y: Math.round(h.y),
          mode: h.mode,
        })),
        hunter: this.hunters[0]
          ? {
              id: this.hunters[0].id,
              archetype: this.hunters[0].archetype,
              x: Math.round(this.hunters[0].x),
              y: Math.round(this.hunters[0].y),
              mode: this.hunters[0].mode,
            }
          : null,
        brassKey: this.brassKey,
        bell: { x: this.bell.x, y: this.bell.y },
        exits: this.exits.map((e) => ({
          id: e.id,
          requiredPower: e.requiredPower,
          x: e.x,
          y: e.y,
          unlocked: e.unlocked,
        })),
      }),
      getQueueDepth: () => this.api.getQueueDepth(),
      advanceSceneForTest: (scene: SceneId) => this.advanceToScene(scene),
      forceBreakSealsForTest: () => {
        for (const s of this.seals) {
          s.hp = 0;
          s.broken = true;
          s.flashMs = 240;
        }
        this.updateExits();
        this.pushSnapshot(true);
      },
    };
  }
}
