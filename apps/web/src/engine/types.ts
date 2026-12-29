import type {
  BeliefState,
  HunterCounter,
  MythHypothesis,
  NpcId,
  PowerType,
  ProceduralVillageSeed,
  PropId,
  ThemeId,
  ThemePack,
} from "@wanted/shared";

declare global {
  const __WANTED_ASSET_MANIFEST__: string[] | undefined;
}

export const METER_PX = 42;
export const WORLD_WIDTH = 1680;
export const WORLD_HEIGHT = 1120;

export const SPRITE_MANIFEST_FILES = [
  "protagonist_base.png",
  "protagonist_fire_breath.png",
  "protagonist_flight.png",
  "protagonist_armour.png",
  "protagonist_invisibility.png",
  "npc_baker.png",
  "npc_child.png",
  "npc_guard.png",
  "npc_merchant.png",
  "npc_blacksmith.png",
  "npc_innkeeper.png",
  "npc_hunter.png",
  "prop_oil_lantern.png",
  "prop_flour_sack_stack.png",
  "prop_anvil_hoist.png",
  "prop_firework_crate.png",
  "prop_cloth_awning_spring.png",
  "prop_smoke_brazier.png",
  "prop_iron_barrel_ramp.png",
  "tile_ground.png",
  "tile_wall.png",
  "poster_base.png",
  "poster_fire_breath.png",
  "poster_flight.png",
  "poster_armour.png",
  "poster_invisibility.png",
] as const;

export type SpriteManifestFile = (typeof SPRITE_MANIFEST_FILES)[number];

export function getAvailableAssetSet(): Set<string> {
  if (typeof __WANTED_ASSET_MANIFEST__ !== "undefined" && Array.isArray(__WANTED_ASSET_MANIFEST__)) {
    return new Set(__WANTED_ASSET_MANIFEST__);
  }
  return new Set();
}

export function resolveThemeAssetUrl(themeId: ThemeId, file: string): string | null {
  const candidate = `/assets/${themeId}/${file}`;
  return getAvailableAssetSet().has(candidate) ? candidate : null;
}

export function resolveAudioAssetUrl(file: string): string | null {
  const candidate = `/assets/audio/${file}`;
  return getAvailableAssetSet().has(candidate) ? candidate : null;
}

export interface DecorationSpec {
  id: string;
  kind: string;
  x: number;
  y: number;
  z?: number;
  scale?: number;
  color?: string;
}

export interface WallRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "timber" | "stone" | "low_hedge" | "roof" | "arch" | "cart";
  blocksSight: boolean;
  blocksFlight?: boolean;
  label?: string;
}

export interface DistrictZone {
  id: "courtyard" | "square" | "market" | "forge" | "gate";
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  ambientHex: string;
}

export interface MapPropState {
  socketId: string;
  propId: PropId;
  label: string;
  sensoryTags: string[];
  x: number;
  y: number;
  districtId: DistrictZone["id"];
  toppled: boolean;
  toppledAtMs: number;
  cooldownRemainingMs: number;
  shakeTimer: number;
  isOpeningProp: boolean;
}

export interface KioskState {
  id: string;
  x: number;
  y: number;
  districtId: DistrictZone["id"];
}

export interface CounterRackState {
  id: string;
  power: PowerType;
  counterId: HunterCounter;
  label: string;
  x: number;
  y: number;
  armed: boolean;
}

export interface ExitState {
  id: string;
  label: string;
  requiredPower: PowerType | "MUNDANE";
  districtId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  unlocked: boolean;
  mundaneWindowMs: number;
}

export interface NpcActorState {
  id: NpcId;
  roleName: string;
  x: number;
  y: number;
  facingX: number;
  facingY: number;
  radius: number;
  speed: number;
  sightRange: number;
  sightHalfAngleRad: number;
  districtId: DistrictZone["id"];
  mode: "patrol" | "gasp" | "gossip" | "investigate" | "flee";
  freezeRemainingMs: number;
  gossipWith: NpcId | null;
  gossipRemainingMs: number;
  bark: string;
  barkRemainingMs: number;
  questionRuneTimerMs: number;
  hypothesis: MythHypothesis;
  conviction: number;
  isBeliever: boolean;
  scepticDoubtHint: string;
  bobPhase: number;
}

export type HunterArchetype = "captain" | "trapper" | "sentinel";

export interface HunterActorState {
  id?: string;
  archetype?: HunterArchetype;
  x: number;
  y: number;
  facingX: number;
  facingY: number;
  sightRange: number;
  sightHalfAngleRad: number;
  mode: "patrol" | "chase" | "arming" | "investigate" | "stunned";
  equippedCounter: HunterCounter;
  alertProgress: number;
  targetRackPower: PowerType | null;
  stunRemainingMs: number;
  bobPhase: number;
  lastSeenPlayer: { x: number; y: number } | null;
  hornCooldownMs?: number;
  hornActiveMs?: number;
}

export interface WardSealState {
  id: string;
  label: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  flashMs: number;
}

export interface HideoutState {
  id: string;
  kind: "hay_cart" | "barrel" | "stall";
  label: string;
  x: number;
  y: number;
  occupied: boolean;
  wobbleMs: number;
  compromised: boolean;
}

export interface CounterHazardState {
  id: string;
  kind: "water" | "net" | "pitch" | "flour";
  x: number;
  y: number;
  radius: number;
  lifeMs: number;
  maxLifeMs: number;
}

export interface WatchtowerBeamState {
  x: number;
  y: number;
  radius: number;
  angle: number;
  alertTriggeredMs: number;
}

export interface FloatingPopupState {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  ageMs: number;
  maxAgeMs: number;
}

export interface SceneTransitionState {
  active: boolean;
  scene: SceneId;
  title: string;
  subtitle: string;
  elapsedMs: number;
  durationMs: number;
}

export interface BrassKeyState {
  x: number;
  y: number;
  collected: boolean;
}

export interface WhisperThread {
  id: string;
  fromId: NpcId;
  toId: NpcId;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  power: PowerType | "MUNDANE";
  ageMs: number;
  durationMs: number;
}

export interface AcousticRing {
  id: string;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  label?: string;
}

export interface ParticleState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  lifeMs: number;
  maxLifeMs: number;
  kind: "ember" | "flour" | "feather" | "ink" | "spark" | "smoke" | "dust";
  targetX?: number;
  targetY?: number;
}

export interface PowerBurstVisual {
  power: PowerType;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  lifeMs: number;
  maxLifeMs: number;
}

export interface BellState {
  x: number;
  y: number;
  districtId: DistrictZone["id"];
  ringTimerMs: number;
  distractWindowMs: number;
  cooldownMs: number;
}

export interface LanternLightSpec {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
  phase: number;
}

export interface InteractableHint {
  kind: "prop" | "bell" | "exit" | "hideout" | "seal" | "key";
  id: string;
  x: number;
  y: number;
  key: string;
  label: string;
}

export interface PosterCinematicState {
  active: boolean;
  power: PowerType;
  epithet: string;
  kioskX: number;
  kioskY: number;
  elapsedRealMs: number;
  durationRealMs: number;
  progress: number;
}

export interface EavesdropBannerState {
  active: boolean;
  speakerId: NpcId | null;
  listenerId: NpcId | null;
  speakerLine: string;
  listenerReply: string;
  doubtHint: string;
  fulfilledFlashMs: number;
}

export interface VillageMapData {
  width: number;
  height: number;
  spawn: { x: number; y: number };
  districts: DistrictZone[];
  walls: WallRect[];
  kiosks: KioskState[];
  racks: CounterRackState[];
  bell: { x: number; y: number; districtId: DistrictZone["id"] };
  lanterns: LanternLightSpec[];
  crowdClusters: Array<{ id: string; x: number; y: number; radius: number }>;
  propSockets: Array<{
    socketId: string;
    x: number;
    y: number;
    districtId: DistrictZone["id"];
    defaultPropId: PropId;
    isOpeningProp: boolean;
  }>;
  exitSpecs: Array<{
    id: string;
    districtId: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }>;
  scene?: SceneId;
  sceneTitle?: string;
  sceneSubtitle?: string;
  sealSpecs?: Array<{ id: string; label: string; x: number; y: number }>;
  hideoutSpecs?: Array<{
    id: string;
    kind: "hay_cart" | "barrel" | "stall";
    label: string;
    x: number;
    y: number;
  }>;
  brassKeyPos?: { x: number; y: number };
  hasCanal?: boolean;
  hasWatchtower?: boolean;
}

export type DifficultyId = "storybook" | "hunted" | "witch_hunt" | "nightmare";
export type SceneId = 1 | 2 | 3;
export type NightLevel = SceneId;

export interface RunObjectiveStatus {
  level: NightLevel;
  nightTitle: string;
  difficulty: DifficultyId;
  primaryStep: string;
  bonusLabel: string;
  bonusCompleted: boolean;
  transformationsCount: number;
  doubtsFulfilled: number;
  witnessesTriggered: number;
  sealsBroken?: number;
  totalSeals?: number;
  peakStreak?: number;
  wardsBreached?: number;
  rank: "S" | "A" | "B" | null;
}

export interface WorldSnapshot {
  theme: ThemePack;
  belief: BeliefState;
  clockRemainingMs: number;
  elapsedMs: number;
  difficulty?: DifficultyId;
  level?: NightLevel;
  scene?: SceneId;
  totalScenes?: number;
  objectives?: RunObjectiveStatus;
  player: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    facingX: number;
    facingY: number;
    aimDirX?: number;
    aimDirY?: number;
    aimWorldX?: number;
    aimWorldY?: number;
    usingMouseAim?: boolean;
    activePower: PowerType | null;
    inCrowdBlend: boolean;
    hidden?: boolean;
    dashing?: boolean;
    bobPhase?: number;
    squash?: number;
    squeakCooldownMs?: number;
    powerCooldownMs?: number;
    slowedMs?: number;
    nettedMs?: number;
    revealedMs?: number;
    squeakLabelTimerMs?: number;
    districtId?: DistrictZone["id"];
    hearts?: number;
    maxHearts?: number;
    invulnMs?: number;
    stamina?: number;
    maxStamina?: number;
    rolling?: boolean;
    leanAngle?: number;
    hiddenInId?: string | null;
    hasBrassKey?: boolean;
    mischiefStreak?: number;
    mischiefTimerMs?: number;
  };
  aimGuideEnabled?: boolean;
  paused?: boolean;
  eavesdropActive: boolean;
  drawerOpen?: boolean;
  phase: "title" | "playing" | "escaped" | "caught" | "sunrise";
  endReason?: string;
  seed?: ProceduralVillageSeed;
  map?: VillageMapData;
  npcs?: NpcActorState[];
  hunter?: HunterActorState;
  hunters?: HunterActorState[];
  seals?: WardSealState[];
  hideouts?: HideoutState[];
  hazards?: CounterHazardState[];
  watchtower?: WatchtowerBeamState | null;
  popups?: FloatingPopupState[];
  sceneTransition?: SceneTransitionState | null;
  brassKey?: BrassKeyState | null;
  hitStopMs?: number;
  hornAlertMs?: number;
  props?: MapPropState[];
  kiosks?: KioskState[];
  racks?: CounterRackState[];
  bell?: BellState;
  exits?: ExitState[];
  activeWhispers?: WhisperThread[];
  acousticRings?: AcousticRing[];
  particles?: ParticleState[];
  powerBursts?: PowerBurstVisual[];
  cameraShake?: number;
  posterCinematic?: PosterCinematicState | null;
  eavesdropBanner?: EavesdropBannerState;
  nearestInteractable?: InteractableHint | null;
  inFlightGossip?: { speakerId: NpcId; listenerId: NpcId } | null;
  escapedExitLabel?: string | null;
}

export interface RendererCallbacks {
  onReady?: () => void;
}

export interface WorldRenderer {
  mount(container: HTMLElement): void | Promise<void>;
  update(snapshot: WorldSnapshot, simDt: number): void;
  triggerPosterCinematic(power: PowerType, epithet: string): void;
  setEavesdrop(active: boolean): void;
  screenToWorld?(clientX: number, clientY: number): { x: number; y: number } | null;
  resize(width: number, height: number): void;
  dispose(): void;
}

export interface WorldFeature {
  createRenderer?(theme: ThemePack, callbacks?: RendererCallbacks): WorldRenderer;
  getElevationAt?(x: number, y: number): 0 | 1;
  getGossipRelayMultiplier?(dist: number, fromId: NpcId, toId: NpcId): number;
  getCrowdStealthFactor?(x: number, y: number, state: WorldSnapshot): number;
  getAcousticRingScale?(): number;
  renderUnderlay?(ctxOrStage: unknown, state: WorldSnapshot): void;
  renderOverlay?(ctxOrStage: unknown, state: WorldSnapshot): void;
  getMapDecorations?(mapData: unknown): DecorationSpec[];
}

export type VariantHooks = WorldFeature;
