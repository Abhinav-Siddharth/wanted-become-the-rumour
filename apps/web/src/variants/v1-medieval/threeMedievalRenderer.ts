import * as THREE from "three";
import type { MythHypothesis, PowerType, ThemePack } from "@wanted/shared";
import { evaluateWhipPanWeight } from "../../poster/cinematic.js";
import {
  SPRITE_MANIFEST_FILES,
  resolveThemeAssetUrl,
  type BrassKeyState,
  type CounterHazardState,
  type FloatingPopupState,
  type HideoutState,
  type HunterActorState,
  type MapPropState,
  type PowerBurstVisual,
  type RendererCallbacks,
  type SpriteManifestFile,
  type VillageMapData,
  type WallRect,
  type WardSealState,
  type WatchtowerBeamState,
  type WorldRenderer,
  type WorldSnapshot,
} from "../../engine/types.js";

const CAM_PLAY_Y = 278;
const CAM_PLAY_Z = 605;
const CAM_LOOK_Y = 60;
const CAM_LOOK_Z_LEAD = -52;
const CARD_TILT_X = -0.22;
const MAX_PARTICLES = 360;
const AMBIENT_MOTE_COUNT = 64;
const BURST_MIN_HOLD_MS = 1150;
const WHISPER_SEGMENTS = 24;

function hexToColor(hex: string, fallback = 0x161311): THREE.Color {
  const c = new THREE.Color();
  try {
    c.set(hex);
  } catch {
    c.setHex(fallback);
  }
  return c;
}

function getHypothesisHex(theme: ThemePack, hyp: MythHypothesis): string {
  switch (hyp) {
    case "FIRE_BREATH":
      return "#ff9e2c";
    case "FLIGHT":
      return theme.palette.flight;
    case "ARMOUR":
      return theme.palette.armour;
    case "INVISIBILITY":
      return theme.palette.invisibility;
    default:
      return "#f0d494";
  }
}

interface CutoutRig {
  root: THREE.Group;
  card: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  shadow: THREE.Mesh;
  aura?: THREE.Mesh;
  currentTexKey: string;
  usingFallback: boolean;
  baseW: number;
  baseH: number;
  flipScale: number;
}

interface SpriteLabelEntry {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  cacheKey: string;
  aspect: number;
  lineCount: number;
}

interface KioskVisual {
  id: string;
  x: number;
  y: number;
  posterMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshBasicMaterial;
  pipMats: THREE.MeshBasicMaterial[];
  currentPosterKey: string;
  usingFallback: boolean;
  flameRing: THREE.Mesh;
  flameRingMat: THREE.MeshBasicMaterial;
}

interface ExitVisual {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  leftDoor: THREE.Group;
  rightDoor: THREE.Group;
  vistaMesh: THREE.Mesh;
  beamGroup: THREE.Group;
  glowMat: THREE.MeshBasicMaterial;
  openBlend: number;
}

interface RackVisual {
  id: string;
  beaconMat: THREE.MeshBasicMaterial;
}

interface OccludableStructure {
  group: THREE.Group;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  materials: Array<THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>;
  currentOpacity: number;
}

interface HeldBurst {
  power: PowerType;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  ageMs: number;
  durationMs: number;
}

interface AmbientMote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  kind: "ember" | "leaf" | "smoke";
}

interface FlameVfxSlot {
  group: THREE.Group;
  plumes: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; offset: number; wobble: number }>;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface CanalRippleItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  minX: number;
  maxX: number;
  speed: number;
  phase: number;
  baseScaleX: number;
}

interface SealVisual {
  group: THREE.Group;
  obelisk: THREE.Mesh;
  obeliskMat: THREE.MeshStandardMaterial;
  crystal: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  orbitRing: THREE.Mesh;
  baseRingMat: THREE.MeshBasicMaterial;
  rubbleGroup: THREE.Group;
  tetherLine: THREE.Line;
  tetherPosAttr: THREE.BufferAttribute;
  tetherMat: THREE.LineBasicMaterial;
}

interface HideoutVisual {
  group: THREE.Group;
  propGroup: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  lidMesh?: THREE.Mesh;
  kind: HideoutState["kind"];
}

interface HazardVisual {
  group: THREE.Group;
  kind: CounterHazardState["kind"];
  materials: Array<THREE.MeshBasicMaterial | THREE.SpriteMaterial>;
  geometries: THREE.BufferGeometry[];
  bubbles?: THREE.Mesh[];
  puffs?: THREE.Sprite[];
  ringMesh?: THREE.Mesh;
}

interface HunterCounterSlot {
  group: THREE.Group;
  waterLine: THREE.Mesh;
  waterPuddle: THREE.Mesh;
  waterDroplets: THREE.Mesh[];
  netArcMesh: THREE.Mesh;
  trapPoolMesh: THREE.Mesh;
  flourCloudMesh: THREE.Mesh;
}

interface PopupVisual {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  aspect: number;
  baseH: number;
}

const SEAL_TETHER_SEGMENTS = 16;
const WATCHTOWER_SOURCE = { x: 840, y: 248, z: 54 };
const CANAL_BRIDGES = [
  { xMin: 410, xMax: 550 },
  { xMin: 1120, xMax: 1260 },
] as const;

export class MedievalThreeRenderer implements WorldRenderer {
  private theme: ThemePack;
  private callbacks: RendererCallbacks;

  private container: HTMLElement | null = null;
  private vignetteEl: HTMLDivElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 16 / 10, 12, 4600);

  private hemiLight: THREE.HemisphereLight | null = null;
  private dirLight: THREE.DirectionalLight | null = null;
  private warmRimLight: THREE.DirectionalLight | null = null;
  private skyMat: THREE.MeshBasicMaterial | null = null;
  private cachedSightWalls: WallRect[] = [];
  private heroBurstLight: THREE.PointLight | null = null;
  private hearthLight: THREE.PointLight | null = null;

  private horizonGroup = new THREE.Group();
  private cloudSprites: Array<{ mesh: THREE.Mesh; baseOffsetX: number; speed: number; phase: number }> = [];
  private staticGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private featureGroup = new THREE.Group();
  private whisperGroup = new THREE.Group();
  private ringGroup = new THREE.Group();
  private burstGroup = new THREE.Group();
  private hintGroup = new THREE.Group();
  private counterVfxGroup = new THREE.Group();
  private cornerEaveGroup = new THREE.Group();

  private viewW = 1440;
  private viewH = 900;
  private camX = 480;
  private camY = CAM_PLAY_Y;
  private camZ = 420 + CAM_PLAY_Z;
  private lookX = 480;
  private lookY = CAM_LOOK_Y;
  private lookZ = 420 + CAM_LOOK_Z_LEAD;
  private eavesdropActive = false;
  private timeSec = 0;
  private disposed = false;
  private readyFired = false;
  private mapBuilt = false;
  private builtSceneId = -1;
  private buildingScene = false;
  private currentGroundTint = 0x94a9cc;

  // Texture & GPU ownership sets for spotless dispose()
  private textures = new Map<string, THREE.Texture>();
  private fallbackTextures = new Map<string, THREE.CanvasTexture>();
  private ownedTextures = new Set<THREE.Texture>();
  private ownedGeometries = new Set<THREE.BufferGeometry>();
  private ownedMaterials = new Set<THREE.Material>();
  private sceneTextures = new Set<THREE.Texture>();
  private sceneGeometries = new Set<THREE.BufferGeometry>();
  private sceneMaterials = new Set<THREE.Material>();

  private groundMeshMat: THREE.MeshStandardMaterial | null = null;
  private wallTileMats: THREE.MeshStandardMaterial[] = [];
  private cobbleBumpTex: THREE.CanvasTexture | null = null;
  private aimGroup = new THREE.Group();
  private aimConeMesh: THREE.Mesh | null = null;
  private aimConeMat: THREE.MeshBasicMaterial | null = null;
  private aimArrowMesh: THREE.Mesh | null = null;
  private aimArrowMat: THREE.MeshBasicMaterial | null = null;
  private aimCursorRing: THREE.Mesh | null = null;
  private aimCursorMat: THREE.MeshBasicMaterial | null = null;
  private aimRaycaster = new THREE.Raycaster();
  private aimNdc = new THREE.Vector2();
  private aimGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private aimHitPoint = new THREE.Vector3();

  // Shared unit geometries
  private unitPlane = new THREE.PlaneGeometry(1, 1);
  private shadowDiscGeo = new THREE.CircleGeometry(1, 20);
  private ringGeo = new THREE.RingGeometry(0.8, 1.0, 32);
  private shadowTex: THREE.CanvasTexture | null = null;
  private particleTex: THREE.CanvasTexture | null = null;
  private warmPoolTex: THREE.CanvasTexture | null = null;
  private smokeTex: THREE.CanvasTexture | null = null;
  private roofTileTex: THREE.CanvasTexture | null = null;
  private awningTex: THREE.CanvasTexture | null = null;
  private bannerTex: THREE.CanvasTexture | null = null;
  private sunriseVistaTex: THREE.CanvasTexture | null = null;
  private flamePlumeTex: THREE.CanvasTexture | null = null;
  private hayStrawTex: THREE.CanvasTexture | null = null;

  // Pools & entity state
  private entityRigs = new Map<string, CutoutRig>();
  private coneMeshes = new Map<
    string,
    {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      positions: Float32Array;
      posAttr: THREE.BufferAttribute;
      key: string;
    }
  >();
  private labelEntries = new Map<string, SpriteLabelEntry>();
  private kioskVisuals: KioskVisual[] = [];
  private exitVisuals = new Map<string, ExitVisual>();
  private rackVisuals = new Map<string, RackVisual>();
  private occludables: OccludableStructure[] = [];
  private lanternSways: Array<{
    group: THREE.Group;
    phase: number;
    light?: THREE.PointLight;
    baseIntensity: number;
    poolMat: THREE.MeshBasicMaterial;
  }> = [];
  private chimneyPositions: Array<{ x: number; y: number; z: number }> = [];
  private brazierFlames: Array<{ mesh: THREE.Mesh; phase: number; baseY: number }> = [];
  private bellGroup: THREE.Group | null = null;

  // Cinematic flame vortex around levitating hero (ref-1)
  private cineVortexGroup = new THREE.Group();
  private cineVortexArcs: THREE.Mesh[] = [];
  private cineVortexWisps: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; angle: number; radius: number; yOff: number }> = [];
  private cineLinkLine: THREE.Line | null = null;
  private cineLinkPositions = new Float32Array((WHISPER_SEGMENTS + 1) * 3);
  private cineLinkPosAttr: THREE.BufferAttribute | null = null;

  // Pooled whisper ribbons (dual-strand + glowing dragon-smoke wisps, ref-3)
  private whisperPool: Array<{
    line: THREE.Line;
    positions: Float32Array;
    posAttr: THREE.BufferAttribute;
    mat: THREE.LineBasicMaterial;
    lineUpper: THREE.Line;
    upperPositions: Float32Array;
    upperPosAttr: THREE.BufferAttribute;
    upperMat: THREE.LineBasicMaterial;
    wisps: THREE.Sprite[];
    wispMat: THREE.SpriteMaterial;
  }> = [];

  // Pooled acoustic rings
  private ringPool: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];

  // Held elemental bursts (>= 1150ms visible duration!)
  private heldBursts: HeldBurst[] = [];
  private lastBurstSignature = "";
  private burstSlots: FlameVfxSlot[] = [];

  // Hunter counter VFX slots (up to 3 hunters): water arc, net arc, pitch pool, flour cloud
  private hunterCounterSlots: HunterCounterSlot[] = [];
  private trackedHunterRigIds = new Set<string>();
  private trackedHunterConeIds = new Set<string>();
  private trackedHornLabelIds = new Set<string>();

  // Multi-scene landmarks & dynamic objective props
  private canalRipples: CanalRippleItem[] = [];
  private watchtowerBeamGroup: THREE.Group | null = null;
  private watchtowerOriginGroup: THREE.Group | null = null;
  private watchtowerConeMat: THREE.MeshBasicMaterial | null = null;
  private watchtowerConeMesh: THREE.Mesh | null = null;
  private watchtowerGroundDisc: THREE.Mesh | null = null;
  private watchtowerDiscMat: THREE.MeshBasicMaterial | null = null;
  private watchtowerGroundRing: THREE.Mesh | null = null;
  private watchtowerRingMat: THREE.MeshBasicMaterial | null = null;
  private watchtowerOrbMat: THREE.MeshBasicMaterial | null = null;
  private sealVisuals = new Map<string, SealVisual>();
  private hideoutVisuals = new Map<string, HideoutVisual>();
  private hazardVisuals = new Map<string, HazardVisual>();
  private popupVisuals = new Map<string, PopupVisual>();
  private brassKeyGroup: THREE.Group | null = null;
  private brassKeySpinner: THREE.Group | null = null;
  private brassKeyPillarMat: THREE.MeshBasicMaterial | null = null;

  // Particle system
  private particleGeo = new THREE.BufferGeometry();
  private particlePositions = new Float32Array(MAX_PARTICLES * 3);
  private particleColors = new Float32Array(MAX_PARTICLES * 3);
  private ambientMotes: AmbientMote[] = [];

  // Diegetic coin (E) prompt & opening hints
  private coinPromptEntry: SpriteLabelEntry | null = null;
  private openingHints: Array<{ entry: SpriteLabelEntry; baseX: number; baseY: number; baseZ: number; phase: number }> = [];

  // Manual poster cinematic trigger fallback
  private manualCinematic: { power: PowerType; epithet: string; ageMs: number } | null = null;

  // Reusable scratch vectors (zero per-frame allocations)
  private tmpV0 = new THREE.Vector3();
  private tmpV1 = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private tmpColor = new THREE.Color();

  constructor(theme: ThemePack, callbacks: RendererCallbacks = {}) {
    this.theme = theme;
    this.callbacks = callbacks;
    this.trackGeo(this.unitPlane);
    this.trackGeo(this.shadowDiscGeo);
    this.trackGeo(this.ringGeo);
    this.trackGeo(this.particleGeo);
    this.initAmbientMotes();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeometries.add(g);
    if (this.buildingScene) this.sceneGeometries.add(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMaterials.add(m);
    if (this.buildingScene) this.sceneMaterials.add(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.ownedTextures.add(t);
    if (this.buildingScene) this.sceneTextures.add(t);
    return t;
  }

  private initAmbientMotes(): void {
    this.ambientMotes = [];
    for (let i = 0; i < AMBIENT_MOTE_COUNT; i++) {
      const kind: AmbientMote["kind"] =
        i < 26 ? "ember" : i < 48 ? "leaf" : "smoke";
      this.ambientMotes.push({
        x: 60 + Math.random() * 1560,
        y: kind === "smoke" ? 90 + Math.random() * 150 : 12 + Math.random() * 170,
        z: 60 + Math.random() * 980,
        vx: kind === "leaf" ? 18 + Math.random() * 16 : kind === "ember" ? 6 + Math.random() * 10 : 4 + Math.random() * 6,
        vy: kind === "leaf" ? -(14 + Math.random() * 14) : 14 + Math.random() * 22,
        vz: kind === "leaf" ? 10 + Math.random() * 12 : (Math.random() - 0.5) * 6,
        phase: Math.random() * Math.PI * 2,
        kind,
      });
    }
  }

  public mount(container: HTMLElement): void {
    this.container = container;
    this.viewW = Math.max(320, container.clientWidth || window.innerWidth);
    this.viewH = Math.max(240, container.clientHeight || window.innerHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(this.viewW, this.viewH, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.inset = "0";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    // Subtle twilight vignette keeping center clear and bright
    const vignette = document.createElement("div");
    vignette.style.position = "absolute";
    vignette.style.inset = "0";
    vignette.style.pointerEvents = "none";
    vignette.style.background = [
      "radial-gradient(ellipse at 50% 48%, rgba(255,190,90,0.04) 0%, rgba(12,24,48,0) 58%, rgba(8,16,32,0.42) 100%)",
      "linear-gradient(180deg, rgba(10,22,44,0.18) 0%, rgba(10,22,44,0) 18%, rgba(10,22,44,0) 84%, rgba(12,16,28,0.34) 100%)",
    ].join(", ");
    container.appendChild(vignette);
    this.vignetteEl = vignette;

    // Deep royal-indigo twilight backdrop & gentle blue atmospheric haze (ref-1..4)
    this.scene.background = new THREE.Color("#102442");
    this.scene.fog = new THREE.FogExp2("#19345a", 0.00038);

    // Balanced cool royal-blue moonlight vs warm golden bounce (never muddy flat black!)
    const hemi = new THREE.HemisphereLight(0x8bb6f2, 0x4b3526, 1.15);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const moon = new THREE.DirectionalLight(0xc2dcff, 1.54);
    moon.position.set(-260, 560, 380);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.near = 60;
    moon.shadow.camera.far = 2200;
    moon.shadow.camera.left = -680;
    moon.shadow.camera.right = 680;
    moon.shadow.camera.top = 520;
    moon.shadow.camera.bottom = -520;
    moon.shadow.bias = -0.0005;
    moon.shadow.normalBias = 0.04;
    moon.target.position.set(840, 0, 560);
    this.scene.add(moon, moon.target);
    this.dirLight = moon;

    // Warm golden rim accent light coming across courtyard street
    const warmRim = new THREE.DirectionalLight(0xffbe6a, 0.48);
    warmRim.position.set(1250, 220, 900);
    this.scene.add(warmRim);
    this.warmRimLight = warmRim;

    // Dynamic hero PointLight dedicated to active elemental burst / poster cinematic
    const burstLight = new THREE.PointLight(0xff9c2a, 0, 520, 1.4);
    burstLight.castShadow = false;
    this.scene.add(burstLight);
    this.heroBurstLight = burstLight;

    // Shared procedural textures
    this.shadowTex = this.createRadialDiscTexture("rgba(10, 18, 36, 0.62)", "rgba(10, 18, 36, 0)");
    this.particleTex = this.createRadialDiscTexture("rgba(255, 255, 255, 1)", "rgba(255, 240, 200, 0)");
    this.warmPoolTex = this.createRadialDiscTexture("rgba(255, 198, 92, 0.56)", "rgba(232, 132, 36, 0)");
    this.smokeTex = this.createRadialDiscTexture("rgba(255, 212, 128, 0.85)", "rgba(232, 120, 32, 0)");
    this.roofTileTex = this.createRoofTileTexture();
    this.awningTex = this.createAwningStripeTexture();
    this.bannerTex = this.createWheatBannerTexture();
    this.sunriseVistaTex = this.createSunriseForestVistaTexture();
    this.flamePlumeTex = this.createFlamePlumeTexture();
    this.hayStrawTex = this.createHayStrawTexture();
    this.cobbleBumpTex = this.createCobbleReliefTexture();

    this.buildHorizonBackdrop();
    this.buildCornerForegroundEaves();
    this.buildCineVortex();
    this.buildHunterCounterSlots();
    this.buildWatchtowerBeam();
    this.buildBrassKeyVisual();
    this.buildAimReticle();

    this.scene.add(
      this.horizonGroup,
      this.staticGroup,
      this.ringGroup,
      this.aimGroup,
      this.dynamicGroup,
      this.featureGroup,
      this.whisperGroup,
      this.burstGroup,
      this.counterVfxGroup,
      this.cineVortexGroup,
      this.hintGroup,
    );
    this.scene.add(this.cornerEaveGroup);

    // Pooled particle mesh
    this.particleGeo.setAttribute("position", new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleGeo.setAttribute("color", new THREE.BufferAttribute(this.particleColors, 3));
    const pMat = this.trackMat(
      new THREE.PointsMaterial({
        size: 13,
        sizeAttenuation: false,
        vertexColors: true,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        map: this.particleTex,
        blending: THREE.AdditiveBlending,
      }),
    );
    const points = new THREE.Points(this.particleGeo, pMat);
    points.frustumCulled = false;
    points.renderOrder = 36;
    this.scene.add(points);

    // Pre-allocate burst VFX slots
    for (let i = 0; i < 4; i++) {
      this.burstSlots.push(this.createBurstSlot());
    }

    this.loadManifestTextures();
    this.updateCameraProjection();

    if (!this.readyFired) {
      this.readyFired = true;
      this.callbacks.onReady?.();
    }
  }

  private createRadialDiscTexture(inner: string, outer: string): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.5, inner);
      grad.addColorStop(1, outer);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createCobbleReliefTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#181818";
      ctx.fillRect(0, 0, 256, 256);
      const rows = 8;
      const cols = 8;
      const cw = 256 / cols;
      const ch = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + offset + 2;
          const y = r * ch + 2;
          const w = cw - 4;
          const h = ch - 4;
          const cx = x + w / 2;
          const cy = y + h / 2;
          const g = ctx.createRadialGradient(cx - 2, cy - 2, 2, cx, cy, Math.max(w, h) * 0.65);
          const peak = 215 + ((r * 13 + c * 29) % 35);
          g.addColorStop(0, `rgb(${peak},${peak},${peak})`);
          g.addColorStop(0.75, "rgb(142,142,142)");
          g.addColorStop(1, "rgb(36,36,36)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, 6);
          ctx.fill();
        }
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(11, 7);
    return tex;
  }

  private createAimConeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 256, 256);
      // Sector pointing downward along +V / +Z world axis from center (128, 22)
      const ox = 128;
      const oy = 22;
      const r = 214;
      const half = 0.44;
      const start = Math.PI / 2 - half;
      const end = Math.PI / 2 + half;

      const grad = ctx.createRadialGradient(ox, oy, 10, ox, oy, r);
      grad.addColorStop(0, "rgba(255, 240, 180, 0.72)");
      grad.addColorStop(0.55, "rgba(255, 210, 110, 0.28)");
      grad.addColorStop(1, "rgba(255, 190, 90, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, r, start, end);
      ctx.closePath();
      ctx.fill();

      // Subtle crisp outer rim arcs
      ctx.strokeStyle = "rgba(255, 242, 190, 0.72)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ox + Math.cos(start) * 24, oy + Math.sin(start) * 24);
      ctx.lineTo(ox + Math.cos(start) * (r * 0.85), oy + Math.sin(start) * (r * 0.85));
      ctx.moveTo(ox + Math.cos(end) * 24, oy + Math.sin(end) * 24);
      ctx.lineTo(ox + Math.cos(end) * (r * 0.85), oy + Math.sin(end) * (r * 0.85));
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 248, 210, 0.55)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ox, oy, r * 0.68, start + 0.03, end - 0.03);
      ctx.stroke();
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createAimArrowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 96, 128);
      ctx.strokeStyle = "rgba(255, 242, 192, 0.88)";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(48, 12);
      ctx.lineTo(48, 92);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(24, 68);
      ctx.lineTo(48, 102);
      ctx.lineTo(72, 68);
      ctx.stroke();
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildAimReticle(): void {
    const coneTex = this.createAimConeTexture();
    const coneGeo = this.trackGeo(new THREE.PlaneGeometry(156, 168));
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, 74);
    const coneMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: coneTex,
        color: 0xffc85a,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.position.y = 3.75;
    coneMesh.renderOrder = 8;

    const arrowTex = this.createAimArrowTexture();
    const arrowGeo = this.trackGeo(new THREE.PlaneGeometry(28, 52));
    arrowGeo.rotateX(-Math.PI / 2);
    arrowGeo.translate(0, 0, 46);
    const arrowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: arrowTex,
        color: 0xffe49c,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
    arrowMesh.position.y = 3.85;
    arrowMesh.renderOrder = 9;

    const cursorGeo = this.trackGeo(new THREE.RingGeometry(11, 15, 24));
    cursorGeo.rotateX(-Math.PI / 2);
    const cursorMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe084,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const cursorRing = new THREE.Mesh(cursorGeo, cursorMat);
    cursorRing.position.y = 3.92;
    cursorRing.renderOrder = 10;

    this.aimGroup.add(coneMesh, arrowMesh, cursorRing);
    this.aimGroup.visible = false;
    this.aimConeMesh = coneMesh;
    this.aimConeMat = coneMat;
    this.aimArrowMesh = arrowMesh;
    this.aimArrowMat = arrowMat;
    this.aimCursorRing = cursorRing;
    this.aimCursorMat = cursorMat;
  }

  public screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!this.renderer || this.disposed) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.aimNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.aimNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.aimRaycaster.setFromCamera(this.aimNdc, this.camera);
    const hit = this.aimRaycaster.ray.intersectPlane(this.aimGroundPlane, this.aimHitPoint);
    if (!hit) return null;
    return { x: hit.x, y: hit.z };
  }

  private createRoofTileTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#8d3422";
      ctx.fillRect(0, 0, 256, 256);
      const rows = 8;
      const cols = 8;
      const rw = 256 / cols;
      const rh = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (rw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * rw + offset;
          const y = r * rh;
          const shade = ((r * 7 + c * 13) % 5) * 6;
          ctx.fillStyle = `rgb(${168 + shade}, ${66 + Math.floor(shade * 0.4)}, ${44})`;
          ctx.beginPath();
          ctx.roundRect(x + 1, y + 1, rw - 2, rh - 1, [3, 3, 10, 10]);
          ctx.fill();
          ctx.strokeStyle = "#481c14";
          ctx.lineWidth = 2;
          ctx.stroke();
          // Warm highlight ridge on each scalloped shingle
          ctx.fillStyle = "rgba(255, 198, 128, 0.22)";
          ctx.fillRect(x + 5, y + 3, rw - 10, 4);
        }
      }
      // Subtle moss patches
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = "rgba(86, 118, 62, 0.42)";
        ctx.beginPath();
        ctx.arc((i * 53) % 240, (i * 89) % 240, 8 + (i % 6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createAwningStripeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#b8362a" : "#f2e5cb";
        ctx.fillRect(i * 32, 0, 32, 128);
      }
      ctx.fillStyle = "rgba(20, 14, 12, 0.16)";
      ctx.fillRect(0, 96, 256, 32);
      ctx.strokeStyle = "#2d1a14";
      ctx.lineWidth = 4;
      ctx.strokeRect(0, 0, 256, 128);
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }


  private createWheatBannerTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 192;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#9b2622";
      ctx.fillRect(0, 0, 96, 160);
      ctx.beginPath();
      ctx.moveTo(0, 160);
      ctx.lineTo(48, 192);
      ctx.lineTo(96, 160);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#e8b44c";
      ctx.lineWidth = 5;
      ctx.strokeRect(8, 8, 80, 144);
      // Stylized golden wheat sheaf crest
      ctx.strokeStyle = "#f2c86a";
      ctx.fillStyle = "#f2c86a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(48, 134);
      ctx.lineTo(48, 42);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const y = 52 + i * 16;
        ctx.beginPath();
        ctx.ellipse(37, y, 10, 4.5, -0.5, 0, Math.PI * 2);
        ctx.ellipse(59, y, 10, 4.5, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }


  private createSunriseForestVistaTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, "#ffeaa0");
      grad.addColorStop(0.45, "#f7b84b");
      grad.addColorStop(0.75, "#9cc86e");
      grad.addColorStop(1, "#3f6934");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      // Radiant sun disc & diagonal shafts
      ctx.fillStyle = "#fff8dc";
      ctx.beginPath();
      ctx.arc(128, 118, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 246, 200, 0.34)";
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(128, 118);
        ctx.lineTo(128 + i * 52 - 18, 256);
        ctx.lineTo(128 + i * 52 + 18, 256);
        ctx.closePath();
        ctx.fill();
      }
      // Pine silhouettes along sunrise meadow
      ctx.fillStyle = "#355d34";
      for (let x = 0; x < 256; x += 26) {
        const h = 58 + ((x * 19) % 34);
        ctx.beginPath();
        ctx.moveTo(x, 224);
        ctx.lineTo(x + 14, 224 - h);
        ctx.lineTo(x + 28, 224);
        ctx.closePath();
        ctx.fill();
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }


  private createFlamePlumeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
      grad.addColorStop(0, "rgba(255, 250, 210, 1)");
      grad.addColorStop(0.28, "rgba(255, 198, 64, 0.95)");
      grad.addColorStop(0.58, "rgba(235, 92, 22, 0.72)");
      grad.addColorStop(0.84, "rgba(155, 28, 12, 0.25)");
      grad.addColorStop(1, "rgba(120, 16, 8, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      // Soft swirling flame licks inside puff
      ctx.fillStyle = "rgba(255, 232, 120, 0.48)";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(64 + Math.cos(i * 1.6) * 14, 58 + Math.sin(i * 1.6) * 10, 18, 8, i * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }


  private createHayStrawTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#c98b2c";
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 220; i++) {
        const x = (i * 37) % 128;
        const y = (i * 53) % 128;
        const len = 12 + (i % 14);
        const ang = ((i * 29) % 100) / 100 * 1.6 - 0.8;
        ctx.strokeStyle = i % 3 === 0 ? "#f2c65e" : i % 2 === 0 ? "#e0a238" : "#8c5718";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        ctx.stroke();
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }


  private createSkyBackdropTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      // Deep royal-indigo twilight gradient (ref-1, ref-2, ref-4)
      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, "#0b1830");
      grad.addColorStop(0.45, "#183660");
      grad.addColorStop(0.78, "#29527e");
      grad.addColorStop(1, "#1a304d");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1280, 512);

      // Subtle twinkling stars
      for (let i = 0; i < 95; i++) {
        const sx = (i * 173 + 29) % 1280;
        const sy = (i * 97 + 19) % 300;
        const sr = i % 5 === 0 ? 2.1 : 1.1;
        ctx.fillStyle = `rgba(244, 240, 220, ${(0.3 + (i % 6) * 0.1).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Large crisp glowing full moon positioned cleanly INSIDE upper viewport above castle spires!
      const mx = 525;
      const my = 258;
      const halo = ctx.createRadialGradient(mx, my, 24, mx, my, 175);
      halo.addColorStop(0, "rgba(255, 248, 220, 0.78)");
      halo.addColorStop(0.32, "rgba(182, 214, 255, 0.3)");
      halo.addColorStop(1, "rgba(24, 54, 96, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, 175, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fcf4de";
      ctx.beginPath();
      ctx.arc(mx, my, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(180, 190, 210, 0.3)";
      ctx.beginPath();
      ctx.arc(mx - 12, my - 9, 10, 0, Math.PI * 2);
      ctx.arc(mx + 15, my + 10, 13, 0, Math.PI * 2);
      ctx.arc(mx - 5, my + 17, 6, 0, Math.PI * 2);
      ctx.fill();

      // Distant misty ridge + arched stone viaduct
      ctx.fillStyle = "#162d4c";
      ctx.beginPath();
      ctx.moveTo(0, 512);
      ctx.lineTo(0, 392);
      ctx.quadraticCurveTo(320, 326, 640, 368);
      ctx.quadraticCurveTo(960, 304, 1280, 384);
      ctx.lineTo(1280, 512);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#102139";
      ctx.fillRect(190, 386, 900, 126);
      ctx.fillStyle = "#224670";
      for (let ax = 240; ax <= 1000; ax += 110) {
        ctx.beginPath();
        ctx.arc(ax, 444, 32, Math.PI, 0);
        ctx.lineTo(ax + 32, 512);
        ctx.lineTo(ax - 32, 512);
        ctx.closePath();
        ctx.fill();
      }

      // Dramatic medieval hilltop castle spires (ref-1, ref-2, ref-4)
      ctx.fillStyle = "#0e1a2e";
      const drawTower = (tx: number, ty: number, tw: number, th: number, spireH: number) => {
        ctx.fillRect(tx, ty - th, tw, th + 140);
        ctx.beginPath();
        ctx.moveTo(tx - 6, ty - th);
        ctx.lineTo(tx + tw / 2, ty - th - spireH);
        ctx.lineTo(tx + tw + 6, ty - th);
        ctx.closePath();
        ctx.fill();
      };
      drawTower(580, 386, 38, 60, 48);
      drawTower(634, 376, 52, 92, 72); // central keep
      drawTower(696, 388, 36, 56, 44);
      drawTower(744, 394, 30, 46, 34);
      drawTower(540, 396, 28, 42, 30);
      drawTower(882, 386, 34, 62, 42);
      drawTower(355, 396, 30, 46, 30);
      ctx.fillRect(520, 348, 285, 58);

      // Warm twinkling amber castle windows
      ctx.fillStyle = "#ffcb66";
      const windows = [
        [656, 308], [666, 330], [646, 330], [594, 346], [710, 348],
        [564, 364], [682, 360], [620, 360], [754, 362], [895, 344],
        [550, 364], [656, 352], [366, 366],
      ];
      for (const [wx, wy] of windows) {
        ctx.fillRect(wx, wy, 6, 10);
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }


  private createCloudTexture(): THREE.CanvasTexture {
    // Soft feathered twilight cloud wisp (zero hard soap-bubble circle rims!)
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 256, 96);
      const puffs = [[76, 52, 62], [128, 44, 72], [182, 54, 58]];
      for (const [bx, by, br] of puffs) {
        const g = ctx.createRadialGradient(bx, by, 4, bx, by, br);
        g.addColorStop(0, "rgba(156, 188, 228, 0.22)");
        g.addColorStop(0.55, "rgba(128, 162, 208, 0.09)");
        g.addColorStop(1, "rgba(96, 130, 178, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(bx, by, br, br * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }


  private buildHorizonBackdrop(): void {
    const skyTex = this.createSkyBackdropTexture();
    const skyGeo = this.trackGeo(new THREE.PlaneGeometry(2400, 960));
    const skyMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: skyTex,
        fog: false,
        depthWrite: false,
      }),
    );
    this.skyMat = skyMat;
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.position.set(0, 250, 0);
    skyMesh.renderOrder = -10;
    this.horizonGroup.add(skyMesh);

    // Gently drifting painted cloud ribbons
    const cloudTex = this.createCloudTexture();
    const cGeo = this.trackGeo(new THREE.PlaneGeometry(340, 120));
    const cMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: cloudTex,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    this.cloudSprites = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(cGeo, cMat);
      const bx = -580 + i * 390;
      m.position.set(bx, 310 + (i % 2) * 58, 18);
      m.renderOrder = -9;
      this.horizonGroup.add(m);
      this.cloudSprites.push({ mesh: m, baseOffsetX: bx, speed: 12 + i * 4, phase: i * 1.9 });
    }
  }

  private buildCornerForegroundEaves(): void {
    // Low framing terracotta eaves tucked at far bottom screen corners (never blocking gameplay or HUD)
    const roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.roofTileTex,
        color: 0xb85c44,
        roughness: 0.8,
      }),
    );
    const timberMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x2c1b12, roughness: 0.9 }));
    const eaveGeo = this.trackGeo(new THREE.BoxGeometry(118, 14, 72));
    const capGeo = this.trackGeo(new THREE.BoxGeometry(124, 8, 12));

    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      const slab = new THREE.Mesh(eaveGeo, roofMat);
      slab.rotation.z = side * -0.22;
      slab.rotation.x = 0.24;
      g.add(slab);
      const beam = new THREE.Mesh(capGeo, timberMat);
      beam.position.set(0, -8, 28);
      beam.rotation.z = side * -0.22;
      g.add(beam);
      g.position.set(side * 158, -104, -280);
      this.cornerEaveGroup.add(g);
    }
    this.camera.add(this.cornerEaveGroup);
    this.scene.add(this.camera);
  }

  private buildCineVortex(): void {
    // Delicate translucent flame vortex arcs + orbiting spark wisps around levitating hero (ref-1!)
    // Kept thin & airy so protagonist and nearby Baker shine clearly right through the swirl.
    const ringGeo = this.trackGeo(new THREE.TorusGeometry(60, 1.85, 8, 36));
    for (let i = 0; i < 3; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0xffcb4d : i === 1 ? 0xff8524 : 0xfff0b2,
          transparent: true,
          opacity: 0.34 - i * 0.06,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const arc = new THREE.Mesh(ringGeo, mat);
      arc.rotation.x = Math.PI * 0.44 + i * 0.36;
      arc.rotation.y = i * 0.95;
      arc.scale.setScalar(0.84 + i * 0.19);
      this.cineVortexGroup.add(arc);
      this.cineVortexArcs.push(arc);
    }

    this.cineVortexWisps = [];
    for (let i = 0; i < 6; i++) {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.flamePlumeTex,
          color: i % 2 === 0 ? 0xffd268 : 0xff8c28,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const sp = new THREE.Sprite(mat);
      const sz = 24 + (i % 3) * 5;
      sp.scale.set(sz, sz, 1);
      sp.renderOrder = 45;
      this.cineVortexGroup.add(sp);
      this.cineVortexWisps.push({
        sprite: sp,
        mat,
        angle: (i / 6) * Math.PI * 2,
        radius: 52 + (i % 2) * 14,
        yOff: (i % 3 - 1) * 18,
      });
    }

    const lineGeo = this.trackGeo(new THREE.BufferGeometry());
    this.cineLinkPosAttr = new THREE.BufferAttribute(this.cineLinkPositions, 3);
    lineGeo.setAttribute("position", this.cineLinkPosAttr);
    const linkMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0xffc642,
        transparent: true,
        opacity: 0.82,
      }),
    );
    this.cineLinkLine = new THREE.Line(lineGeo, linkMat);
    this.cineLinkLine.frustumCulled = false;
    this.cineLinkLine.renderOrder = 44;
    this.cineVortexGroup.visible = false;
    this.cineLinkLine.visible = false;
    this.scene.add(this.cineLinkLine);
  }

  private buildHunterCounterSlots(): void {
    this.hunterCounterSlots = [];
    const arcGeo = this.trackGeo(new THREE.CylinderGeometry(3.5, 13, 118, 10, 1, true));
    arcGeo.rotateZ(-Math.PI / 2);
    const pudGeo = this.trackGeo(new THREE.CircleGeometry(38, 20));
    const dropGeo = this.trackGeo(new THREE.SphereGeometry(5, 6, 6));
    const netGeo = this.trackGeo(new THREE.PlaneGeometry(88, 52, 6, 4));
    const trapGeo = this.trackGeo(new THREE.CircleGeometry(38, 16));
    const flourGeo = this.trackGeo(new THREE.SphereGeometry(34, 12, 10));

    for (let s = 0; s < 3; s++) {
      const group = new THREE.Group();
      const waterLine = new THREE.Mesh(
        arcGeo,
        this.trackMat(
          new THREE.MeshBasicMaterial({
            color: 0x5ed0ff,
            transparent: true,
            opacity: 0.82,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        ),
      );
      group.add(waterLine);

      const waterPuddle = new THREE.Mesh(
        pudGeo,
        this.trackMat(
          new THREE.MeshBasicMaterial({
            color: 0x72dbff,
            transparent: true,
            opacity: 0.48,
            depthWrite: false,
          }),
        ),
      );
      waterPuddle.rotation.x = -Math.PI / 2;
      waterPuddle.position.set(82, -35.6, 0);
      group.add(waterPuddle);

      const dropMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0xbff0ff, transparent: true, opacity: 0.88 }),
      );
      const waterDroplets: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const d = new THREE.Mesh(dropGeo, dropMat);
        group.add(d);
        waterDroplets.push(d);
      }

      const netArcMesh = new THREE.Mesh(
        netGeo,
        this.trackMat(
          new THREE.MeshBasicMaterial({
            color: 0xd4b47c,
            wireframe: true,
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
          }),
        ),
      );
      netArcMesh.position.set(66, -4, 0);
      netArcMesh.rotation.x = -0.7;
      netArcMesh.visible = false;
      group.add(netArcMesh);

      const trapPoolMesh = new THREE.Mesh(
        trapGeo,
        this.trackMat(new THREE.MeshBasicMaterial({ color: 0x2a1f1c, transparent: true, opacity: 0.78 })),
      );
      trapPoolMesh.rotation.x = -Math.PI / 2;
      trapPoolMesh.position.set(70, -35.5, 0);
      trapPoolMesh.visible = false;
      group.add(trapPoolMesh);

      const flourCloudMesh = new THREE.Mesh(
        flourGeo,
        this.trackMat(
          new THREE.MeshBasicMaterial({ color: 0xf4eee0, transparent: true, opacity: 0.56, depthWrite: false }),
        ),
      );
      flourCloudMesh.scale.set(1.4, 0.7, 1.2);
      flourCloudMesh.position.set(76, -12, 0);
      flourCloudMesh.visible = false;
      group.add(flourCloudMesh);

      group.visible = false;
      this.counterVfxGroup.add(group);
      this.hunterCounterSlots.push({
        group,
        waterLine,
        waterPuddle,
        waterDroplets,
        netArcMesh,
        trapPoolMesh,
        flourCloudMesh,
      });
    }
  }

  private buildWatchtowerBeam(): void {
    const root = new THREE.Group();
    const origin = new THREE.Group();
    origin.position.set(WATCHTOWER_SOURCE.x, WATCHTOWER_SOURCE.y, WATCHTOWER_SOURCE.z);

    // Searchlight glowing lantern orb at tower apex
    const orbMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffc668,
        transparent: true,
        opacity: 0.92,
      }),
    );
    const orb = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(14, 12, 10)), orbMat);
    origin.add(orb);

    // Cone oriented from tip (0,0,0) along +Z to (0,0,1) with unit base radius
    const coneGeo = this.trackGeo(new THREE.CylinderGeometry(0.14, 1, 1, 24, 1, true));
    coneGeo.translate(0, -0.5, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff9a38,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.renderOrder = 32;
    origin.add(coneMesh);
    root.add(origin);

    const discMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffa438,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const disc = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(1, 32)), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.renderOrder = 4;
    root.add(disc);

    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffcc6e,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const ring = new THREE.Mesh(this.trackGeo(new THREE.RingGeometry(0.88, 1, 36)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 5;
    root.add(ring);

    root.visible = false;
    this.featureGroup.add(root);

    this.watchtowerBeamGroup = root;
    this.watchtowerOriginGroup = origin;
    this.watchtowerConeMesh = coneMesh;
    this.watchtowerConeMat = coneMat;
    this.watchtowerGroundDisc = disc;
    this.watchtowerDiscMat = discMat;
    this.watchtowerGroundRing = ring;
    this.watchtowerRingMat = ringMat;
    this.watchtowerOrbMat = orbMat;
  }

  private buildBrassKeyVisual(): void {
    const group = new THREE.Group();
    const spinner = new THREE.Group();
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4c64a,
        emissive: 0xd99220,
        emissiveIntensity: 0.55,
        metalness: 0.84,
        roughness: 0.24,
      }),
    );

    // Ornate bow (ring), shaft, and twin key bits
    const bow = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(9, 2.6, 8, 16)), goldMat);
    bow.position.set(0, 12, 0);
    const collar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(3.2, 3.2, 4, 8)), goldMat);
    collar.position.set(0, 1, 0);
    const shaft = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(2.1, 2.1, 24, 8)), goldMat);
    shaft.position.set(0, -11, 0);
    const bitA = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9, 4.2, 2.6)), goldMat);
    bitA.position.set(5, -16, 0);
    const bitB = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(11, 4.2, 2.6)), goldMat);
    bitB.position.set(6, -21, 0);
    spinner.add(bow, collar, shaft, bitA, bitB);
    spinner.position.y = 34;
    group.add(spinner);

    // Tall soft vertical glint pillar so key stands out near Guardhouse / Forge
    const pillarMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe484,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const pillar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(3, 18, 175, 12, 1, true)),
      pillarMat,
    );
    pillar.position.y = 87.5;
    pillar.renderOrder = 26;
    group.add(pillar);

    const halo = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(28, 24)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.warmPoolTex,
          color: 0xffd25a,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 2.0;
    group.add(halo);

    group.visible = false;
    this.featureGroup.add(group);
    this.brassKeyGroup = group;
    this.brassKeySpinner = spinner;
    this.brassKeyPillarMat = pillarMat;
  }

  private createBurstSlot(): FlameVfxSlot {
    const group = new THREE.Group();
    const plumes: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; offset: number; wobble: number }> = [];
    // 14 layered soft painted fireball/elemental sprites streaming outward (+Z) — zero hard cone triangles!
    for (let i = 0; i < 14; i++) {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.flamePlumeTex,
          color: 0xffb84a,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const sp = new THREE.Sprite(mat);
      const s = 34 + i * 7.5;
      sp.scale.set(s, s * 0.92, 1);
      sp.position.set(0, 0, 12 + i * 11.5);
      sp.renderOrder = 48 + i;
      group.add(sp);
      plumes.push({ sprite: sp, mat, offset: i / 13, wobble: i * 1.15 });
    }

    const ringGeo = this.trackGeo(new THREE.TorusGeometry(48, 6.5, 8, 28));
    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffad2e,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    group.visible = false;
    this.burstGroup.add(group);
    return { group, plumes, ring, ringMat };
  }

  private loadManifestTextures(): void {
    const loader = new THREE.TextureLoader();
    for (const file of SPRITE_MANIFEST_FILES as readonly SpriteManifestFile[]) {
      const url = resolveThemeAssetUrl(this.theme.id, file);
      if (!url) continue;
      loader.load(
        url,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 4;
          if (file === "tile_ground.png" || file === "tile_wall.png") {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
          }
          this.textures.set(file, tex);
          this.trackTex(tex);

          if (file === "tile_ground.png") {
            this.applyGroundTileTexture(tex);
          } else if (file === "tile_wall.png") {
            this.applyWallTileTexture(tex);
          }
        },
        undefined,
        () => {
          // Graceful fallback texture remains active if asset load fails
        },
      );
    }
  }

  private applyGroundTileTexture(tex: THREE.Texture): void {
    if (!this.groundMeshMat) return;
    const rep = this.trackTex(tex.clone());
    rep.wrapS = THREE.RepeatWrapping;
    rep.wrapT = THREE.RepeatWrapping;
    rep.repeat.set(11, 7);
    rep.colorSpace = THREE.SRGBColorSpace;
    rep.needsUpdate = true;
    this.groundMeshMat.map = rep;
    this.groundMeshMat.color.setHex(this.currentGroundTint);
    this.groundMeshMat.needsUpdate = true;
  }

  private applyWallTileTexture(tex: THREE.Texture): void {
    for (const mat of this.wallTileMats) {
      const rep = this.trackTex(tex.clone());
      rep.wrapS = THREE.RepeatWrapping;
      rep.wrapT = THREE.RepeatWrapping;
      rep.repeat.set(2, 1);
      rep.colorSpace = THREE.SRGBColorSpace;
      rep.needsUpdate = true;
      mat.map = rep;
      mat.color.set("#d8c8b0");
      mat.needsUpdate = true;
    }
  }

  private createFallbackGroundTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#2b3b56";
      ctx.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 512; y += 44) {
        for (let x = 0; x < 512; x += 56) {
          const shift = ((x * 11 + y * 19) % 16) - 8;
          ctx.fillStyle = (x + y) % 88 === 0 ? "#4a5d7c" : "#3a4c6a";
          ctx.beginPath();
          ctx.roundRect(x + 3 + shift * 0.2, y + 3, 49, 37, 8);
          ctx.fill();
          ctx.strokeStyle = "#192336";
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(11, 7);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createFallbackStandInTexture(key: string): THREE.CanvasTexture {
    const existing = this.fallbackTextures.get(key);
    if (existing) return existing;

    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 160, 180);
      if (key.startsWith("protagonist_")) {
        ctx.fillStyle = "#b8362a";
        ctx.beginPath();
        ctx.moveTo(64, 108);
        ctx.lineTo(22, 128);
        ctx.lineTo(36, 146);
        ctx.lineTo(78, 122);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#191513";
        ctx.beginPath();
        ctx.ellipse(84, 102, 32, 40, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffb83c";
        ctx.beginPath();
        ctx.arc(72, 92, 7, 0, Math.PI * 2);
        ctx.arc(94, 92, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (key.startsWith("npc_")) {
        ctx.fillStyle = key === "npc_baker.png" ? "#e5d5b4" : key === "npc_hunter.png" ? "#26324d" : "#5e4635";
        ctx.beginPath();
        ctx.roundRect(50, 72, 60, 82, 12);
        ctx.fill();
        ctx.fillStyle = "#eccca8";
        ctx.beginPath();
        ctx.arc(80, 52, 21, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = key.includes("lantern") ? "#e89b3c" : key.includes("flour") ? "#eee2c8" : "#6b5542";
        ctx.beginPath();
        ctx.roundRect(48, 72, 64, 72, 14);
        ctx.fill();
      }
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    this.fallbackTextures.set(key, tex);
    return tex;
  }

  private createFallbackPosterTexture(power: PowerType | null): THREE.CanvasTexture {
    const key = power ?? "BASE";
    const cacheKey = `poster_fb_${key}`;
    const existing = this.fallbackTextures.get(cacheKey);
    if (existing) return existing;
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 220;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#ebd8b0";
      ctx.fillRect(0, 0, 160, 220);
      ctx.strokeStyle = "#3a2515";
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, 144, 204);
      ctx.fillStyle = "#261810";
      ctx.font = "900 26px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("WANTED", 80, 44);
      ctx.fillStyle = power ? getHypothesisHex(this.theme, power) : "#c23b26";
      ctx.beginPath();
      ctx.arc(80, 118, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#9b2622";
      ctx.beginPath();
      ctx.arc(116, 174, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    this.fallbackTextures.set(cacheKey, tex);
    return tex;
  }

  private clearStaticMap(): void {
    // Dispose scene-scoped GPU resources created inside buildStaticMap()
    for (const g of this.sceneGeometries) {
      g.dispose();
      this.ownedGeometries.delete(g);
    }
    this.sceneGeometries.clear();

    for (const m of this.sceneMaterials) {
      m.dispose();
      this.ownedMaterials.delete(m);
    }
    this.sceneMaterials.clear();

    for (const t of this.sceneTextures) {
      t.dispose();
      this.ownedTextures.delete(t);
    }
    this.sceneTextures.clear();

    this.staticGroup.clear();
    this.groundMeshMat = null;
    this.wallTileMats = [];
    this.kioskVisuals = [];
    this.exitVisuals.clear();
    this.rackVisuals.clear();
    this.occludables = [];
    this.lanternSways = [];
    this.chimneyPositions = [];
    this.brazierFlames = [];
    this.canalRipples = [];
    this.bellGroup = null;
    this.hearthLight = null;

    // Clear opening hint sprite from hintGroup
    for (const h of this.openingHints) {
      this.hintGroup.remove(h.entry.sprite);
    }
    this.openingHints = [];
    this.labelEntries.delete("hint_opening");

    // Hide pooled/dynamic scene actors so no stale rigs linger across ward transitions
    for (const [id, rig] of this.entityRigs.entries()) {
      if (id !== "player") rig.root.visible = false;
    }
    for (const cone of this.coneMeshes.values()) {
      cone.mesh.visible = false;
    }
    for (const id of this.trackedHornLabelIds) {
      const entry = this.labelEntries.get(id);
      if (entry) entry.sprite.visible = false;
    }
    for (const [id, entry] of this.labelEntries.entries()) {
      if (id.startsWith("bark_") || id.startsWith("rune_")) {
        entry.sprite.visible = false;
      }
    }
    for (const slot of this.hunterCounterSlots) {
      slot.group.visible = false;
    }
    for (const sv of this.sealVisuals.values()) {
      sv.group.visible = false;
      sv.tetherLine.visible = false;
    }
    for (const hv of this.hideoutVisuals.values()) {
      hv.group.visible = false;
    }
    for (const hz of this.hazardVisuals.values()) {
      hz.group.visible = false;
    }
    if (this.watchtowerBeamGroup) this.watchtowerBeamGroup.visible = false;
    if (this.brassKeyGroup) this.brassKeyGroup.visible = false;
  }

  private applySceneAtmosphere(sceneId: number): void {
    const fog = this.scene.fog as THREE.FogExp2 | null;
    const bg = this.scene.background instanceof THREE.Color ? this.scene.background : null;

    if (sceneId === 2) {
      // Scene 2: Market Cross & Soot-Forge Canal — violet-amber forge-smoke twilight
      this.currentGroundTint = 0x8d7ca6;
      this.skyMat?.color.setHex(0xc996d8);
      if (this.dirLight) {
        this.dirLight.color.setHex(0xd8a8ff);
        this.dirLight.intensity = 1.4;
      }
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xa88bc8);
        this.hemiLight.groundColor.setHex(0x5a3624);
        this.hemiLight.intensity = 1.14;
      }
      if (this.warmRimLight) {
        this.warmRimLight.color.setHex(0xff9448);
        this.warmRimLight.intensity = 0.64;
      }
      bg?.setHex(0x1c152b);
      if (fog) {
        fog.color.setHex(0x2f2036);
        fog.density = 0.00046;
      }
    } else if (sceneId === 3) {
      // Scene 3: Citadel Outer Bailey — urgent pre-dawn blood-amber & crimson-gold horizon
      this.currentGroundTint = 0xa87c76;
      this.skyMat?.color.setHex(0xeda08a);
      if (this.dirLight) {
        this.dirLight.color.setHex(0xff9278);
        this.dirLight.intensity = 1.56;
      }
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xd48e76);
        this.hemiLight.groundColor.setHex(0x46201a);
        this.hemiLight.intensity = 1.08;
      }
      if (this.warmRimLight) {
        this.warmRimLight.color.setHex(0xffaa55);
        this.warmRimLight.intensity = 0.68;
      }
      bg?.setHex(0x2a1216);
      if (fog) {
        fog.color.setHex(0x421d1a);
        fog.density = 0.00042;
      }
    } else {
      // Scene 1: Bakery Courtyard — royal twilight indigo & warm hearth gold
      this.currentGroundTint = 0x94a9cc;
      this.skyMat?.color.setHex(0xffffff);
      if (this.dirLight) {
        this.dirLight.color.setHex(0x8fb8ff);
        this.dirLight.intensity = 1.48;
      }
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x8bb6f2);
        this.hemiLight.groundColor.setHex(0x4b3526);
        this.hemiLight.intensity = 1.15;
      }
      if (this.warmRimLight) {
        this.warmRimLight.color.setHex(0xffbe6a);
        this.warmRimLight.intensity = 0.48;
      }
      bg?.setHex(0x102442);
      if (fog) {
        fog.color.setHex(0x19345a);
        fog.density = 0.00038;
      }
    }
  }

  private buildStaticMap(map: VillageMapData, sceneId: number): void {
    this.buildingScene = true;
    try {
      this.mapBuilt = true;
      this.builtSceneId = sceneId;
      this.applySceneAtmosphere(sceneId);
      const hasCanal = Boolean(map.hasCanal ?? sceneId === 2);
      const hasWatchtower = Boolean(map.hasWatchtower ?? sceneId === 3);

      this.kioskVisuals = [];
      this.exitVisuals.clear();
      this.rackVisuals.clear();
      this.occludables = [];
      this.lanternSways = [];
      this.chimneyPositions = [];
      this.brazierFlames = [];
      this.openingHints = [];
      this.canalRipples = [];
      this.cachedSightWalls = map.walls.filter((w) => w.blocksSight);

      // 3D Crowd-Blend Gathering Rings (grafted from v5-masquerade social stealth)
      for (const cluster of map.crowdClusters) {
        const cRingGeo = this.trackGeo(new THREE.RingGeometry(cluster.radius - 4, cluster.radius, 36));
        cRingGeo.rotateX(-Math.PI / 2);
        const cRingMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: 0xe8b962,
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        const cRing = new THREE.Mesh(cRingGeo, cRingMat);
        cRing.position.set(cluster.x, 1.35, cluster.y);
        cRing.renderOrder = 2;
        this.staticGroup.add(cRing);

        // Cozy tavern stools around gathering ring perimeter
        const stoolGeo = this.trackGeo(new THREE.CylinderGeometry(5.5, 6.5, 9, 8));
        const stoolMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 }));
        for (let s = 0; s < 3; s++) {
          const ang = s * ((Math.PI * 2) / 3) + 0.4;
          const stool = new THREE.Mesh(stoolGeo, stoolMat);
          stool.position.set(
            cluster.x + Math.cos(ang) * (cluster.radius * 0.72),
            4.5,
            cluster.y + Math.sin(ang) * (cluster.radius * 0.72),
          );
          stool.castShadow = true;
          this.staticGroup.add(stool);
        }
      }

      // 1. Cobblestone Village Ground + Outer Stone Curb Border (strictly below y=0!)
      const plinthGeo = this.trackGeo(new THREE.BoxGeometry(map.width + 180, 48, map.height + 180));
      const plinthMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: sceneId === 2 ? 0x1e1628 : sceneId === 3 ? 0x261414 : 0x162236,
          roughness: 0.92,
        }),
      );
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.set(map.width / 2, -25.2, map.height / 2);
      plinth.receiveShadow = true;
      this.staticGroup.add(plinth);

      const groundGeo = this.trackGeo(new THREE.PlaneGeometry(map.width, map.height));
      const loadedGround = this.textures.get("tile_ground.png");
      const groundTex = loadedGround ? this.trackTex(loadedGround.clone()) : this.createFallbackGroundTexture();
      if (loadedGround) {
        groundTex.wrapS = THREE.RepeatWrapping;
        groundTex.wrapT = THREE.RepeatWrapping;
        groundTex.repeat.set(11, 7);
        groundTex.colorSpace = THREE.SRGBColorSpace;
        groundTex.needsUpdate = true;
      }
      const groundMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: groundTex,
          bumpMap: this.cobbleBumpTex ?? undefined,
          bumpScale: sceneId === 2 ? 2.2 : 2.8,
          color: loadedGround ? this.currentGroundTint : 0xffffff,
          roughness: sceneId === 2 ? 0.62 : 0.78,
          metalness: sceneId === 2 ? 0.16 : 0.08,
        }),
      );
      this.groundMeshMat = groundMat;
      const ground = new THREE.Mesh(groundGeo, groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(map.width / 2, 0, map.height / 2);
      ground.receiveShadow = true;
      this.staticGroup.add(ground);

      // Scattered crimson & amber autumn maple leaves / ember soot ash across cobblestone courtyard
      const leafGeo = this.trackGeo(new THREE.PlaneGeometry(11, 9));
      const leafColors =
        sceneId === 2
          ? [0x9e5ab8, 0xd88438, 0x6c4284, 0xe8a448]
          : sceneId === 3
            ? [0xc83a24, 0xff7838, 0x8f221c, 0xeba43c]
            : [0xc93b24, 0xe07a2c, 0xb82e20, 0xeb9c35];
      for (let i = 0; i < 62; i++) {
        const lx = 95 + ((i * 217) % 1490);
        const lz = 95 + ((i * 347) % 930);
        if (hasCanal && lz > 562 && lz < 630) continue;
        const lMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: leafColors[i % leafColors.length],
            side: THREE.DoubleSide,
          }),
        );
        const leaf = new THREE.Mesh(leafGeo, lMat);
        leaf.rotation.x = -Math.PI / 2;
        leaf.rotation.z = i * 1.1;
        leaf.position.set(lx, 0.85, lz);
        this.staticGroup.add(leaf);
      }

      // 2. Shared architectural materials
      const loadedWall = this.textures.get("tile_wall.png");
      const wallMatFactory = (tintHex: number) => {
        const cloned = loadedWall ? this.trackTex(loadedWall.clone()) : null;
        if (cloned) {
          cloned.wrapS = THREE.RepeatWrapping;
          cloned.wrapT = THREE.RepeatWrapping;
          cloned.repeat.set(2, 1);
          cloned.colorSpace = THREE.SRGBColorSpace;
          cloned.needsUpdate = true;
        }
        const m = this.trackMat(
          new THREE.MeshStandardMaterial({
            map: cloned ?? undefined,
            color: loadedWall ? tintHex : tintHex === 0xd8c8b0 ? 0x6b5c4a : 0x45536e,
            roughness: 0.86,
            metalness: 0.05,
          }),
        );
        this.wallTileMats.push(m);
        return m;
      };

      const timberBeamMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.88 }));
      const windowGlowMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: sceneId === 3 ? 0xff9248 : 0xffc65c }),
      );
      const flowerLeafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x385e2e, roughness: 0.92 }));
      const flowerRedMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xd9382c }));
      const roofSharedMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.roofTileTex,
          color: sceneId === 2 ? 0xb57ca8 : sceneId === 3 ? 0xc86452 : 0xe68d70,
          roughness: 0.78,
          metalness: 0.04,
        }),
      );
      const bannerMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.bannerTex,
          side: THREE.DoubleSide,
          roughness: 0.84,
        }),
      );

      // 3. Build real 3D houses, timber walls, pitched terracotta roofs, chimneys & hay cart!
      for (const wall of map.walls) {
        if (wall.kind === "cart") {
          this.buildHayCart(wall);
          continue;
        }
        this.buildWallStructure(
          wall,
          wallMatFactory,
          timberBeamMat,
          roofSharedMat,
          windowGlowMat,
          flowerLeafMat,
          flowerRedMat,
          bannerMat,
          hasCanal,
        );
      }

      // Scene 2 landmark: Shimmering dark-indigo Soot-Canal & two arched stone/timber footbridges!
      if (hasCanal) {
        this.buildSootCanalAndBridges(timberBeamMat);
      }

      // Scene 3 landmark: Fortified crenellated citadel tower silhouettes & central watchtower bastion!
      if (hasWatchtower) {
        this.buildCitadelFortifications(wallMatFactory, timberBeamMat, roofSharedMat, bannerMat);
      }

      // 4. Signature Bakery Courtyard Details (ref-4): striped awning, roaring hearth oven, bread counter, village well, barrels!
      this.buildBakeryCourtyardDetails(timberBeamMat, windowGlowMat, flowerLeafMat, flowerRedMat);

      // 5. Flanking oak barrels & crate stacks for cozy street silhouette
      this.buildBarrelsAndCrates(timberBeamMat);

      // 6. Hanging Wrought-Iron Street Lantern Posts (4 active PointLights + additive floor pools + soft halos!)
      const poleGeo = this.trackGeo(new THREE.CylinderGeometry(2.6, 3.6, 78, 7));
      const armGeo = this.trackGeo(new THREE.BoxGeometry(20, 4, 4));
      const lampCapGeo = this.trackGeo(new THREE.ConeGeometry(9.5, 6, 4));
      const lampBodyGeo = this.trackGeo(new THREE.CylinderGeometry(5.5, 4.5, 11, 6));
      const lampBaseGeo = this.trackGeo(new THREE.CylinderGeometry(4.5, 3.5, 3, 6));
      const haloMat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.warmPoolTex,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const poolGeo = this.trackGeo(new THREE.PlaneGeometry(165, 165));

      const litPriority = new Set(["l_spawn", "l_bakery", "l_market_c", "l_gate_yard"]);

      for (const lamp of map.lanterns) {
        const post = new THREE.Group();
        post.position.set(lamp.x, 0, lamp.y);

        const pole = new THREE.Mesh(poleGeo, timberBeamMat);
        pole.position.set(0, 39, 0);
        pole.castShadow = true;
        post.add(pole);

        const arm = new THREE.Mesh(armGeo, timberBeamMat);
        arm.position.set(8, 75, 0);
        post.add(arm);

        const sway = new THREE.Group();
        sway.position.set(16, 72, 0);
        const cap = new THREE.Mesh(lampCapGeo, timberBeamMat);
        cap.rotation.y = Math.PI / 4;
        cap.position.set(0, -1, 0);
        const glassMat = this.trackMat(
          new THREE.MeshBasicMaterial({ color: sceneId === 3 ? 0xffa65c : 0xffd272 }),
        );
        const bulb = new THREE.Mesh(lampBodyGeo, glassMat);
        bulb.position.set(0, -8, 0);
        const base = new THREE.Mesh(lampBaseGeo, timberBeamMat);
        base.position.set(0, -14.5, 0);
        const halo = new THREE.Sprite(haloMat);
        halo.scale.set(38, 38, 1);
        halo.position.set(0, -8, 0);
        sway.add(cap, bulb, base, halo);
        post.add(sway);

        // Zero-cost glowing warm cobblestone reflection pool
        const poolMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            map: this.warmPoolTex,
            transparent: true,
            opacity: 0.62,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        const pool = new THREE.Mesh(poolGeo, poolMat);
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(0, 1.48, 0);
        post.add(pool);

        let pt: THREE.PointLight | undefined;
        if (litPriority.has(lamp.id)) {
          pt = new THREE.PointLight(sceneId === 3 ? 0xff8b3a : 0xffa93e, 140, 420, 1.45);
          pt.position.set(16, 66, 0);
          pt.castShadow = false;
          post.add(pt);
        }

        this.lanternSways.push({
          group: sway,
          phase: lamp.phase,
          light: pt,
          baseIntensity: 140,
          poolMat,
        });
        this.staticGroup.add(post);
      }

      // 7. Courtyard Warning Bell
      const bellStand = new THREE.Group();
      bellStand.position.set(map.bell.x, 0, map.bell.y);
      const bPostGeo = this.trackGeo(new THREE.BoxGeometry(5, 58, 5));
      const bCrossGeo = this.trackGeo(new THREE.BoxGeometry(40, 7, 9));
      const bellGeo = this.trackGeo(new THREE.CylinderGeometry(8, 13, 22, 12));
      const bronzeMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xc9a85d, roughness: 0.38, metalness: 0.72 }),
      );
      const bL = new THREE.Mesh(bPostGeo, timberBeamMat);
      bL.position.set(-15, 29, 0);
      const bR = new THREE.Mesh(bPostGeo, timberBeamMat);
      bR.position.set(15, 29, 0);
      const bCross = new THREE.Mesh(bCrossGeo, roofSharedMat);
      bCross.position.set(0, 58, 0);
      const bellBody = new THREE.Mesh(bellGeo, bronzeMat);
      bellBody.position.set(0, 38, 0);
      bellBody.castShadow = true;
      bellStand.add(bL, bR, bCross, bellBody);
      this.bellGroup = bellStand;
      this.staticGroup.add(bellStand);

      // 8. 3D Timber Wanted Noticeboards (ref-1)
      for (const kiosk of map.kiosks) {
        this.buildNoticeboardKiosk(kiosk, timberBeamMat, roofSharedMat);
      }

      // 9. Hunter Counter Racks
      const rackGeo = this.trackGeo(new THREE.BoxGeometry(34, 34, 16));
      const pipGeo = this.trackGeo(new THREE.SphereGeometry(6, 8, 8));
      for (const rack of map.racks) {
        const rGroup = new THREE.Group();
        rGroup.position.set(rack.x, 0, rack.y);
        const body = new THREE.Mesh(rackGeo, timberBeamMat);
        body.position.set(0, 17, 0);
        body.castShadow = true;
        rGroup.add(body);
        const beaconMat = this.trackMat(
          new THREE.MeshBasicMaterial({ color: hexToColor(getHypothesisHex(this.theme, rack.power)) }),
        );
        const beacon = new THREE.Mesh(pipGeo, beaconMat);
        beacon.position.set(0, 40, 0);
        rGroup.add(beacon);
        this.rackVisuals.set(rack.id, { id: rack.id, beaconMat });
        this.staticGroup.add(rGroup);
      }

      // 10. Heroic 3D Stone-Arched Exit Gates with Flaming Braziers & Sunrise Vista (ref-2)
      for (const spec of map.exitSpecs) {
        this.buildExitGate(spec, bannerMat);
      }

      // 11. Single compact side-by-side diegetic hint pill tucked cleanly below the hay cart (zero overlap with imp/horns!)
      const entry = this.makeSpeechBubbleEntry("hint_opening", "[WASD] Scamper  ·  [Space] Squeak", false);
      entry.sprite.position.set(map.spawn.x, 18, map.spawn.y + 112);
      this.hintGroup.add(entry.sprite);
      this.openingHints.push({ entry, baseX: map.spawn.x, baseY: 18, baseZ: map.spawn.y + 112, phase: 0 });
    } finally {
      this.buildingScene = false;
    }
  }

  private buildSootCanalAndBridges(timberMat: THREE.MeshStandardMaterial): void {
    const canalZMin = 572;
    const canalZMax = 620;
    const canalZCenter = (canalZMin + canalZMax) / 2;
    const canalWidthZ = canalZMax - canalZMin;
    const bankMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3b354a, roughness: 0.9, metalness: 0.1 }),
    );
    const bridgeStoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5d566c, roughness: 0.86, metalness: 0.08 }),
    );
    const deckMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x664028, roughness: 0.9 }),
    );
    const brassMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffc862 }),
    );
    const waterOpenMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x162448,
        emissive: 0x2a183c,
        emissiveIntensity: 0.36,
        roughness: 0.16,
        metalness: 0.62,
      }),
    );
    const waterUnderBridgeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0e1834,
        roughness: 0.22,
        metalness: 0.52,
      }),
    );

    // Open water segments vs shadowed under-bridge water
    const segments: Array<{ x0: number; x1: number; underBridge: boolean }> = [
      { x0: 62, x1: 410, underBridge: false },
      { x0: 410, x1: 550, underBridge: true },
      { x0: 550, x1: 1120, underBridge: false },
      { x0: 1120, x1: 1260, underBridge: true },
      { x0: 1260, x1: 1618, underBridge: false },
    ];
    for (const seg of segments) {
      const len = seg.x1 - seg.x0;
      const cx = (seg.x0 + seg.x1) / 2;
      const wPlane = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(len, canalWidthZ)),
        seg.underBridge ? waterUnderBridgeMat : waterOpenMat,
      );
      wPlane.rotation.x = -Math.PI / 2;
      wPlane.position.set(cx, 1.15, canalZCenter);
      this.staticGroup.add(wPlane);

      if (!seg.underBridge) {
        // Low dressed stone canal embankments along north/south rims
        const curbGeo = this.trackGeo(new THREE.BoxGeometry(len, 6, 5));
        const northCurb = new THREE.Mesh(curbGeo, bankMat);
        northCurb.position.set(cx, 3, canalZMin - 2);
        northCurb.castShadow = true;
        northCurb.receiveShadow = true;
        const southCurb = new THREE.Mesh(curbGeo, bankMat);
        southCurb.position.set(cx, 3, canalZMax + 2);
        southCurb.castShadow = true;
        southCurb.receiveShadow = true;
        this.staticGroup.add(northCurb, southCurb);

        // Animated golden molten specular ripple bars shimmering along the water
        const rippleCount = Math.max(4, Math.floor(len / 52));
        const barGeo = this.trackGeo(new THREE.PlaneGeometry(34, 3.6));
        for (let i = 0; i < rippleCount; i++) {
          const rMat = this.trackMat(
            new THREE.MeshBasicMaterial({
              color: i % 3 === 0 ? 0xffd26e : 0xf08c32,
              transparent: true,
              opacity: 0.56,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          const bar = new THREE.Mesh(barGeo, rMat);
          bar.rotation.x = -Math.PI / 2;
          const rx = seg.x0 + 26 + ((i + 0.5) * (len - 52)) / rippleCount;
          const rz = canalZMin + 8 + ((i * 19) % 32);
          bar.position.set(rx, 1.85, rz);
          bar.renderOrder = 2;
          this.staticGroup.add(bar);
          this.canalRipples.push({
            mesh: bar,
            mat: rMat,
            minX: seg.x0 + 18,
            maxX: seg.x1 - 18,
            speed: 14 + (i % 4) * 5,
            phase: i * 1.3 + seg.x0 * 0.01,
            baseScaleX: 0.72 + (i % 3) * 0.34,
          });
        }
      }
    }

    // Two arched stone & timber footbridges with lantern posts & railings
    const lampHaloMat = this.trackMat(
      new THREE.SpriteMaterial({
        map: this.warmPoolTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const postGeo = this.trackGeo(new THREE.BoxGeometry(8, 36, 8));
    const railPostGeo = this.trackGeo(new THREE.BoxGeometry(4.5, 16, 4.5));
    const lampCageGeo = this.trackGeo(new THREE.BoxGeometry(7, 9, 7));

    for (const br of CANAL_BRIDGES) {
      const bg = new THREE.Group();
      const spanW = br.xMax - br.xMin;
      const cx = (br.xMin + br.xMax) / 2;
      const zStart = canalZMin - 10;
      const zEnd = canalZMax + 10;
      const zSpan = zEnd - zStart;
      const steps = 7;

      // Arched timber plank deck curving gracefully north-south across the canal
      for (let i = 0; i < steps; i++) {
        const u = (i + 0.5) / steps;
        const zPos = zStart + u * zSpan;
        const archLift = Math.sin(u * Math.PI) * 7.5;
        const slopeAngle = Math.cos(u * Math.PI) * 0.14;
        const slab = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(spanW - 6, 4.5, zSpan / steps + 1.5)),
          deckMat,
        );
        slab.position.set(cx, 3.2 + archLift, zPos);
        slab.rotation.x = -slopeAngle;
        slab.receiveShadow = true;
        slab.castShadow = true;
        bg.add(slab);
      }

      // Flanking stone side-arch ribs & timber handrail posts + continuous top rail
      for (const sideX of [br.xMin + 3, br.xMax - 3]) {
        const archShape = new THREE.Shape();
        archShape.moveTo(-zSpan / 2, 0);
        archShape.lineTo(zSpan / 2, 0);
        archShape.lineTo(zSpan / 2, 12);
        archShape.quadraticCurveTo(0, 26, -zSpan / 2, 12);
        archShape.closePath();
        const ribGeo = this.trackGeo(new THREE.ExtrudeGeometry(archShape, { depth: 7, bevelEnabled: false }));
        ribGeo.rotateY(Math.PI / 2);
        ribGeo.translate(sideX - 3.5, 0, canalZCenter);
        const rib = new THREE.Mesh(ribGeo, bridgeStoneMat);
        rib.castShadow = true;
        bg.add(rib);

        for (let r = 0; r <= 4; r++) {
          const u = r / 4;
          const rz = zStart + u * zSpan;
          const lift = Math.sin(u * Math.PI) * 7.5;
          const rp = new THREE.Mesh(railPostGeo, timberMat);
          rp.position.set(sideX, 13 + lift, rz);
          bg.add(rp);
        }

        const rail = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4, 3.5, zSpan)), timberMat);
        rail.position.set(sideX, 24, canalZCenter);
        bg.add(rail);
      }

      // Four glowing corner bridge lantern posts
      for (const lx of [br.xMin + 4, br.xMax - 4]) {
        for (const lz of [zStart + 2, zEnd - 2]) {
          const lPost = new THREE.Mesh(postGeo, bridgeStoneMat);
          lPost.position.set(lx, 18, lz);
          lPost.castShadow = true;
          const cage = new THREE.Mesh(lampCageGeo, brassMat);
          cage.position.set(lx, 40, lz);
          const halo = new THREE.Sprite(lampHaloMat);
          halo.scale.set(32, 32, 1);
          halo.position.set(lx, 40, lz);
          bg.add(lPost, cage, halo);
        }
      }

      this.staticGroup.add(bg);
    }
  }

  private buildCitadelFortifications(
    wallMatFactory: (tint: number) => THREE.MeshStandardMaterial,
    timberMat: THREE.MeshStandardMaterial,
    roofMat: THREE.MeshStandardMaterial,
    bannerMat: THREE.MeshStandardMaterial,
  ): void {
    const stoneMat = wallMatFactory(0x7c6e70);
    const darkSlateMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x382a32, roughness: 0.78 }),
    );
    const slitGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xff8838 }),
    );

    // Central Watchtower Bastion overlooking the Outer Bailey (source of searchlight beam!)
    const wt = new THREE.Group();
    wt.position.set(WATCHTOWER_SOURCE.x, 0, WATCHTOWER_SOURCE.z);
    const shaft = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(36, 46, 224, 10)), stoneMat);
    shaft.position.set(0, 112, 0);
    shaft.castShadow = true;
    wt.add(shaft);

    const deck = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(48, 42, 22, 10)), timberMat);
    deck.position.set(0, 232, 0);
    wt.add(deck);

    // Crenellated merlons around the upper gallery
    const merlonGeo = this.trackGeo(new THREE.BoxGeometry(12, 16, 10));
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const m = new THREE.Mesh(merlonGeo, stoneMat);
      m.position.set(Math.cos(ang) * 44, 248, Math.sin(ang) * 44);
      m.rotation.y = -ang + Math.PI / 2;
      wt.add(m);
    }

    // Glowing narrow amber arrow-slits
    const slitGeo = this.trackGeo(new THREE.PlaneGeometry(5, 22));
    for (const sy of [118, 168]) {
      const slit = new THREE.Mesh(slitGeo, slitGlowMat);
      slit.position.set(0, sy, 41);
      wt.add(slit);
    }

    // Twin hanging crimson citadel banners
    const banGeo = this.trackGeo(new THREE.PlaneGeometry(20, 56));
    for (const sx of [-28, 28]) {
      const ban = new THREE.Mesh(banGeo, bannerMat);
      ban.position.set(sx, 178, 42);
      wt.add(ban);
    }
    this.staticGroup.add(wt);

    // Taller flanking fortified corner citadel towers
    const turrets: Array<[number, number, number]> = [
      [150, 42, 168],
      [1480, 42, 174],
      [1626, 145, 162],
      [1626, 945, 160],
      [42, 145, 152],
    ];
    for (const [tx, tz, th] of turrets) {
      const tg = new THREE.Group();
      tg.position.set(tx, 0, tz);
      const body = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(28, 34, th, 8)), stoneMat);
      body.position.set(0, th / 2, 0);
      body.castShadow = true;
      const crown = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(35, 30, 14, 8)), stoneMat);
      crown.position.set(0, th + 6, 0);
      const spire = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(38, 62, 8)), darkSlateMat);
      spire.position.set(0, th + 42, 0);
      const win = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(8, 16)), slitGlowMat);
      win.position.set(0, th * 0.72, 31);
      const roofCap = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(28, 3, 6, 12)), roofMat);
      roofCap.rotation.x = Math.PI / 2;
      roofCap.position.set(0, th + 12, 0);
      tg.add(body, crown, spire, win, roofCap);
      this.staticGroup.add(tg);
    }
  }

  private buildWallStructure(
    wall: WallRect,
    wallMatFactory: (tint: number) => THREE.MeshStandardMaterial,
    timberMat: THREE.MeshStandardMaterial,
    roofMat: THREE.MeshStandardMaterial,
    windowGlowMat: THREE.MeshBasicMaterial,
    leafMat: THREE.MeshStandardMaterial,
    flowerMat: THREE.MeshBasicMaterial,
    bannerMat: THREE.MeshStandardMaterial,
    hasCanal = false,
  ): void {
    const isDivider =
      wall.id.startsWith("market_wall_") || wall.id.startsWith("forge_wall_");
    // In Scene 2 (Soot-Canal), replace central divider blocks with low corner bollard piers
    // so the shimmering canal water & ripple bars stay cleanly visible across the full width!
    if (hasCanal && isDivider) {
      const pierMat = wallMatFactory(0x6e6880);
      const pierGeo = this.trackGeo(new THREE.BoxGeometry(16, 20, 12));
      for (const px of [wall.x + 8, wall.x + wall.w - 8]) {
        const northPier = new THREE.Mesh(pierGeo, pierMat);
        northPier.position.set(px, 10, 567);
        northPier.castShadow = true;
        const southPier = new THREE.Mesh(pierGeo, pierMat);
        southPier.position.set(px, 10, 625);
        southPier.castShadow = true;
        this.staticGroup.add(northPier, southPier);
      }
      return;
    }

    const isHouse =
      !isDivider && (wall.kind === "timber" || wall.kind === "roof") && wall.w >= 110;
    const isPerim = wall.id.startsWith("perim_");
    const isLow = wall.kind === "low_hedge" || isDivider;
    const h = isDivider ? 34 : isLow ? 28 : isPerim ? 58 : isHouse ? 84 : wall.kind === "stone" ? 66 : 62;

    const group = new THREE.Group();
    const cx = wall.x + wall.w / 2;
    const cz = wall.y + wall.h / 2;

    const baseMat = wallMatFactory(
      wall.kind === "stone" || isPerim || isDivider ? 0x8ea0c0 : 0xd8c8b0,
    );
    const bodyGeo = this.trackGeo(new THREE.BoxGeometry(wall.w, h, wall.h));
    const body = new THREE.Mesh(bodyGeo, baseMat);
    body.position.set(cx, h / 2, cz);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Every child material gets its own per-structure fadeable instance so NOTHING ever floats!
    const fadeMats: Array<THREE.MeshStandardMaterial | THREE.MeshBasicMaterial> = [baseMat];

    // Crenelated stone coping on low courtyard divider walls so street sightlines stay wide open!
    if (isDivider) {
      const capMat = wallMatFactory(0x9fb0cc);
      const cap = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(wall.w + 4, 7, wall.h + 6)), capMat);
      cap.position.set(cx, h + 3.5, cz);
      cap.castShadow = true;
      group.add(cap);
    }

    // Crenelations on perimeter stone ramparts
    if (isPerim && !isLow && wall.w > 120) {
      const merlonGeo = this.trackGeo(new THREE.BoxGeometry(24, 16, Math.min(26, wall.h)));
      const merlonMat = wallMatFactory(0x7c8eae);
      fadeMats.push(merlonMat);
      for (let mx = wall.x + 24; mx < wall.x + wall.w - 24; mx += 52) {
        const merlon = new THREE.Mesh(merlonGeo, merlonMat);
        merlon.position.set(mx, h + 8, cz);
        group.add(merlon);
      }
    }

    // Timber-framed houses: pitched terracotta tile roofs, ridge beams, chimneys, glowing mullion windows & flower boxes!
    if (isHouse && !isPerim) {
      const roofLocalMat = this.trackMat(roofMat.clone());
      const timberLocalMat = this.trackMat(timberMat.clone());
      const winLocalMat = this.trackMat(windowGlowMat.clone());
      const leafLocalMat = this.trackMat(leafMat.clone());
      const flowerLocalMat = this.trackMat(flowerMat.clone());
      const bannerLocalMat = this.trackMat(bannerMat.clone());
      fadeMats.push(roofLocalMat, timberLocalMat, winLocalMat, leafLocalMat, flowerLocalMat, bannerLocalMat);

      const roofH = Math.min(54, Math.max(32, wall.h * 0.62));
      const shape = new THREE.Shape();
      shape.moveTo(-wall.h * 0.58, 0);
      shape.lineTo(wall.h * 0.58, 0);
      shape.lineTo(0, roofH);
      shape.closePath();

      const extrudeGeo = this.trackGeo(
        new THREE.ExtrudeGeometry(shape, { depth: wall.w + 18, bevelEnabled: false }),
      );
      extrudeGeo.rotateY(Math.PI / 2);
      extrudeGeo.translate(wall.x - 9, h - 2, cz);
      const roofMesh = new THREE.Mesh(extrudeGeo, roofLocalMat);
      roofMesh.castShadow = true;
      roofMesh.receiveShadow = true;
      group.add(roofMesh);

      const ridgeGeo = this.trackGeo(new THREE.BoxGeometry(wall.w + 22, 8, 9));
      const ridge = new THREE.Mesh(ridgeGeo, timberLocalMat);
      ridge.position.set(cx, h + roofH - 2, cz);
      group.add(ridge);

      const chimGeo = this.trackGeo(new THREE.BoxGeometry(18, 36, 18));
      const chim = new THREE.Mesh(chimGeo, baseMat);
      chim.position.set(wall.x + wall.w * 0.72, h + roofH * 0.62, cz - 8);
      chim.castShadow = true;
      group.add(chim);
      this.chimneyPositions.push({
        x: wall.x + wall.w * 0.72,
        y: h + roofH * 0.62 + 22,
        z: cz - 8,
      });

      const winCount = Math.max(1, Math.floor((wall.w - 30) / 68));
      const winGeo = this.trackGeo(new THREE.PlaneGeometry(24, 28));
      const barVGeo = this.trackGeo(new THREE.BoxGeometry(2.5, 28, 2));
      const barHGeo = this.trackGeo(new THREE.BoxGeometry(24, 2.5, 2));
      const boxGeo = this.trackGeo(new THREE.BoxGeometry(28, 8, 9));
      const blossomGeo = this.trackGeo(new THREE.SphereGeometry(4.2, 6, 6));

      for (let i = 0; i < winCount; i++) {
        const wx = wall.x + 28 + (i + 0.5) * ((wall.w - 56) / winCount);
        const wz = wall.y + wall.h + 0.9;
        const win = new THREE.Mesh(winGeo, winLocalMat);
        win.position.set(wx, h * 0.58, wz);
        group.add(win);

        const barV = new THREE.Mesh(barVGeo, timberLocalMat);
        barV.position.set(wx, h * 0.58, wz + 0.6);
        const barH = new THREE.Mesh(barHGeo, timberLocalMat);
        barH.position.set(wx, h * 0.58, wz + 0.6);
        group.add(barV, barH);

        const fbox = new THREE.Mesh(boxGeo, timberLocalMat);
        fbox.position.set(wx, h * 0.58 - 17, wz + 3);
        group.add(fbox);
        for (let b = -1; b <= 1; b++) {
          const bl = new THREE.Mesh(blossomGeo, b === 0 ? leafLocalMat : flowerLocalMat);
          bl.position.set(wx + b * 7, h * 0.58 - 12, wz + 5);
          group.add(bl);
        }
      }

      const bGeo = this.trackGeo(new THREE.PlaneGeometry(20, 42));
      const banner = new THREE.Mesh(bGeo, bannerLocalMat);
      banner.position.set(wall.x + 22, h - 28, wall.y + wall.h + 3);
      group.add(banner);
    }

    // Climbing ivy tufts on stone pillars & house corners
    if (!isLow && !isPerim) {
      const ivyLocalMat = this.trackMat(leafMat.clone());
      fadeMats.push(ivyLocalMat);
      const ivyGeo = this.trackGeo(new THREE.IcosahedronGeometry(11, 0));
      for (const sx of [wall.x + 8, wall.x + wall.w - 8]) {
        const ivy = new THREE.Mesh(ivyGeo, ivyLocalMat);
        ivy.scale.set(1.0, 1.4, 0.55);
        ivy.position.set(sx, h * 0.35, wall.y + wall.h + 3);
        group.add(ivy);
      }
    }

    this.staticGroup.add(group);

    if (!isPerim && !isLow) {
      this.occludables.push({
        group,
        xMin: wall.x - 16,
        xMax: wall.x + wall.w + 16,
        zMin: wall.y - 16,
        zMax: wall.y + wall.h + 24,
        materials: fadeMats,
        currentOpacity: 1.0,
      });
    }
  }

  private buildHayCart(wall: WallRect): void {
    const g = new THREE.Group();
    const cx = wall.x + wall.w / 2;
    const cz = wall.y + wall.h / 2;
    g.position.set(cx, 0, cz);

    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 }));
    const strawMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.hayStrawTex,
        color: 0xf4cf76,
        roughness: 0.96,
      }),
    );

    const bedGeo = this.trackGeo(new THREE.BoxGeometry(wall.w - 10, 12, wall.h - 4));
    const bed = new THREE.Mesh(bedGeo, woodMat);
    bed.position.set(0, 18, 0);
    bed.castShadow = true;
    g.add(bed);

    const railGeo = this.trackGeo(new THREE.BoxGeometry(wall.w - 8, 12, 4));
    const railF = new THREE.Mesh(railGeo, woodMat);
    railF.position.set(0, 28, wall.h / 2 - 4);
    const railB = new THREE.Mesh(railGeo, woodMat);
    railB.position.set(0, 28, -wall.h / 2 + 4);
    g.add(railF, railB);

    // Overflowing golden straw mound
    const hayGeo = this.trackGeo(new THREE.DodecahedronGeometry(26, 1));
    const hay = new THREE.Mesh(hayGeo, strawMat);
    hay.scale.set(1.65, 0.72, 0.78);
    hay.position.set(0, 32, 0);
    hay.castShadow = true;
    g.add(hay);

    // Spoked wooden carriage wheels
    const wheelGeo = this.trackGeo(new THREE.TorusGeometry(13, 3.2, 6, 14));
    for (const sx of [-wall.w * 0.3, wall.w * 0.3]) {
      const wheel = new THREE.Mesh(wheelGeo, woodMat);
      wheel.position.set(sx, 14, wall.h / 2 + 1);
      wheel.castShadow = true;
      g.add(wheel);
    }

    this.staticGroup.add(g);
  }

  private buildBakeryCourtyardDetails(
    timberMat: THREE.MeshStandardMaterial,
    windowGlowMat: THREE.MeshBasicMaterial,
    leafMat: THREE.MeshStandardMaterial,
    flowerMat: THREE.MeshBasicMaterial,
  ): void {
    // 1. Red-and-white striped fabric awning right across the Bakery storefront (ref-4!)
    const awningGeo = this.trackGeo(new THREE.PlaneGeometry(148, 56));
    const awningMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.awningTex, side: THREE.DoubleSide, roughness: 0.85 }),
    );
    const awning = new THREE.Mesh(awningGeo, awningMat);
    awning.rotation.x = -Math.PI * 0.36;
    awning.position.set(222, 54, 218);
    awning.castShadow = true;
    this.staticGroup.add(awning);

    // 2. Roaring brick hearth oven right beneath the awning (ref-4)
    const ovenGroup = new THREE.Group();
    ovenGroup.position.set(298, 0, 206);
    const brickMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x7c4a38, roughness: 0.9 }));
    const ovenBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(52, 46, 30)), brickMat);
    ovenBody.position.set(0, 23, 0);
    ovenBody.castShadow = true;
    ovenGroup.add(ovenBody);

    // Arched brick fireplace recess + soft glowing painted fire plume (ref-4!)
    const mouthMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x3b1208 }));
    const hearthArch = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(14, 14, 0, Math.PI)), mouthMat);
    hearthArch.position.set(0, 12, 15.6);
    const hearthBase = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(28, 12)), mouthMat);
    hearthBase.position.set(0, 6, 15.6);
    ovenGroup.add(hearthArch, hearthBase);

    const hearthSprite = new THREE.Sprite(
      this.trackMat(
        new THREE.SpriteMaterial({
          map: this.flamePlumeTex,
          color: 0xffa634,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    hearthSprite.scale.set(28, 28, 1);
    hearthSprite.position.set(0, 14, 17);
    ovenGroup.add(hearthSprite);
    this.brazierFlames.push({ mesh: hearthSprite as unknown as THREE.Mesh, phase: 0.4, baseY: 14 });

    // Dedicated flickering hearth light splashing golden fire onto the bakery cobblestones!
    const hLight = new THREE.PointLight(0xff8f24, 175, 360, 1.4);
    hLight.position.set(0, 28, 38);
    hLight.castShadow = false;
    ovenGroup.add(hLight);
    this.hearthLight = hLight;

    const hearthPool = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(175, 175)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.warmPoolTex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    hearthPool.rotation.x = -Math.PI / 2;
    hearthPool.position.set(0, 1.4, 48);
    ovenGroup.add(hearthPool);
    this.staticGroup.add(ovenGroup);

    // 3. Bread-basket wooden counter beside the awning
    const counter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(44, 22, 20)), timberMat);
    counter.position.set(162, 11, 214);
    counter.castShadow = true;
    this.staticGroup.add(counter);
    const loafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd99b44, roughness: 0.88 }));
    for (let i = 0; i < 3; i++) {
      const loaf = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(6.5, 8, 6)), loafMat);
      loaf.scale.set(1.25, 0.75, 0.9);
      loaf.position.set(149 + i * 13, 25, 214);
      this.staticGroup.add(loaf);
    }

    // 4. Roofed stone village wells (one tucked gracefully near courtyard wall, one in market!)
    const wellCoords = [
      { x: 642, z: 146 },
      { x: 455, z: 858 },
    ];
    const stoneWellMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x62738c, roughness: 0.88 }));
    const waterMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x2c6fa8 }));
    const roofTileWellMat = this.trackMat(new THREE.MeshStandardMaterial({ map: this.roofTileTex, color: 0xdc7f62, roughness: 0.82 }));
    for (const wc of wellCoords) {
      const wg = new THREE.Group();
      wg.position.set(wc.x, 0, wc.z);
      const rim = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(24, 26, 22, 14)), stoneWellMat);
      rim.position.set(0, 11, 0);
      rim.castShadow = true;
      wg.add(rim);

      const water = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(19, 14)), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, 22.4, 0);
      wg.add(water);

      const pGeo = this.trackGeo(new THREE.BoxGeometry(4.5, 42, 4.5));
      const pL = new THREE.Mesh(pGeo, timberMat);
      pL.position.set(-19, 36, 0);
      const pR = new THREE.Mesh(pGeo, timberMat);
      pR.position.set(19, 36, 0);
      wg.add(pL, pR);

      // Pitched tiny shingled roof
      const rCone = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(34, 22, 4)), roofTileWellMat);
      rCone.rotation.y = Math.PI / 4;
      rCone.position.set(0, 62, 0);
      rCone.castShadow = true;
      wg.add(rCone);

      // Suspended wooden bucket
      const bucket = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(5, 4, 9, 8)), timberMat);
      bucket.position.set(0, 36, 0);
      wg.add(bucket);

      // Flower patch tucked against well base (ref-4)
      for (let i = 0; i < 4; i++) {
        const bush = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(7, 6, 6)),
          i % 2 === 0 ? leafMat : flowerMat,
        );
        bush.position.set(Math.cos(i * 1.4) * 26, 5, Math.sin(i * 1.4) * 26);
        wg.add(bush);
      }

      this.staticGroup.add(wg);
    }
  }

  private buildBarrelsAndCrates(timberMat: THREE.MeshStandardMaterial): void {
    const barrelGeo = this.trackGeo(new THREE.CylinderGeometry(10, 11, 24, 10));
    const crateGeo = this.trackGeo(new THREE.BoxGeometry(22, 20, 22));
    const spots: Array<[number, number, boolean]> = [
      [118, 222, true],
      [350, 214, false],
      [564, 112, true],
      [786, 128, false],
      [784, 540, true],
      [888, 122, true],
      [1140, 134, false],
      [1440, 148, true],
      [212, 748, true],
      [965, 765, false],
    ];
    for (const [bx, bz, isBarrel] of spots) {
      const m = new THREE.Mesh(isBarrel ? barrelGeo : crateGeo, timberMat);
      m.position.set(bx, isBarrel ? 12 : 10, bz);
      m.castShadow = true;
      m.receiveShadow = true;
      this.staticGroup.add(m);
    }
  }

  private buildNoticeboardKiosk(
    kiosk: { id: string; x: number; y: number },
    timberMat: THREE.MeshStandardMaterial,
    roofMat: THREE.MeshStandardMaterial,
  ): void {
    const kg = new THREE.Group();
    kg.position.set(kiosk.x, 0, kiosk.y);

    const pGeo = this.trackGeo(new THREE.BoxGeometry(7, 68, 7));
    const pL = new THREE.Mesh(pGeo, timberMat);
    pL.position.set(-22, 34, 0);
    const pR = new THREE.Mesh(pGeo, timberMat);
    pR.position.set(22, 34, 0);
    const board = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(52, 54, 7)), timberMat);
    board.position.set(0, 42, 0);
    board.castShadow = true;
    const roof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(66, 10, 24)), roofMat);
    roof.position.set(0, 72, 0);
    roof.castShadow = true;
    kg.add(pL, pR, board, roof);

    // Poster sheet inlaid right onto timber frame (hot-swaps to real woodcuts!)
    const posterTex = this.textures.get("poster_base.png") ?? this.createFallbackPosterTexture(null);
    const posterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: posterTex,
        emissiveMap: posterTex,
        emissive: 0xffe4b0,
        emissiveIntensity: 0.35,
        roughness: 0.72,
      }),
    );
    const poster = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(38, 48)), posterMat);
    poster.position.set(0, 42, 4.1);
    kg.add(poster);

    // Hanging glowing brass lantern on side bracket (ref-1)
    const lampMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffd268 }));
    const lamp = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8, 12, 8)), lampMat);
    lamp.position.set(-32, 62, 6);
    kg.add(lamp);

    // Ground glow halo + swirling flame ring shown at 3/3 / posterCinematic
    const glowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffad38,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const glowRing = new THREE.Mesh(this.trackGeo(new THREE.RingGeometry(28, 42, 24)), glowMat);
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.set(0, 2.0, 0);
    kg.add(glowRing);

    const flameRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffaa28,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const flameRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(42, 4.5, 8, 28)), flameRingMat);
    flameRing.position.set(0, 42, 8);
    kg.add(flameRing);

    // 3 wax-seal believer progress pips above rooflet
    const pipMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 3; i++) {
      const pm = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x3a2a1c }));
      const pip = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(4.2, 8, 8)), pm);
      pip.position.set(-14 + i * 14, 82, 5);
      kg.add(pip);
      pipMats.push(pm);
    }

    this.kioskVisuals.push({
      id: kiosk.id,
      x: kiosk.x,
      y: kiosk.y,
      posterMat,
      glowMat,
      pipMats,
      currentPosterKey: "poster_base.png",
      usingFallback: !this.textures.has("poster_base.png"),
      flameRing,
      flameRingMat,
    });
    this.staticGroup.add(kg);
  }

  private buildExitGate(
    spec: { id: string; x: number; y: number; w: number; h: number },
    bannerMat: THREE.MeshStandardMaterial,
  ): void {
    const cx = spec.x + spec.w / 2;
    const cz = spec.y + spec.h / 2;
    const isEastWest = spec.h > spec.w;
    const span = Math.max(spec.w, spec.h) + 22;

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    if (isEastWest) g.rotation.y = Math.PI / 2;

    const loadedWall = this.textures.get("tile_wall.png");
    const stoneTex = loadedWall ? this.trackTex(loadedWall.clone()) : null;
    if (stoneTex) {
      stoneTex.wrapS = THREE.RepeatWrapping;
      stoneTex.wrapT = THREE.RepeatWrapping;
      stoneTex.repeat.set(1.4, 1.4);
      stoneTex.colorSpace = THREE.SRGBColorSpace;
      stoneTex.needsUpdate = true;
    }
    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: stoneTex ?? undefined,
        color: loadedWall ? 0x90a4c4 : 0x5c6d88,
        roughness: 0.88,
      }),
    );
    this.wallTileMats.push(stoneMat);
    const voussoirMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7c8ea8,
        roughness: 0.86,
      }),
    );
    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3720, roughness: 0.84 }));
    const ironMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x26282e, roughness: 0.45, metalness: 0.72 }));

    // Flanking stone pillars with crenelations
    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(26, 108, 28));
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, stoneMat);
      pillar.position.set(side * (span / 2 + 8), 54, 0);
      pillar.castShadow = true;
      g.add(pillar);

      // Crimson tower banner (ref-2)
      const ban = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(18, 44)), bannerMat);
      ban.position.set(side * (span / 2 + 8), 72, 15.5);
      g.add(ban);

      // Flaming iron brazier with soft painted fire plume sprite (zero bare cone triangles!)
      const cup = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(12, 8, 12, 10)), ironMat);
      cup.position.set(side * (span / 2 + 12), 26, 28);
      g.add(cup);
      const flameSp = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: this.flamePlumeTex,
            color: 0xffa838,
            transparent: true,
            opacity: 0.94,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        ),
      );
      flameSp.scale.set(30, 34, 1);
      flameSp.position.set(side * (span / 2 + 12), 42, 28);
      g.add(flameSp);
      this.brazierFlames.push({ mesh: flameSp as unknown as THREE.Mesh, phase: side * 1.4 + cx * 0.01, baseY: 42 });
    }

    // Arched weathered stone lintel + carved voussoir keystone blocks spanning over doors
    const archTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(span + 44, 24, 28)), stoneMat);
    archTop.position.set(0, 104, 0);
    archTop.castShadow = true;
    g.add(archTop);

    const vGeo = this.trackGeo(new THREE.BoxGeometry(16, 12, 31));
    for (let vi = -2; vi <= 2; vi++) {
      const vBlock = new THREE.Mesh(vGeo, voussoirMat);
      vBlock.position.set(vi * (span * 0.2), 96 + (vi === 0 ? 4 : Math.abs(vi) === 1 ? 2 : 0), 0);
      vBlock.rotation.z = -vi * 0.08;
      g.add(vBlock);
    }

    // Golden sunrise forest vista behind the iron-studded double doors (ref-2!)
    const vistaMesh = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(span, 92)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: this.sunriseVistaTex, side: THREE.DoubleSide })),
    );
    vistaMesh.position.set(0, 46, -8);
    vistaMesh.visible = false;
    g.add(vistaMesh);

    // Diagonal golden volumetric sunbeams fanning out onto the cobbles when unlocked!
    const beamGroup = new THREE.Group();
    const beamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe484,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const beamGeo = this.trackGeo(new THREE.PlaneGeometry(span * 0.9, 130));
    const b1 = new THREE.Mesh(beamGeo, beamMat);
    b1.position.set(0, 48, 36);
    b1.rotation.x = -0.68;
    beamGroup.add(b1);
    beamGroup.visible = false;
    g.add(beamGroup);

    // Iron-studded wooden double doors hinged outward
    const doorW = span / 2;
    const doorGeo = this.trackGeo(new THREE.BoxGeometry(doorW, 92, 8));
    const leftDoor = new THREE.Group();
    leftDoor.position.set(-doorW, 0, 0);
    const lMesh = new THREE.Mesh(doorGeo, woodMat);
    lMesh.position.set(doorW / 2, 46, 0);
    lMesh.castShadow = true;
    leftDoor.add(lMesh);

    const rightDoor = new THREE.Group();
    rightDoor.position.set(doorW, 0, 0);
    const rMesh = new THREE.Mesh(doorGeo, woodMat);
    rMesh.position.set(-doorW / 2, 46, 0);
    rMesh.castShadow = true;
    rightDoor.add(rMesh);

    g.add(leftDoor, rightDoor);

    // Floor portal beacon glow
    const glowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb844,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const floorGlow = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(span, 56)), glowMat);
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.set(0, 1.8, 22);
    g.add(floorGlow);

    this.staticGroup.add(g);
    this.exitVisuals.set(spec.id, {
      id: spec.id,
      x: cx,
      y: cz,
      w: spec.w,
      h: spec.h,
      leftDoor,
      rightDoor,
      vistaMesh,
      beamGroup,
      glowMat,
      openBlend: 0,
    });
  }

  private getOrCreateCutoutRig(id: string, w: number, h: number, texKey: string, hasAura = false): CutoutRig {
    const existing = this.entityRigs.get(id);
    if (existing) {
      const nextTex = this.textures.get(texKey);
      if (nextTex && (existing.currentTexKey !== texKey || existing.usingFallback)) {
        existing.material.map = nextTex;
        existing.material.emissiveMap = nextTex;
        existing.material.needsUpdate = true;
        existing.currentTexKey = texKey;
        existing.usingFallback = false;
      } else if (!nextTex && existing.currentTexKey !== texKey) {
        const fb = this.createFallbackStandInTexture(texKey);
        existing.material.map = fb;
        existing.material.emissiveMap = fb;
        existing.material.needsUpdate = true;
        existing.currentTexKey = texKey;
        existing.usingFallback = true;
      }
      return existing;
    }

    const root = new THREE.Group();
    const manifestTex = this.textures.get(texKey);
    const tex = manifestTex ?? this.createFallbackStandInTexture(texKey);
    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        alphaTest: 0.16,
        roughness: 0.8,
        metalness: 0.04,
        side: THREE.DoubleSide,
        emissive: id === "player" ? new THREE.Color(0xfff0d0) : new THREE.Color(0xf2e2c8),
        emissiveIntensity: id === "player" ? 0.56 : 0.36,
        transparent: true,
        opacity: 1,
      }),
    );

    const card = new THREE.Mesh(this.unitPlane, mat);
    card.scale.set(w, h, 1);
    card.position.set(0, h * 0.48, 0);
    card.rotation.x = CARD_TILT_X;
    card.castShadow = true;
    card.receiveShadow = false;
    root.add(card);

    const shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      }),
    );
    const shadow = new THREE.Mesh(this.shadowDiscGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(w * 0.42, w * 0.28, 1);
    shadow.position.set(0, 1.62, 0);
    root.add(shadow);

    let aura: THREE.Mesh | undefined;
    if (hasAura) {
      const auraMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffaa30,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      aura = new THREE.Mesh(this.ringGeo, auraMat);
      aura.rotation.x = -Math.PI / 2;
      aura.scale.set(w * 0.62, w * 0.62, 1);
      aura.position.set(0, 2.5, 0);
      aura.visible = false;
      root.add(aura);
    }

    this.dynamicGroup.add(root);
    const rig: CutoutRig = {
      root,
      card,
      material: mat,
      shadow,
      aura,
      currentTexKey: texKey,
      usingFallback: !manifestTex,
      baseW: w,
      baseH: h,
      flipScale: 1,
    };
    this.entityRigs.set(id, rig);
    return rig;
  }

  private makeSpeechBubbleEntry(id: string, text: string, withTail: boolean): SpriteLabelEntry {
    const cacheKey = `${withTail ? "T" : "H"}:${text}`;
    const existing = this.labelEntries.get(id);
    if (existing && existing.cacheKey === cacheKey) return existing;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const fontSize = withTail ? 20 : 18;
    const font = `700 ${fontSize}px Georgia, "Cinzel", serif`;
    const maxLineW = withTail ? 360 : 440;
    const lines: string[] = [];

    if (ctx) {
      ctx.font = font;
      const words = text.split(/\s+/).filter(Boolean);
      let current = "";
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > maxLineW && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);
    } else {
      lines.push(text);
    }

    let widest = 80;
    if (ctx) {
      ctx.font = font;
      for (const l of lines) widest = Math.max(widest, Math.ceil(ctx.measureText(l).width));
    }
    const lineH = Math.round(fontSize * 1.25);
    const tailH = withTail ? 14 : 0;
    const cw = Math.max(96, Math.min(withTail ? 440 : 520, widest + 44));
    const ch = lines.length * lineH + 30 + tailH;
    canvas.width = cw;
    canvas.height = ch;

    if (ctx) {
      const boxH = ch - tailH - 12;
      const pillRadius = Math.min(20, Math.floor(boxH / 2));

      // Subtle comic drop shadow (contained comfortably inside canvas)
      ctx.fillStyle = "rgba(18, 12, 8, 0.28)";
      ctx.beginPath();
      ctx.roundRect(6, 7, cw - 12, boxH, pillRadius);
      ctx.fill();

      // Warm parchment speech bubble + crisp border matching comic style
      ctx.fillStyle = "#f4e6c6";
      ctx.strokeStyle = "#2b1c12";
      ctx.lineWidth = withTail ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.roundRect(4, 5, cw - 8, boxH, pillRadius);
      ctx.fill();
      ctx.stroke();

      if (withTail) {
        ctx.beginPath();
        ctx.moveTo(cw * 0.44, 5 + boxH - 1);
        ctx.lineTo(cw * 0.5, ch - 3);
        ctx.lineTo(cw * 0.58, 5 + boxH - 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f4e6c6";
        ctx.fillRect(cw * 0.44 + 2, 5 + boxH - 4, cw * 0.14 - 4, 6);
      }

      ctx.font = font;
      ctx.fillStyle = "#1f1812";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const bodyCenterY = 5 + boxH / 2;
      const startY = bodyCenterY - ((lines.length - 1) * lineH) / 2;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], cw / 2, startY + i * lineH);
      }
    }

    const texture = this.trackTex(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const aspect = cw / ch;
    const worldH = lines.length >= 2 ? 32 : 23;

    if (existing) {
      this.ownedTextures.delete(existing.texture);
      existing.texture.dispose();
      existing.texture = texture;
      existing.material.map = texture;
      existing.material.needsUpdate = true;
      existing.cacheKey = cacheKey;
      existing.aspect = aspect;
      existing.lineCount = lines.length;
      existing.sprite.scale.set(worldH * aspect, worldH, 1);
      return existing;
    }

    const mat = this.trackMat(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(worldH * aspect, worldH, 1);
    sprite.renderOrder = 62;
    const entry: SpriteLabelEntry = { sprite, material: mat, texture, cacheKey, aspect, lineCount: lines.length };
    this.labelEntries.set(id, entry);
    return entry;
  }

  private makeCoinPromptEntry(keyChar: string): SpriteLabelEntry {
    const cacheKey = `COIN:${keyChar}`;
    if (this.coinPromptEntry && this.coinPromptEntry.cacheKey === cacheKey) return this.coinPromptEntry;

    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 108;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 96, 108);
      // 3 crisp golden spark rays above coin (ref-4!)
      ctx.strokeStyle = "#ffd66b";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      const rays: Array<[number, number, number, number]> = [
        [48, 22, 48, 6],
        [30, 28, 19, 14],
        [66, 28, 77, 14],
      ];
      for (const [x1, y1, x2, y2] of rays) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      // Golden coin disc + ink rim
      ctx.fillStyle = "#e8a838";
      ctx.beginPath();
      ctx.arc(48, 64, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#2b1c12";
      ctx.stroke();

      ctx.fillStyle = "#f9dfa2";
      ctx.beginPath();
      ctx.arc(48, 64, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#7d4f18";
      ctx.stroke();

      ctx.fillStyle = "#1f140a";
      ctx.font = "900 30px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(keyChar, 48, 66);
    }

    const texture = this.trackTex(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = this.trackMat(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(34, 38, 1);
    sprite.renderOrder = 66;
    const entry: SpriteLabelEntry = { sprite, material: mat, texture, cacheKey, aspect: 96 / 108, lineCount: 1 };
    this.coinPromptEntry = entry;
    this.hintGroup.add(sprite);
    return entry;
  }

  private makeRuneEntry(id: string, text: string, colorHex: string): SpriteLabelEntry {
    const cacheKey = `R:${text}:${colorHex}`;
    const existing = this.labelEntries.get(id);
    if (existing && existing.cacheKey === cacheKey) return existing;

    const canvas = document.createElement("canvas");
    canvas.width = 56;
    canvas.height = 56;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = colorHex;
      ctx.strokeStyle = "#1f140c";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(28, 28, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff4dc";
      ctx.font = "900 30px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 28, 30);
    }
    const texture = this.trackTex(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;

    if (existing) {
      this.ownedTextures.delete(existing.texture);
      existing.texture.dispose();
      existing.texture = texture;
      existing.material.map = texture;
      existing.material.needsUpdate = true;
      existing.cacheKey = cacheKey;
      return existing;
    }

    const mat = this.trackMat(
      new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(28, 28, 1);
    sprite.renderOrder = 65;
    const entry: SpriteLabelEntry = { sprite, material: mat, texture, cacheKey, aspect: 1, lineCount: 1 };
    this.labelEntries.set(id, entry);
    return entry;
  }

  private castRayAgainstWalls(ox: number, oy: number, dx: number, dy: number, maxDist: number): number {
    let best = maxDist;
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
    for (const w of this.cachedSightWalls) {
      const tx1 = (w.x - ox) * invDx;
      const tx2 = (w.x + w.w - ox) * invDx;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);
      const ty1 = (w.y - oy) * invDy;
      const ty2 = (w.y + w.h - oy) * invDy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));
      if (tmax >= Math.max(0, tmin) && tmin > 4 && tmin < best) {
        best = tmin;
      }
    }
    return best;
  }

  private getOrCreateCone(
    id: string,
    range: number,
    halfAngle: number,
  ): {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    positions: Float32Array;
    posAttr: THREE.BufferAttribute;
  } {
    const key = `${Math.round(range)}_${halfAngle.toFixed(2)}`;
    const existing = this.coneMeshes.get(id);
    if (existing && existing.key === key) return existing;
    if (existing) {
      this.dynamicGroup.remove(existing.mesh);
      this.ownedGeometries.delete(existing.mesh.geometry);
      existing.mesh.geometry.dispose();
      this.ownedMaterials.delete(existing.mat);
      existing.mat.dispose();
    }
    const SEGMENTS = 18;
    const positions = new Float32Array(SEGMENTS * 3 * 3);
    const posAttr = new THREE.BufferAttribute(positions, 3);
    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute("position", posAttr);
    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb84d,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    this.dynamicGroup.add(mesh);
    const entry = { mesh, mat, positions, posAttr, key };
    this.coneMeshes.set(id, entry);
    return entry;
  }

  private updateRaycastCone(
    cone: { mesh: THREE.Mesh; positions: Float32Array; posAttr: THREE.BufferAttribute },
    ox: number,
    oy: number,
    yHeight: number,
    facingX: number,
    facingY: number,
    range: number,
    halfAngle: number,
  ): void {
    const SEGMENTS = 18;
    const baseAngle = Math.atan2(facingY, facingX);
    const step = (halfAngle * 2) / SEGMENTS;
    let prevX = 0;
    let prevZ = 0;
    for (let i = 0; i <= SEGMENTS; i++) {
      const ang = baseAngle - halfAngle + i * step;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const dist = this.castRayAgainstWalls(ox, oy, dx, dy, range);
      const rx = ox + dx * dist;
      const rz = oy + dy * dist;
      if (i > 0) {
        const base = (i - 1) * 9;
        cone.positions[base] = ox;
        cone.positions[base + 1] = yHeight;
        cone.positions[base + 2] = oy;
        cone.positions[base + 3] = prevX;
        cone.positions[base + 4] = yHeight;
        cone.positions[base + 5] = prevZ;
        cone.positions[base + 6] = rx;
        cone.positions[base + 7] = yHeight;
        cone.positions[base + 8] = rz;
      }
      prevX = rx;
      prevZ = rz;
    }
    cone.posAttr.needsUpdate = true;
    cone.mesh.position.set(0, 0, 0);
    cone.mesh.rotation.y = 0;
  }

  public triggerPosterCinematic(power: PowerType, epithet: string): void {
    this.manualCinematic = { power, epithet, ageMs: 0 };
  }

  public setEavesdrop(active: boolean): void {
    this.eavesdropActive = active;
  }

  public resize(width: number, height: number): void {
    this.viewW = Math.max(320, width);
    this.viewH = Math.max(240, height);
    this.renderer?.setSize(this.viewW, this.viewH, false);
    this.updateCameraProjection();
  }

  private updateCameraProjection(): void {
    this.camera.aspect = this.viewW / this.viewH;
    this.camera.updateProjectionMatrix();
  }

  public update(snapshot: WorldSnapshot, simDt: number): void {
    if (this.disposed || !this.renderer) return;
    this.timeSec += simDt;

    if (this.manualCinematic) {
      this.manualCinematic.ageMs += simDt * 1000;
      if (this.manualCinematic.ageMs >= 1650) {
        this.manualCinematic = null;
      }
    }

    const sceneId = snapshot.scene ?? snapshot.level ?? 1;
    if (snapshot.map && (!this.mapBuilt || sceneId !== this.builtSceneId)) {
      if (this.mapBuilt) {
        this.clearStaticMap();
      }
      this.buildStaticMap(snapshot.map, sceneId);
    } else if (sceneId !== this.builtSceneId && this.mapBuilt) {
      this.applySceneAtmosphere(sceneId);
    }

    // Animate Scene 2 molten golden canal ripple bars
    for (const r of this.canalRipples) {
      const span = Math.max(10, r.maxX - r.minX);
      const nx = r.minX + ((r.mesh.position.x - r.minX + r.speed * simDt + span) % span);
      r.mesh.position.x = nx;
      const pulse = 0.72 + 0.28 * Math.sin(this.timeSec * 3.8 + r.phase);
      r.mesh.scale.set(r.baseScaleX * (0.85 + 0.2 * pulse), 0.9 + 0.2 * pulse, 1);
      r.mat.opacity = 0.34 + 0.38 * pulse;
    }

    // Ingest new powerBursts into heldBursts so every burst shines clearly >= 1150ms!
    this.ingestPowerBursts(snapshot.powerBursts, simDt);

    // 1. Update Perspective Street-Diorama Camera
    const cine = snapshot.posterCinematic;
    const isCine = Boolean(cine?.active || this.manualCinematic);
    let desiredTargetX = snapshot.player.x + snapshot.player.facingX * 26;
    let desiredTargetY = CAM_LOOK_Y;
    let desiredTargetZ = snapshot.player.y + snapshot.player.facingY * 18 + CAM_LOOK_Z_LEAD;
    let desiredCamY = CAM_PLAY_Y;
    let desiredCamZOff = CAM_PLAY_Z;

    if (snapshot.phase === "title") {
      // Sweeping moonlit Bakery Courtyard + Castle Horizon hero shot (ref-4!)
      desiredTargetX = 435 + Math.sin(this.timeSec * 0.24) * 95;
      desiredTargetY = 82;
      desiredTargetZ = 310 + Math.cos(this.timeSec * 0.18) * 32;
      desiredCamY = 238;
      desiredCamZOff = 560;
    } else if (isCine) {
      const progress = cine?.active
        ? cine.progress
        : Math.min(1, (this.manualCinematic?.ageMs ?? 0) / 1400);
      const w = evaluateWhipPanWeight(progress);
      const kx = cine?.kioskX ?? this.kioskVisuals[0]?.x ?? snapshot.player.x;
      const kz = cine?.kioskY ?? this.kioskVisuals[0]?.y ?? snapshot.player.y;
      desiredTargetX = snapshot.player.x + (kx - snapshot.player.x) * (w * 0.62);
      desiredTargetY = 58 + w * 18;
      desiredTargetZ = snapshot.player.y + (kz - snapshot.player.y) * (w * 0.52) - 24 * w;
      desiredCamY = CAM_PLAY_Y - w * 108;
      desiredCamZOff = CAM_PLAY_Z - w * 210;
    } else if (this.eavesdropActive) {
      // Intimate dolly-in on gossiping NPCs / player (ref-3!)
      const activeW = snapshot.activeWhispers?.[0];
      if (activeW) {
        desiredTargetX = (activeW.fromX + activeW.toX) / 2;
        desiredTargetZ = (activeW.fromY + activeW.toY) / 2 - 20;
      }
      desiredCamY = 186;
      desiredCamZOff = 415;
    }

    // Clamp softly inside diorama bounds so void corners stay out of frame
    desiredTargetX = Math.max(360, Math.min(1320, desiredTargetX));
    desiredTargetZ = Math.max(200, Math.min(890, desiredTargetZ));

    const lerpRate = Math.min(1, simDt * 5.2 + 0.08);
    this.lookX += (desiredTargetX - this.lookX) * lerpRate;
    this.lookY += (desiredTargetY - this.lookY) * lerpRate;
    this.lookZ += (desiredTargetZ - this.lookZ) * lerpRate;
    this.camX += (desiredTargetX - this.camX) * lerpRate;
    this.camY += (desiredCamY - this.camY) * lerpRate;
    this.camZ += (desiredTargetZ + desiredCamZOff - this.camZ) * lerpRate;

    const shake = snapshot.cameraShake ?? 0;
    const jx = shake > 0.01 ? (Math.random() - 0.5) * shake * 12 : 0;
    const jy = shake > 0.01 ? (Math.random() - 0.5) * shake * 8 : 0;

    this.camera.position.set(this.camX + jx, this.camY + jy, this.camZ);
    this.camera.lookAt(this.lookX, this.lookY, this.lookZ);

    // Keep moon shadow frustum centered sharply on active play area
    if (this.dirLight) {
      this.dirLight.target.position.set(this.lookX, 0, this.lookZ);
      this.dirLight.position.set(this.lookX - 420, 560, this.lookZ - 160);
      this.dirLight.target.updateMatrixWorld();
    }

    // Keep moonlit castle horizon filling full upper sky with subtle parallax
    this.horizonGroup.position.set(this.camX - (this.camX - 840) * 0.08, 0, this.camZ - 1650);
    for (const c of this.cloudSprites) {
      const drift = ((c.baseOffsetX + this.timeSec * c.speed + 900) % 1800) - 900;
      c.mesh.position.x = drift;
    }

    // 2. Smooth camera-ray occlusion fade so buildings never hide the player!
    this.updateOcclusionFade(snapshot.player.x, snapshot.player.y);

    // 3. Flicker lanterns, bakery hearth, braziers & shrine bell
    for (const l of this.lanternSways) {
      const flick =
        0.92 +
        Math.sin(this.timeSec * 5.2 + l.phase) * 0.06 +
        Math.cos(this.timeSec * 10.4 + l.phase * 1.4) * 0.04;
      l.group.rotation.z = Math.sin(this.timeSec * 2.1 + l.phase) * 0.09;
      l.poolMat.opacity = 0.52 * flick;
      if (l.light) l.light.intensity = l.baseIntensity * flick;
    }
    if (this.hearthLight) {
      this.hearthLight.intensity =
        165 + Math.sin(this.timeSec * 8.4) * 28 + Math.cos(this.timeSec * 14.1) * 14;
    }
    for (const bf of this.brazierFlames) {
      const s = 0.88 + Math.sin(this.timeSec * 9.5 + bf.phase) * 0.16;
      const isSprite = (bf.mesh as unknown as THREE.Sprite).isSprite;
      if (isSprite) {
        bf.mesh.scale.set(28 * s, 28 * s, 1);
      } else {
        bf.mesh.scale.set(1, s, 1);
      }
      bf.mesh.position.y = bf.baseY + (s - 1) * 6;
    }
    if (this.bellGroup && snapshot.bell) {
      this.bellGroup.rotation.z = snapshot.bell.ringTimerMs > 0 ? Math.sin(this.timeSec * 30) * 0.16 : 0;
    }

    // 4. Update Wanted Poster Noticeboards & cinematic vortex (ref-1)
    const activePower = snapshot.belief.activeTransformation;
    const posterFile = activePower ? `poster_${activePower.toLowerCase()}.png` : "poster_base.png";
    let topCount = 0;
    let topHex = this.theme.palette.accent;
    for (const p of ["FIRE_BREATH", "FLIGHT", "ARMOUR", "INVISIBILITY"] as const) {
      const c = snapshot.belief.believerCounts[p];
      if (c > topCount) {
        topCount = c;
        topHex = getHypothesisHex(this.theme, p);
      }
    }
    for (const kv of this.kioskVisuals) {
      const manifestPoster = this.textures.get(posterFile);
      if (manifestPoster && (kv.currentPosterKey !== posterFile || kv.usingFallback)) {
        kv.posterMat.map = manifestPoster;
        kv.posterMat.emissiveMap = manifestPoster;
        kv.posterMat.needsUpdate = true;
        kv.currentPosterKey = posterFile;
        kv.usingFallback = false;
      } else if (!manifestPoster && kv.currentPosterKey !== posterFile) {
        const fb = this.createFallbackPosterTexture(activePower);
        kv.posterMat.map = fb;
        kv.posterMat.emissiveMap = fb;
        kv.posterMat.needsUpdate = true;
        kv.currentPosterKey = posterFile;
        kv.usingFallback = true;
      }
      const isHot = isCine && Math.hypot(kv.x - (cine?.kioskX ?? kv.x), kv.y - (cine?.kioskY ?? kv.y)) < 80;
      kv.glowMat.color.set(topHex);
      kv.glowMat.opacity = isHot ? 0.65 + 0.25 * Math.sin(this.timeSec * 12) : 0.18 + topCount * 0.08;
      kv.flameRingMat.opacity = isHot ? 0.85 : activePower ? 0.28 : 0;
      kv.flameRingMat.color.set(topHex);
      kv.flameRing.rotation.z += simDt * 2.8;
      for (let i = 0; i < kv.pipMats.length; i++) {
        kv.pipMats[i].color.set(i < topCount ? topHex : "#3a2a1c");
      }
    }

    // 5. Update Hunter counter racks & Exit Gates (swinging doors revealing golden sunrise vista!)
    if (snapshot.racks) {
      for (const r of snapshot.racks) {
        const rv = this.rackVisuals.get(r.id);
        if (rv) rv.beaconMat.color.set(r.armed ? "#ff3b24" : getHypothesisHex(this.theme, r.power));
      }
    }
    if (snapshot.exits) {
      for (const ex of snapshot.exits) {
        const ev = this.exitVisuals.get(ex.id);
        if (!ev) continue;
        const target = ex.unlocked ? 1 : 0;
        ev.openBlend += (target - ev.openBlend) * Math.min(1, simDt * 4.5 + 0.06);
        ev.leftDoor.rotation.y = ev.openBlend * 1.65;
        ev.rightDoor.rotation.y = -ev.openBlend * 1.65;
        ev.vistaMesh.visible = ev.openBlend > 0.05;
        ev.beamGroup.visible = ev.openBlend > 0.2;
        ev.glowMat.opacity = ex.unlocked ? 0.42 + 0.2 * Math.sin(this.timeSec * 5) : 0.12;
      }
    }

    // 6. Sync Props, Protagonist, NPCs, Multi-Hunter Pack, Seals, Hideouts, Hazards, Key, Watchtower & Popups
    if (snapshot.props) this.syncProps(snapshot.props);

    const playerPower = snapshot.player.activePower;
    const playerKey = playerPower ? `protagonist_${playerPower.toLowerCase()}.png` : "protagonist_base.png";
    const pRig = this.getOrCreateCutoutRig("player", 78, 84, playerKey, true);
    const levitateY = isCine ? 24 + Math.sin(this.timeSec * 8) * 6 : 0;
    const pElev = snapshot.player.z + levitateY;
    const pBob = Math.abs(Math.sin((snapshot.player.bobPhase ?? 0) * 1.4)) * 6;
    const sq = snapshot.player.squash ?? 1;
    const isHiddenInHideout = Boolean(snapshot.player.hiddenInId);
    const isRolling = Boolean(snapshot.player.rolling);
    const isInvuln = (snapshot.player.invulnMs ?? 0) > 0;
    const aimDx = snapshot.player.aimDirX ?? snapshot.player.facingX;
    const aimDy = snapshot.player.aimDirY ?? snapshot.player.facingY;
    const targetFlip = aimDx < -0.1 ? -1 : aimDx > 0.1 ? 1 : pRig.flipScale >= 0 ? 1 : -1;
    pRig.flipScale += (targetFlip - pRig.flipScale) * Math.min(1, simDt * 18 + 0.18);
    if (Math.abs(pRig.flipScale) < 0.25) {
      pRig.flipScale = targetFlip >= 0 ? 0.25 : -0.25;
    }

    pRig.root.position.set(snapshot.player.x, pElev, snapshot.player.y);
    pRig.card.visible = !isHiddenInHideout;
    pRig.shadow.visible = !isHiddenInHideout;
    pRig.shadow.position.y = -pElev + 1.62;
    const shScale = Math.max(0.48, 1 - pElev / 160);
    pRig.shadow.scale.set(pRig.baseW * 0.42 * shScale, pRig.baseW * 0.28 * shScale, 1);
    pRig.card.position.y = pRig.baseH * (isRolling ? 0.4 : 0.48) + pBob;
    pRig.card.rotation.z = isRolling
      ? this.timeSec * 16 * (targetFlip >= 0 ? -1 : 1)
      : (snapshot.player.leanAngle ?? 0);
    pRig.card.scale.set(
      pRig.baseW * pRig.flipScale * (1 / sq) * (isRolling ? 1.16 : 1),
      pRig.baseH * sq * (isRolling ? 0.78 : 1),
      1,
    );

    // Update ground Aim Cone / Lane & Rotating Gilded Cursor Ring
    const showAim =
      snapshot.phase === "playing" &&
      snapshot.aimGuideEnabled !== false &&
      !isHiddenInHideout &&
      Boolean(this.aimConeMesh && this.aimConeMat && this.aimArrowMesh && this.aimArrowMat && this.aimCursorRing && this.aimCursorMat);
    this.aimGroup.visible = showAim;
    if (showAim && this.aimConeMesh && this.aimConeMat && this.aimArrowMesh && this.aimArrowMat && this.aimCursorRing && this.aimCursorMat) {
      const aimAngle = Math.atan2(aimDx, aimDy);
      const aimHex = playerPower ? getHypothesisHex(this.theme, playerPower) : "#ffcf66";
      this.aimConeMesh.position.set(snapshot.player.x, 3.75, snapshot.player.y);
      this.aimConeMesh.rotation.y = aimAngle;
      this.aimConeMat.color.set(aimHex);
      if (playerPower === "FIRE_BREATH") {
        this.aimConeMesh.visible = true;
        this.aimConeMesh.scale.set(1.12, 1, 1.05);
        this.aimConeMat.opacity = 0.68 + Math.sin(this.timeSec * 6) * 0.08;
      } else if (playerPower === "ARMOUR") {
        this.aimConeMesh.visible = true;
        this.aimConeMesh.scale.set(0.45, 1, 0.96);
        this.aimConeMat.opacity = 0.66;
      } else if (playerPower === "FLIGHT") {
        this.aimConeMesh.visible = true;
        this.aimConeMesh.scale.set(0.68, 1, 1.1);
        this.aimConeMat.opacity = 0.6;
      } else {
        this.aimConeMesh.visible = Boolean(playerPower === "INVISIBILITY");
        this.aimConeMesh.scale.set(0.62, 1, 0.62);
        this.aimConeMat.opacity = 0.45;
      }

      this.aimArrowMesh.position.set(snapshot.player.x, 3.85, snapshot.player.y);
      this.aimArrowMesh.rotation.y = aimAngle;
      this.aimArrowMat.color.set(playerPower ? "#fff2c2" : "#ffdf82");
      this.aimArrowMat.opacity = playerPower ? 0.84 : 0.62;

      const usingMouse = Boolean(snapshot.player.usingMouseAim);
      this.aimCursorRing.visible = usingMouse && snapshot.player.aimWorldX !== undefined && snapshot.player.aimWorldY !== undefined;
      if (this.aimCursorRing.visible && snapshot.player.aimWorldX !== undefined && snapshot.player.aimWorldY !== undefined) {
        this.aimCursorRing.position.set(snapshot.player.aimWorldX, 3.92, snapshot.player.aimWorldY);
        const pulse = 0.92 + Math.sin(this.timeSec * 8) * 0.1;
        this.aimCursorRing.scale.setScalar(pulse);
        this.aimCursorMat.color.set(aimHex);
      }
    }
    const baseOpacity = snapshot.player.hidden
      ? 0.34
      : playerPower === "INVISIBILITY"
        ? 0.54
        : 1;
    const invulnFlicker = isInvuln ? (Math.floor(this.timeSec * 20) % 2 === 0 ? 0.42 : 1.0) : 1.0;
    pRig.material.opacity = baseOpacity * invulnFlicker;
    if (isRolling) {
      pRig.material.emissive.setHex(0xffe096);
      pRig.material.emissiveIntensity = 1.25;
    } else {
      pRig.material.emissive.setHex(0xfff0d0);
      pRig.material.emissiveIntensity = 0.56;
    }
    if (pRig.aura) {
      pRig.aura.visible = !isHiddenInHideout && Boolean(playerPower || isCine || isRolling);
      if (pRig.aura.visible) {
        const auraHex = isRolling && !playerPower
          ? "#ffd872"
          : getHypothesisHex(
              this.theme,
              playerPower ?? this.manualCinematic?.power ?? "FIRE_BREATH",
            );
        (pRig.aura.material as THREE.MeshBasicMaterial).color.set(auraHex);
        const s = 0.94 + Math.sin(this.timeSec * 6) * 0.1 + (isRolling ? 0.16 : 0);
        pRig.aura.scale.set(pRig.baseW * 0.65 * s, pRig.baseW * 0.65 * s, 1);
      }
    }

    // Poster cinematic swirling golden flame vortex + energy link from kiosk to hero (ref-1!)
    if (isCine) {
      this.cineVortexGroup.visible = true;
      this.cineVortexGroup.position.set(snapshot.player.x, pElev + 44, snapshot.player.y);
      const vortexColor = getHypothesisHex(
        this.theme,
        cine?.power ?? this.manualCinematic?.power ?? playerPower ?? "FIRE_BREATH",
      );
      for (let i = 0; i < this.cineVortexArcs.length; i++) {
        const arc = this.cineVortexArcs[i];
        arc.rotation.z += simDt * (2.6 + i * 0.9) * (i % 2 === 0 ? 1 : -1);
        arc.rotation.y += simDt * 1.4;
        (arc.material as THREE.MeshBasicMaterial).color.set(i === 2 ? "#fff2b2" : vortexColor);
      }
      for (let i = 0; i < this.cineVortexWisps.length; i++) {
        const w = this.cineVortexWisps[i];
        const ang = w.angle + this.timeSec * (2.4 + (i % 2) * 0.8);
        w.sprite.position.set(
          Math.cos(ang) * w.radius,
          w.yOff + Math.sin(this.timeSec * 4.5 + i) * 8,
          Math.sin(ang) * w.radius,
        );
        w.mat.color.set(i % 2 === 0 ? "#ffe894" : vortexColor);
      }
      if (this.cineLinkLine && this.cineLinkPosAttr) {
        this.cineLinkLine.visible = true;
        const kx = cine?.kioskX ?? this.kioskVisuals[0]?.x ?? snapshot.player.x - 100;
        const kz = cine?.kioskY ?? this.kioskVisuals[0]?.y ?? snapshot.player.y;
        this.tmpV0.set(kx, 48, kz);
        this.tmpV1.set((kx + snapshot.player.x) / 2, 118, (kz + snapshot.player.y) / 2);
        this.tmpV2.set(snapshot.player.x, pElev + 44, snapshot.player.y);
        for (let k = 0; k <= WHISPER_SEGMENTS; k++) {
          const u = k / WHISPER_SEGMENTS;
          const inv = 1 - u;
          this.cineLinkPosAttr.setXYZ(
            k,
            inv * inv * this.tmpV0.x + 2 * inv * u * this.tmpV1.x + u * u * this.tmpV2.x,
            inv * inv * this.tmpV0.y + 2 * inv * u * this.tmpV1.y + u * u * this.tmpV2.y,
            inv * inv * this.tmpV0.z + 2 * inv * u * this.tmpV1.z + u * u * this.tmpV2.z,
          );
        }
        this.cineLinkPosAttr.needsUpdate = true;
        (this.cineLinkLine.material as THREE.LineBasicMaterial).color.set(vortexColor);
      }
    } else {
      this.cineVortexGroup.visible = false;
      if (this.cineLinkLine) this.cineLinkLine.visible = false;
    }

    // NPCs + comic parchment speech bubbles with pointed tails + stagger overlap prevention!
    const placedBubbleCoords: Array<{ x: number; y: number }> = [];
    if (snapshot.npcs) {
      for (const npc of snapshot.npcs) {
        const rig = this.getOrCreateCutoutRig(`npc_${npc.id}`, 76, 86, `npc_${npc.id}.png`);
        rig.root.visible = true;
        const bob = Math.abs(Math.sin(npc.bobPhase)) * 4;
        rig.root.position.set(npc.x, 0, npc.y);
        rig.card.position.y = rig.baseH * 0.48 + bob;
        const npcTargetFlip = npc.facingX < -0.1 ? -1 : npc.facingX > 0.1 ? 1 : rig.flipScale >= 0 ? 1 : -1;
        rig.flipScale += (npcTargetFlip - rig.flipScale) * Math.min(1, simDt * 14 + 0.15);
        if (Math.abs(rig.flipScale) < 0.25) rig.flipScale = npcTargetFlip >= 0 ? 0.25 : -0.25;
        rig.card.scale.x = rig.baseW * rig.flipScale;

        const cone = this.getOrCreateCone(`cone_${npc.id}`, npc.sightRange, npc.sightHalfAngleRad);
        cone.mesh.visible = true;
        this.updateRaycastCone(
          cone,
          npc.x,
          npc.y,
          2.2,
          npc.facingX,
          npc.facingY,
          npc.sightRange,
          npc.sightHalfAngleRad,
        );
        cone.mat.color.set(
          npc.mode === "gasp" || npc.mode === "flee"
            ? "#ff5522"
            : npc.isBeliever
              ? getHypothesisHex(this.theme, npc.hypothesis)
              : "#ffc658",
        );
        cone.mat.opacity = npc.mode === "gasp" ? 0.24 : 0.1;

        const barkId = `bark_${npc.id}`;
        let extraRuneLift = 104;
        if (npc.bark && npc.barkRemainingMs > 0) {
          const entry = this.makeSpeechBubbleEntry(barkId, npc.bark, true);
          if (!entry.sprite.parent) this.hintGroup.add(entry.sprite);
          entry.sprite.visible = true;
          let staggerY = 114;
          for (const prev of placedBubbleCoords) {
            if (Math.abs(prev.x - npc.x) < 165 && Math.abs(prev.y - staggerY) < 40) {
              staggerY += 42;
            }
          }
          placedBubbleCoords.push({ x: npc.x, y: staggerY });
          entry.sprite.position.set(npc.x, staggerY, npc.y);
          extraRuneLift = staggerY + (entry.lineCount >= 2 ? 36 : 28);
        } else {
          const old = this.labelEntries.get(barkId);
          if (old) old.sprite.visible = false;
        }

        const runeId = `rune_${npc.id}`;
        if (npc.questionRuneTimerMs > 0 || npc.mode === "gasp") {
          const rune = this.makeRuneEntry(runeId, "?", "#d13f22");
          if (!rune.sprite.parent) this.hintGroup.add(rune.sprite);
          rune.sprite.visible = true;
          rune.sprite.position.set(npc.x, extraRuneLift + Math.abs(Math.sin(this.timeSec * 8)) * 7, npc.y);
        } else {
          const old = this.labelEntries.get(runeId);
          if (old) old.sprite.visible = false;
        }
      }
    }

    // Multi-Hunter Pack Rendering (keyed hunter_${idx} rigs + archetype cues + raycast cones + counter arcs)
    const hunters = snapshot.hunters ?? (snapshot.hunter ? [snapshot.hunter] : []);
    this.syncHunters(snapshot, hunters);

    // Dynamic World Features: Ward Seals, Hideouts, Counter-Hazards, Brass Postern Key, Watchtower Beam, Popups
    this.syncSeals(snapshot.seals ?? [], snapshot.exits ?? []);
    this.syncHideouts(snapshot.hideouts ?? []);
    this.syncHazards(snapshot.hazards ?? []);
    this.syncBrassKey(snapshot.brassKey ?? null);
    this.syncWatchtowerBeam(snapshot.watchtower ?? null);
    this.syncPopups(snapshot.popups ?? []);

    // 7. Sync dragon-smoke Whisper Threads, Acoustic Rings, Held Bursts & Ambient Particles
    this.syncWhispers(snapshot);
    this.syncRings(snapshot);
    this.syncHeldBursts(snapshot, isCine, simDt);
    this.syncParticles(snapshot, simDt);

    // 8. Opening hint (fades cleanly after 10s or first move away from spawn) & circular golden (E) coin prompt
    const movedFromSpawn = snapshot.map
      ? Math.hypot(snapshot.player.x - snapshot.map.spawn.x, snapshot.player.y - snapshot.map.spawn.y) > 42
      : false;
    const showHints = snapshot.phase === "playing" && snapshot.elapsedMs < 10_000 && !movedFromSpawn;
    for (const h of this.openingHints) {
      h.entry.sprite.visible = showHints;
      if (showHints) {
        h.entry.sprite.position.set(
          h.baseX,
          h.baseY + Math.sin(this.timeSec * 3 + h.phase) * 4,
          h.baseZ,
        );
      }
    }

    if (snapshot.nearestInteractable && snapshot.phase === "playing") {
      const hint = snapshot.nearestInteractable;
      const coin = this.makeCoinPromptEntry(hint.key.slice(0, 1).toUpperCase());
      coin.sprite.visible = true;
      coin.sprite.position.set(hint.x, 86 + Math.sin(this.timeSec * 5.2) * 5, hint.y);
    } else if (this.coinPromptEntry) {
      this.coinPromptEntry.sprite.visible = false;
    }

    this.renderer.render(this.scene, this.camera);
  }

  private ingestPowerBursts(bursts: PowerBurstVisual[] | undefined, simDt: number): void {
    const dtMs = simDt * 1000;
    for (let i = this.heldBursts.length - 1; i >= 0; i--) {
      this.heldBursts[i].ageMs += dtMs;
      if (this.heldBursts[i].ageMs >= this.heldBursts[i].durationMs) {
        this.heldBursts.splice(i, 1);
      }
    }

    if (!bursts || bursts.length === 0) return;
    const b = bursts[0];
    const sig = `${b.power}:${Math.round(b.x / 10)}:${Math.round(b.y / 10)}:${Math.round(b.maxLifeMs)}`;
    if (sig !== this.lastBurstSignature) {
      this.lastBurstSignature = sig;
      this.heldBursts.push({
        power: b.power,
        x: b.x,
        y: b.y,
        dirX: b.dirX || 1,
        dirY: b.dirY || 0,
        ageMs: 0,
        durationMs: Math.max(BURST_MIN_HOLD_MS, b.maxLifeMs),
      });
      if (this.heldBursts.length > this.burstSlots.length) {
        this.heldBursts.shift();
      }
    }
  }

  private syncHeldBursts(snapshot: WorldSnapshot, isCine: boolean, simDt: number): void {
    let activeLightOn = false;
    for (let i = 0; i < this.burstSlots.length; i++) {
      const slot = this.burstSlots[i];
      const b = this.heldBursts[i];
      if (!b) {
        slot.group.visible = false;
        continue;
      }
      const p = b.ageMs / Math.max(1, b.durationMs);
      const fade = p < 0.72 ? 1 : Math.max(0, (1 - p) / 0.28);
      const grow = 0.75 + Math.min(1, p * 2.2) * 0.45;
      slot.group.visible = true;
      slot.group.position.set(b.x, 36, b.y);
      slot.group.rotation.y = Math.atan2(b.dirX, b.dirY);
      slot.group.scale.setScalar(grow);

      const isFire = b.power === "FIRE_BREATH";
      const isFlight = b.power === "FLIGHT";
      const isArmour = b.power === "ARMOUR";
      const cOuter = isFire ? 0xff6e18 : isFlight ? 0x52c4e8 : isArmour ? 0xd8a84e : 0x9b78e8;
      const cInner = isFire ? 0xfff092 : isFlight ? 0xd0f6ff : isArmour ? 0xfff0b2 : 0xe4d0ff;

      for (let k = 0; k < slot.plumes.length; k++) {
        const pl = slot.plumes[k];
        const t = pl.offset;
        const reach = 14 + t * (isFire ? 172 : 112);
        const swayX = Math.sin(this.timeSec * 12 + pl.wobble) * (4 + t * 14);
        const swayY = Math.cos(this.timeSec * 9.5 + pl.wobble) * (3 + t * 12) + t * 8;
        pl.sprite.position.set(swayX, swayY, reach);
        const pulse = 0.9 + 0.16 * Math.sin(this.timeSec * 16 + pl.wobble);
        const baseSize = (isFire ? 32 + t * 62 : 28 + t * 44) * pulse;
        pl.sprite.scale.set(baseSize, baseSize * 0.92, 1);
        pl.mat.color.setHex(t < 0.35 ? cInner : cOuter);
        pl.mat.opacity = fade * (0.94 - t * 0.28);
      }

      slot.ring.rotation.z += simDt * 5.2;
      slot.ringMat.color.setHex(cOuter);
      slot.ringMat.opacity = 0.72 * fade;

      if (i === 0 && this.heroBurstLight) {
        this.heroBurstLight.color.setHex(cOuter);
        this.heroBurstLight.position.set(b.x + b.dirX * 90, 62, b.y + b.dirY * 90);
        this.heroBurstLight.intensity = 310 * fade;
        activeLightOn = true;
      }
    }

    if (!activeLightOn && this.heroBurstLight) {
      if (isCine) {
        this.heroBurstLight.color.setHex(0xffb436);
        this.heroBurstLight.position.set(snapshot.player.x, 78, snapshot.player.y + 30);
        this.heroBurstLight.intensity = 210 + Math.sin(this.timeSec * 12) * 35;
      } else {
        this.heroBurstLight.intensity = 0;
      }
    }
  }

  private updateOcclusionFade(px: number, pz: number): void {
    for (const occ of this.occludables) {
      const blocksView =
        pz < occ.zMin + 12 &&
        this.camZ > occ.zMax - 8 &&
        px >= occ.xMin &&
        px <= occ.xMax;
      const target = blocksView ? 0.24 : 1.0;
      if (Math.abs(occ.currentOpacity - target) > 0.01) {
        occ.currentOpacity += (target - occ.currentOpacity) * 0.16;
        const isTransparent = occ.currentOpacity < 0.98;
        for (const m of occ.materials) {
          if (m.transparent !== isTransparent) {
            m.transparent = isTransparent;
            m.needsUpdate = true;
          }
          m.opacity = occ.currentOpacity;
        }
      }
    }
  }

  private syncHunters(snapshot: WorldSnapshot, hunters: HunterActorState[]): void {
    const activeRigIds = new Set<string>();
    const activeConeIds = new Set<string>();
    const activeHornIds = new Set<string>();
    let counterSlotIdx = 0;

    for (let idx = 0; idx < hunters.length; idx++) {
      const h = hunters[idx];
      const archetype = h.archetype ?? "captain";
      const rigId = `hunter_${idx}`;
      const coneId = `cone_hunter_${idx}`;
      activeRigIds.add(rigId);
      activeConeIds.add(coneId);
      this.trackedHunterRigIds.add(rigId);
      this.trackedHunterConeIds.add(coneId);

      const rigW = archetype === "captain" ? 92 : archetype === "trapper" ? 86 : 88;
      const rigH = archetype === "captain" ? 104 : archetype === "trapper" ? 96 : 98;
      const hRig = this.getOrCreateCutoutRig(rigId, rigW, rigH, "npc_hunter.png", true);
      hRig.root.visible = true;
      hRig.root.position.set(h.x, 0, h.y);
      hRig.card.position.y = hRig.baseH * 0.48 + Math.abs(Math.sin(h.bobPhase)) * 4;
      hRig.card.scale.x = rigW * (h.facingX < -0.1 ? -1 : 1);
      hRig.card.scale.y = rigH;

      const hornActive = (h.hornActiveMs ?? 0) > 0;
      if (hRig.aura) {
        const showAura =
          h.mode === "chase" || h.equippedCounter !== "NONE" || hornActive || archetype === "trapper" || archetype === "captain";
        hRig.aura.visible = showAura;
        if (showAura) {
          const auraMat = hRig.aura.material as THREE.MeshBasicMaterial;
          if (archetype === "trapper") {
            auraMat.color.set(h.mode === "chase" ? "#2ce0e8" : "#289ab8");
            auraMat.opacity = h.equippedCounter !== "NONE" ? 0.78 : 0.46;
          } else if (archetype === "sentinel") {
            auraMat.color.set(h.mode === "chase" ? "#ff4c26" : "#ffc658");
            auraMat.opacity = 0.56;
          } else {
            auraMat.color.set(hornActive ? "#ffd25a" : "#ff3020");
            auraMat.opacity = hornActive || h.mode === "chase" ? 0.82 : 0.48;
          }
          const pulse = 0.94 + Math.sin(this.timeSec * (hornActive ? 12 : 5) + idx) * 0.1;
          hRig.aura.scale.set(rigW * 0.64 * pulse, rigW * 0.64 * pulse, 1);
        }
      }

      // Pulsing golden '! HORN !' overhead sprite when captain blows the rally horn
      const hornId = `horn_badge_${idx}`;
      this.trackedHornLabelIds.add(hornId);
      if (hornActive) {
        activeHornIds.add(hornId);
        const badge = this.makeSpeechBubbleEntry(hornId, "! HORN !", false);
        if (!badge.sprite.parent) this.hintGroup.add(badge.sprite);
        badge.sprite.visible = true;
        const pulse = 1.0 + Math.sin(this.timeSec * 16) * 0.12;
        badge.sprite.position.set(h.x, rigH + 26 + Math.abs(Math.sin(this.timeSec * 10)) * 6, h.y);
        badge.sprite.scale.set(22 * badge.aspect * pulse, 22 * pulse, 1);
      } else {
        const old = this.labelEntries.get(hornId);
        if (old) old.sprite.visible = false;
      }

      // Wall-occluded raycast sight cone for EVERY Hunter
      const hCone = this.getOrCreateCone(coneId, h.sightRange, h.sightHalfAngleRad);
      hCone.mesh.visible = true;
      this.updateRaycastCone(
        hCone,
        h.x,
        h.y,
        2.5 + idx * 0.12,
        h.facingX,
        h.facingY,
        h.sightRange,
        h.sightHalfAngleRad,
      );
      if (h.mode === "chase") {
        hCone.mat.color.setHex(0xff3822);
        hCone.mat.opacity = 0.25;
      } else if (archetype === "sentinel") {
        hCone.mat.color.setHex(0xffd066);
        hCone.mat.opacity = 0.22;
      } else if (archetype === "trapper") {
        hCone.mat.color.setHex(0x3ec6d4);
        hCone.mat.opacity = 0.16;
      } else {
        hCone.mat.color.setHex(0xffa832);
        hCone.mat.opacity = 0.16;
      }

      // Splashing water/net/pitch/flour counter VFX arcs when engaged
      const distToPlayer = Math.hypot(snapshot.player.x - h.x, snapshot.player.y - h.y);
      const engaged = h.equippedCounter !== "NONE" && (h.mode === "chase" || distToPlayer < 260);
      if (engaged && counterSlotIdx < this.hunterCounterSlots.length) {
        const slot = this.hunterCounterSlots[counterSlotIdx++];
        slot.group.visible = true;
        slot.group.position.set(h.x, 38, h.y);
        const angle = Math.atan2(snapshot.player.y - h.y, snapshot.player.x - h.x);
        slot.group.rotation.y = -angle;

        const isWater = h.equippedCounter === "WATER_BUCKETS";
        const isNet = h.equippedCounter === "CAPTURE_NETS";
        const isTrap = h.equippedCounter === "SLOWING_TRAPS";
        const isFlour = h.equippedCounter === "FLOUR_CLOUDS";

        slot.waterLine.visible = isWater;
        slot.waterPuddle.visible = isWater;
        for (const d of slot.waterDroplets) d.visible = isWater;
        slot.netArcMesh.visible = isNet;
        slot.trapPoolMesh.visible = isTrap;
        slot.flourCloudMesh.visible = isFlour;

        if (isWater) {
          slot.waterLine.position.set(58, -6 + Math.sin(this.timeSec * 14 + idx) * 3, 0);
          slot.waterPuddle.position.set(92, -35.8, 0);
          const ps = 0.85 + 0.25 * Math.sin(this.timeSec * 10 + idx);
          slot.waterPuddle.scale.set(ps, ps, 1);
          for (let i = 0; i < slot.waterDroplets.length; i++) {
            const t = (this.timeSec * 2.4 + i / slot.waterDroplets.length + idx * 0.2) % 1;
            slot.waterDroplets[i].position.set(
              18 + t * 92,
              Math.sin(t * Math.PI) * 28 - 12,
              (i % 2 === 0 ? 1 : -1) * 8 * t,
            );
          }
        }
        if (isFlour) {
          const fs = 0.9 + 0.2 * Math.sin(this.timeSec * 6 + idx);
          slot.flourCloudMesh.scale.set(1.4 * fs, 0.72 * fs, 1.2 * fs);
        }
      }
    }

    // Hide any unused Hunter rigs, sight cones, horn badges & counter VFX slots
    for (const id of this.trackedHunterRigIds) {
      if (!activeRigIds.has(id)) {
        const rig = this.entityRigs.get(id);
        if (rig) rig.root.visible = false;
      }
    }
    for (const id of this.trackedHunterConeIds) {
      if (!activeConeIds.has(id)) {
        const cone = this.coneMeshes.get(id);
        if (cone) cone.mesh.visible = false;
      }
    }
    for (const id of this.trackedHornLabelIds) {
      if (!activeHornIds.has(id)) {
        const entry = this.labelEntries.get(id);
        if (entry) entry.sprite.visible = false;
      }
    }
    for (let s = counterSlotIdx; s < this.hunterCounterSlots.length; s++) {
      this.hunterCounterSlots[s].group.visible = false;
    }
  }

  private getOrCreateSealVisual(id: string): SealVisual {
    const existing = this.sealVisuals.get(id);
    if (existing) return existing;

    const group = new THREE.Group();
    const obsidianMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x201a28,
        emissive: 0x804818,
        emissiveIntensity: 0.22,
        roughness: 0.45,
        metalness: 0.4,
      }),
    );
    const goldTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe8b648, metalness: 0.8, roughness: 0.28 }),
    );

    const plinth = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(18, 22, 10, 6)), obsidianMat);
    plinth.position.y = 5;
    plinth.castShadow = true;
    group.add(plinth);

    const obelisk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(6, 13, 46, 4)), obsidianMat);
    obelisk.position.y = 28;
    obelisk.rotation.y = Math.PI / 4;
    obelisk.castShadow = true;
    const collar = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(11.5, 1.8, 6, 8)), goldTrimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 14;
    group.add(obelisk, collar);

    const crystalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffc84e,
        emissive: 0xff9828,
        emissiveIntensity: 0.85,
        roughness: 0.18,
        metalness: 0.5,
      }),
    );
    const crystal = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(11, 0)), crystalMat);
    crystal.position.y = 68;
    group.add(crystal);

    const orbitRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(18, 1.4, 6, 20)), goldTrimMat);
    orbitRing.position.y = 68;
    group.add(orbitRing);

    const baseRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb83c,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const baseRing = new THREE.Mesh(this.trackGeo(new THREE.RingGeometry(24, 29, 28)), baseRingMat);
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 2.0;
    group.add(baseRing);

    const rubbleGroup = new THREE.Group();
    const shardGeo = this.trackGeo(new THREE.DodecahedronGeometry(6, 0));
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.5;
      const shard = new THREE.Mesh(shardGeo, obsidianMat);
      shard.position.set(Math.cos(ang) * 18, 4, Math.sin(ang) * 18);
      shard.rotation.set(i * 0.7, i * 1.2, 0.3);
      rubbleGroup.add(shard);
    }
    rubbleGroup.visible = false;
    group.add(rubbleGroup);

    const tetherPositions = new Float32Array((SEAL_TETHER_SEGMENTS + 1) * 3);
    const tetherPosAttr = new THREE.BufferAttribute(tetherPositions, 3);
    const tetherGeo = this.trackGeo(new THREE.BufferGeometry());
    tetherGeo.setAttribute("position", tetherPosAttr);
    const tetherMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0xffc652,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const tetherLine = new THREE.Line(tetherGeo, tetherMat);
    tetherLine.frustumCulled = false;
    tetherLine.renderOrder = 38;

    this.featureGroup.add(group, tetherLine);
    const visual: SealVisual = {
      group,
      obelisk,
      obeliskMat: obsidianMat,
      crystal,
      crystalMat,
      orbitRing,
      baseRingMat,
      rubbleGroup,
      tetherLine,
      tetherPosAttr,
      tetherMat,
    };
    this.sealVisuals.set(id, visual);
    return visual;
  }

  private syncSeals(seals: WardSealState[], exits: NonNullable<WorldSnapshot["exits"]>): void {
    const activeIds = new Set<string>();
    const targetExit =
      exits.find((e) => e.id === "briar-gate") ??
      exits.find((e) => e.id === "portcullis") ??
      exits[0];
    const gx = targetExit ? targetExit.x + targetExit.w / 2 : 1580;
    const gz = targetExit ? targetExit.y + targetExit.h / 2 : 261;

    for (const seal of seals) {
      activeIds.add(seal.id);
      const sv = this.getOrCreateSealVisual(seal.id);
      sv.group.visible = true;
      sv.group.position.set(seal.x, 0, seal.y);

      const flash = Math.min(1, Math.max(0, seal.flashMs / 240));
      const dmgRatio = seal.maxHp > 0 ? 1 - seal.hp / seal.maxHp : 0;

      if (seal.broken) {
        sv.obelisk.scale.set(1.18, 0.24, 1.18);
        sv.obelisk.position.y = 10;
        sv.obeliskMat.emissive.setHex(0x8c5a22);
        sv.obeliskMat.emissiveIntensity = 0.28 + 0.1 * Math.sin(this.timeSec * 2.5);
        sv.crystal.visible = false;
        sv.orbitRing.visible = false;
        sv.rubbleGroup.visible = true;
        sv.tetherLine.visible = false;
        sv.baseRingMat.color.setHex(0x6e5c3e);
        sv.baseRingMat.opacity = 0.28;
      } else {
        const punch = 1 + flash * 0.28;
        sv.obelisk.scale.set(punch, punch, punch);
        sv.obelisk.position.y = 28;
        sv.obeliskMat.emissive.setHex(flash > 0.05 ? 0xfff0b2 : dmgRatio > 0 ? 0xff7028 : 0x804818);
        sv.obeliskMat.emissiveIntensity = flash > 0.05 ? 1.8 : 0.28 + dmgRatio * 0.55;

        sv.crystal.visible = true;
        sv.crystal.position.y = 68 + Math.sin(this.timeSec * 3.1 + seal.x * 0.01) * 5;
        sv.crystal.rotation.y += 0.04;
        sv.crystal.scale.setScalar(punch);
        sv.crystalMat.color.setHex(flash > 0.05 ? 0xffffff : 0xffcc52);
        sv.crystalMat.emissive.setHex(flash > 0.05 ? 0xffe8a0 : 0xff8c22);
        sv.crystalMat.emissiveIntensity = flash > 0.05 ? 2.2 : 0.9 + Math.sin(this.timeSec * 5) * 0.22;

        sv.orbitRing.visible = true;
        sv.orbitRing.position.y = sv.crystal.position.y;
        sv.orbitRing.rotation.x = Math.PI * 0.35 + Math.sin(this.timeSec * 2) * 0.3;
        sv.orbitRing.rotation.y = this.timeSec * 1.9;
        sv.orbitRing.scale.setScalar(punch);

        sv.rubbleGroup.visible = false;
        sv.baseRingMat.color.setHex(flash > 0.05 ? 0xffffff : 0xffb83c);
        sv.baseRingMat.opacity = 0.45 + 0.25 * Math.sin(this.timeSec * 4.2);

        // Glowing additive rune tether line stretching toward the primary gate
        sv.tetherLine.visible = true;
        const midX = (seal.x + gx) / 2;
        const midZ = (seal.y + gz) / 2;
        const midY = 92 + Math.sin(this.timeSec * 3.2 + seal.x * 0.01) * 8;
        for (let k = 0; k <= SEAL_TETHER_SEGMENTS; k++) {
          const u = k / SEAL_TETHER_SEGMENTS;
          const inv = 1 - u;
          const wave = Math.sin(u * Math.PI * 3 + this.timeSec * 4.4) * 5;
          sv.tetherPosAttr.setXYZ(
            k,
            inv * inv * seal.x + 2 * inv * u * midX + u * u * gx,
            inv * inv * 62 + 2 * inv * u * midY + u * u * 56 + wave,
            inv * inv * seal.y + 2 * inv * u * midZ + u * u * gz,
          );
        }
        sv.tetherPosAttr.needsUpdate = true;
        sv.tetherMat.color.setHex(flash > 0.05 ? 0xffffff : 0xffc652);
        sv.tetherMat.opacity = 0.42 + 0.24 * Math.sin(this.timeSec * 4.5 + seal.x * 0.02);
      }
    }

    for (const [id, sv] of this.sealVisuals.entries()) {
      if (!activeIds.has(id)) {
        sv.group.visible = false;
        sv.tetherLine.visible = false;
      }
    }
  }

  private getOrCreateHideoutVisual(id: string, kind: HideoutState["kind"]): HideoutVisual {
    const existing = this.hideoutVisuals.get(id);
    if (existing && existing.kind === kind) return existing;
    if (existing) {
      this.featureGroup.remove(existing.group);
      this.hideoutVisuals.delete(id);
    }

    const group = new THREE.Group();
    const propGroup = new THREE.Group();
    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4124, roughness: 0.88 }));
    const ironMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2930, roughness: 0.48, metalness: 0.72 }));
    let lidMesh: THREE.Mesh | undefined;

    if (kind === "barrel") {
      const cask = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(17, 15, 38, 12)), woodMat);
      cask.position.y = 19;
      cask.castShadow = true;
      const hoopA = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(16.6, 1.4, 6, 14)), ironMat);
      hoopA.rotation.x = Math.PI / 2;
      hoopA.position.y = 28;
      const hoopB = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(16.0, 1.4, 6, 14)), ironMat);
      hoopB.rotation.x = Math.PI / 2;
      hoopB.position.y = 10;
      lidMesh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(16.4, 16.4, 3.2, 12)), woodMat);
      lidMesh.position.y = 39;
      lidMesh.castShadow = true;
      propGroup.add(cask, hoopA, hoopB, lidMesh);
    } else if (kind === "hay_cart") {
      const bin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(50, 18, 34)), woodMat);
      bin.position.y = 9;
      bin.castShadow = true;
      const strawMat = this.trackMat(
        new THREE.MeshStandardMaterial({ map: this.hayStrawTex, color: 0xf4cf76, roughness: 0.96 }),
      );
      const mound = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(20, 1)), strawMat);
      mound.scale.set(1.28, 0.7, 0.85);
      mound.position.y = 20;
      mound.castShadow = true;
      propGroup.add(bin, mound);
    } else {
      // Cloth-draped crate tent ("stall")
      const crate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(42, 24, 30)), woodMat);
      crate.position.y = 12;
      crate.castShadow = true;
      const pGeo = this.trackGeo(new THREE.BoxGeometry(4, 48, 4));
      for (const sx of [-20, 20]) {
        for (const sz of [-14, 14]) {
          const post = new THREE.Mesh(pGeo, woodMat);
          post.position.set(sx, 24, sz);
          propGroup.add(post);
        }
      }
      const clothMat = this.trackMat(
        new THREE.MeshStandardMaterial({ map: this.awningTex, side: THREE.DoubleSide, roughness: 0.85 }),
      );
      const roof = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(52, 42)), clothMat);
      roof.rotation.x = -Math.PI * 0.44;
      roof.position.set(0, 48, 0);
      roof.castShadow = true;
      const drape = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(42, 26)), clothMat);
      drape.position.set(0, 24, 16);
      propGroup.add(crate, roof, drape);
    }

    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x62d68c,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const ring = new THREE.Mesh(this.trackGeo(new THREE.RingGeometry(24, 30, 28)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 1.9;

    group.add(propGroup, ring);
    this.featureGroup.add(group);
    const hv: HideoutVisual = { group, propGroup, ringMat, lidMesh, kind };
    this.hideoutVisuals.set(id, hv);
    return hv;
  }

  private syncHideouts(hideouts: HideoutState[]): void {
    const activeIds = new Set<string>();
    for (const h of hideouts) {
      activeIds.add(h.id);
      const hv = this.getOrCreateHideoutVisual(h.id, h.kind);
      hv.group.visible = true;
      hv.group.position.set(h.x, 0, h.y);

      if (h.wobbleMs > 0) {
        hv.propGroup.rotation.z = Math.sin(this.timeSec * 28) * 0.16;
      } else if (h.occupied) {
        hv.propGroup.rotation.z = Math.sin(this.timeSec * 8) * 0.055;
      } else {
        hv.propGroup.rotation.z = 0;
      }

      if (hv.lidMesh) {
        hv.lidMesh.position.y = h.occupied ? 42 : 39;
        hv.lidMesh.position.x = h.occupied ? 4 : 0;
        hv.lidMesh.rotation.z = h.occupied ? 0.24 : 0;
      }

      if (h.compromised) {
        hv.ringMat.color.setHex(0xff3828);
        hv.ringMat.opacity = 0.65 + 0.25 * Math.sin(this.timeSec * 12);
      } else if (h.occupied) {
        hv.ringMat.color.setHex(0x88f0a4);
        hv.ringMat.opacity = 0.72 + 0.18 * Math.sin(this.timeSec * 6);
      } else {
        hv.ringMat.color.setHex(0x62d68c);
        hv.ringMat.opacity = 0.36 + 0.1 * Math.sin(this.timeSec * 2.8 + h.x * 0.02);
      }
    }

    for (const [id, hv] of this.hideoutVisuals.entries()) {
      if (!activeIds.has(id)) hv.group.visible = false;
    }
  }

  private getOrCreateHazardVisual(h: CounterHazardState): HazardVisual {
    const existing = this.hazardVisuals.get(h.id);
    if (existing && existing.kind === h.kind) return existing;

    const group = new THREE.Group();
    const materials: Array<THREE.MeshBasicMaterial | THREE.SpriteMaterial> = [];
    const geometries: THREE.BufferGeometry[] = [];
    let bubbles: THREE.Mesh[] | undefined;
    let puffs: THREE.Sprite[] | undefined;
    let ringMesh: THREE.Mesh | undefined;

    if (h.kind === "water") {
      const puddleGeo = this.trackGeo(new THREE.CircleGeometry(1, 24));
      const puddleMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x52c8ff,
          transparent: true,
          opacity: 0.56,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const puddle = new THREE.Mesh(puddleGeo, puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.y = 0.032;
      const ringGeo = this.trackGeo(new THREE.RingGeometry(0.62, 0.74, 24));
      const ringMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xc2f2ff,
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.038;
      group.add(puddle, ringMesh);
      geometries.push(puddleGeo, ringGeo);
      materials.push(puddleMat, ringMat);
    } else if (h.kind === "net") {
      const latticeGeo = this.trackGeo(new THREE.PlaneGeometry(1.75, 1.75, 5, 5));
      const latticeMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xe6be5c,
          wireframe: true,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const lattice = new THREE.Mesh(latticeGeo, latticeMat);
      lattice.rotation.x = -Math.PI / 2;
      lattice.position.y = 0.04;
      const rimGeo = this.trackGeo(new THREE.RingGeometry(0.86, 1.0, 24));
      const rimMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xd9a844,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ringMesh = new THREE.Mesh(rimGeo, rimMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.046;
      group.add(lattice, ringMesh);
      geometries.push(latticeGeo, rimGeo);
      materials.push(latticeMat, rimMat);
    } else if (h.kind === "pitch") {
      const tarGeo = this.trackGeo(new THREE.CircleGeometry(1, 20));
      const tarMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x1b1218,
          transparent: true,
          opacity: 0.86,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const tar = new THREE.Mesh(tarGeo, tarMat);
      tar.rotation.x = -Math.PI / 2;
      tar.position.y = 0.032;
      const bubGeo = this.trackGeo(new THREE.SphereGeometry(0.14, 8, 6));
      const bubMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x4a3442, transparent: true, opacity: 0.85 }),
      );
      bubbles = [];
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(bubGeo, bubMat);
        b.position.set((i - 1) * 0.36, 0.06, (i % 2 === 0 ? 1 : -1) * 0.25);
        group.add(b);
        bubbles.push(b);
      }
      group.add(tar);
      geometries.push(tarGeo, bubGeo);
      materials.push(tarMat, bubMat);
    } else {
      // Flour dust cloud ring
      const discGeo = this.trackGeo(new THREE.CircleGeometry(1.05, 24));
      const baseMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.particleTex,
          color: 0xf4ede0,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        }),
      );
      const disc = new THREE.Mesh(discGeo, baseMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.036;
      group.add(disc);
      geometries.push(discGeo);
      materials.push(baseMat);

      const puffMat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.smokeTex,
          color: 0xf6efe2,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        }),
      );
      puffs = [];
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Sprite(puffMat);
        sp.scale.set(0.8, 0.65, 1);
        sp.position.y = 0.2;
        group.add(sp);
        puffs.push(sp);
      }
      materials.push(puffMat);
    }

    this.featureGroup.add(group);
    const hv: HazardVisual = { group, kind: h.kind, materials, geometries, bubbles, puffs, ringMesh };
    this.hazardVisuals.set(h.id, hv);
    return hv;
  }

  private syncHazards(hazards: CounterHazardState[]): void {
    const activeIds = new Set<string>();
    for (const h of hazards) {
      activeIds.add(h.id);
      const hv = this.getOrCreateHazardVisual(h);
      const alpha = Math.min(1, Math.max(0, h.lifeMs / Math.max(1, h.maxLifeMs)));
      hv.group.visible = true;
      hv.group.position.set(h.x, 0, h.y);
      hv.group.scale.set(h.radius, h.radius, h.radius);

      for (let i = 0; i < hv.materials.length; i++) {
        const base = h.kind === "pitch" && i === 0 ? 0.86 : h.kind === "net" ? 0.82 : 0.56;
        hv.materials[i].opacity = base * alpha;
      }

      if (hv.kind === "water" && hv.ringMesh) {
        const rip = 0.5 + ((this.timeSec * 0.9 + h.x * 0.01) % 0.5);
        hv.ringMesh.scale.set(rip, rip, 1);
      }
      if (hv.kind === "pitch" && hv.bubbles) {
        for (let i = 0; i < hv.bubbles.length; i++) {
          const s = 0.6 + 0.7 * Math.abs(Math.sin(this.timeSec * 4.5 + i * 2.1 + h.x));
          hv.bubbles[i].scale.setScalar(s);
          hv.bubbles[i].position.y = 0.04 + s * 0.08;
        }
      }
      if (hv.kind === "flour" && hv.puffs) {
        for (let i = 0; i < hv.puffs.length; i++) {
          const ang = this.timeSec * 1.1 + (i / hv.puffs.length) * Math.PI * 2;
          hv.puffs[i].position.set(Math.cos(ang) * 0.45, 0.25, Math.sin(ang) * 0.45);
        }
      }
    }

    for (const [id, hv] of this.hazardVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.featureGroup.remove(hv.group);
        for (const m of hv.materials) {
          this.ownedMaterials.delete(m);
          m.dispose();
        }
        for (const g of hv.geometries) {
          this.ownedGeometries.delete(g);
          g.dispose();
        }
        this.hazardVisuals.delete(id);
      }
    }
  }

  private syncBrassKey(key: BrassKeyState | null): void {
    if (!this.brassKeyGroup || !this.brassKeySpinner) return;
    if (!key || key.collected) {
      this.brassKeyGroup.visible = false;
      return;
    }
    this.brassKeyGroup.visible = true;
    this.brassKeyGroup.position.set(key.x, 0, key.y);
    this.brassKeySpinner.rotation.y = this.timeSec * 2.4;
    this.brassKeySpinner.position.y = 34 + Math.sin(this.timeSec * 3.6) * 6;
    if (this.brassKeyPillarMat) {
      this.brassKeyPillarMat.opacity = 0.18 + 0.1 * Math.sin(this.timeSec * 4.2);
    }
  }

  private syncWatchtowerBeam(wt: WatchtowerBeamState | null): void {
    if (
      !this.watchtowerBeamGroup ||
      !this.watchtowerOriginGroup ||
      !this.watchtowerConeMesh ||
      !this.watchtowerConeMat ||
      !this.watchtowerGroundDisc ||
      !this.watchtowerDiscMat ||
      !this.watchtowerGroundRing ||
      !this.watchtowerRingMat ||
      !this.watchtowerOrbMat
    ) {
      return;
    }
    if (!wt) {
      this.watchtowerBeamGroup.visible = false;
      return;
    }
    this.watchtowerBeamGroup.visible = true;

    const dx = wt.x - WATCHTOWER_SOURCE.x;
    const dy = 2 - WATCHTOWER_SOURCE.y;
    const dz = wt.y - WATCHTOWER_SOURCE.z;
    const dist = Math.max(10, Math.hypot(dx, dy, dz));
    this.watchtowerOriginGroup.lookAt(wt.x, 2, wt.y);
    this.watchtowerConeMesh.scale.set(wt.radius, wt.radius, dist);

    this.watchtowerGroundDisc.position.set(wt.x, 2.2, wt.y);
    this.watchtowerGroundDisc.scale.set(wt.radius, wt.radius, 1);
    this.watchtowerGroundRing.position.set(wt.x, 2.5, wt.y);
    const ringPulse = 1 + Math.sin(this.timeSec * 8) * 0.03;
    this.watchtowerGroundRing.scale.set(wt.radius * ringPulse, wt.radius * ringPulse, 1);

    const alert = wt.alertTriggeredMs > 0;
    const beamHex = alert ? 0xff3622 : 0xff9a38;
    const ringHex = alert ? 0xff6248 : 0xffcc6e;
    this.watchtowerConeMat.color.setHex(beamHex);
    this.watchtowerConeMat.opacity = alert ? 0.28 + Math.sin(this.timeSec * 16) * 0.06 : 0.16;
    this.watchtowerDiscMat.color.setHex(beamHex);
    this.watchtowerDiscMat.opacity = alert ? 0.36 : 0.2;
    this.watchtowerRingMat.color.setHex(ringHex);
    this.watchtowerRingMat.opacity = alert ? 0.92 : 0.72;
    this.watchtowerOrbMat.color.setHex(ringHex);
  }

  private getOrCreatePopupVisual(p: FloatingPopupState): PopupVisual {
    const existing = this.popupVisuals.get(p.id);
    if (existing) return existing;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const font = '900 28px Georgia, "Cinzel", serif';
    let textW = 140;
    if (ctx) {
      ctx.font = font;
      textW = Math.ceil(ctx.measureText(p.text).width);
    }
    const cw = Math.max(120, Math.min(480, textW + 44));
    const ch = 56;
    canvas.width = cw;
    canvas.height = ch;

    if (ctx) {
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#16110e";
      ctx.lineWidth = 8;
      ctx.strokeText(p.text, cw / 2, ch / 2 + 1);
      ctx.fillStyle = p.color || "#ffe084";
      ctx.fillText(p.text, cw / 2, ch / 2 + 1);
    }

    const texture = this.trackTex(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = this.trackMat(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(material);
    const aspect = cw / ch;
    const baseH = 26;
    sprite.scale.set(baseH * aspect, baseH, 1);
    sprite.renderOrder = 72;
    this.featureGroup.add(sprite);

    const visual: PopupVisual = { sprite, material, texture, aspect, baseH };
    this.popupVisuals.set(p.id, visual);
    return visual;
  }

  private syncPopups(popups: FloatingPopupState[]): void {
    const activeIds = new Set<string>();
    for (const p of popups) {
      activeIds.add(p.id);
      const pv = this.getOrCreatePopupVisual(p);
      const t = Math.min(1, Math.max(0, p.ageMs / Math.max(1, p.maxAgeMs)));
      const rise = t * 58;
      const scalePop = t < 0.14 ? 0.72 + (t / 0.14) * 0.44 : t < 0.28 ? 1.16 - ((t - 0.14) / 0.14) * 0.16 : 1.0;
      const fade = t > 0.65 ? Math.max(0, (1 - t) / 0.35) : 1.0;

      pv.sprite.position.set(p.x, 108 + rise, p.y);
      pv.sprite.scale.set(pv.baseH * pv.aspect * scalePop, pv.baseH * scalePop, 1);
      pv.material.opacity = fade;
    }

    for (const [id, pv] of this.popupVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.featureGroup.remove(pv.sprite);
        this.ownedTextures.delete(pv.texture);
        pv.texture.dispose();
        this.ownedMaterials.delete(pv.material);
        pv.material.dispose();
        this.popupVisuals.delete(id);
      }
    }
  }

  private syncWhispers(snapshot: WorldSnapshot): void {
    const whispers = snapshot.activeWhispers ?? [];
    while (this.whisperPool.length < whispers.length) {
      const positions = new Float32Array((WHISPER_SEGMENTS + 1) * 3);
      const posAttr = new THREE.BufferAttribute(positions, 3);
      const geo = this.trackGeo(new THREE.BufferGeometry());
      geo.setAttribute("position", posAttr);
      const mat = this.trackMat(new THREE.LineBasicMaterial({ color: 0xffb838, transparent: true, opacity: 0.92 }));
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.renderOrder = 40;

      const upperPositions = new Float32Array((WHISPER_SEGMENTS + 1) * 3);
      const upperPosAttr = new THREE.BufferAttribute(upperPositions, 3);
      const upperGeo = this.trackGeo(new THREE.BufferGeometry());
      upperGeo.setAttribute("position", upperPosAttr);
      const upperMat = this.trackMat(
        new THREE.LineBasicMaterial({ color: 0xffe490, transparent: true, opacity: 0.7 }),
      );
      const lineUpper = new THREE.Line(upperGeo, upperMat);
      lineUpper.frustumCulled = false;
      lineUpper.renderOrder = 41;

      const wispMat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.smokeTex,
          color: 0xffcb5c,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const wisps: THREE.Sprite[] = [];
      for (let s = 0; s < 3; s++) {
        const sp = new THREE.Sprite(wispMat);
        sp.scale.set(22 - s * 4, 22 - s * 4, 1);
        sp.renderOrder = 42;
        this.whisperGroup.add(sp);
        wisps.push(sp);
      }

      this.whisperGroup.add(line, lineUpper);
      this.whisperPool.push({ line, positions, posAttr, mat, lineUpper, upperPositions, upperPosAttr, upperMat, wisps, wispMat });
    }

    for (let i = 0; i < this.whisperPool.length; i++) {
      const slot = this.whisperPool[i];
      const w = whispers[i];
      if (!w) {
        slot.line.visible = false;
        slot.lineUpper.visible = false;
        for (const sp of slot.wisps) sp.visible = false;
        continue;
      }
      const hex = getHypothesisHex(this.theme, w.power);
      const fade = Math.max(0.24, 1 - w.ageMs / Math.max(1, w.durationMs));
      this.tmpV0.set(w.fromX, 54, w.fromY);
      this.tmpV1.set((w.fromX + w.toX) / 2, 132 + Math.sin(this.timeSec * 3.8 + i) * 14, (w.fromY + w.toY) / 2);
      this.tmpV2.set(w.toX, 54, w.toY);

      for (let k = 0; k <= WHISPER_SEGMENTS; k++) {
        const u = k / WHISPER_SEGMENTS;
        const inv = 1 - u;
        const sway = Math.sin(u * Math.PI * 3 + this.timeSec * 4.5) * 9;
        const x = inv * inv * this.tmpV0.x + 2 * inv * u * this.tmpV1.x + u * u * this.tmpV2.x;
        const y = inv * inv * this.tmpV0.y + 2 * inv * u * this.tmpV1.y + u * u * this.tmpV2.y + sway;
        const z = inv * inv * this.tmpV0.z + 2 * inv * u * this.tmpV1.z + u * u * this.tmpV2.z;
        slot.posAttr.setXYZ(k, x, y, z);
        slot.upperPosAttr.setXYZ(k, x, y + 10 + Math.cos(u * Math.PI * 4 + this.timeSec * 5) * 6, z);
      }
      slot.posAttr.needsUpdate = true;
      slot.upperPosAttr.needsUpdate = true;
      slot.mat.color.set(hex);
      slot.mat.opacity = fade * 0.95;
      slot.upperMat.opacity = fade * 0.72;
      slot.wispMat.color.set(hex);
      slot.wispMat.opacity = fade * 0.85;
      slot.line.visible = true;
      slot.lineUpper.visible = true;

      for (let s = 0; s < slot.wisps.length; s++) {
        const t = ((w.ageMs / Math.max(1, w.durationMs)) + s * 0.22) % 1;
        const invT = 1 - t;
        const sp = slot.wisps[s];
        sp.position.set(
          invT * invT * this.tmpV0.x + 2 * invT * t * this.tmpV1.x + t * t * this.tmpV2.x,
          invT * invT * this.tmpV0.y + 2 * invT * t * this.tmpV1.y + t * t * this.tmpV2.y + Math.sin(t * Math.PI * 3 + this.timeSec * 4.5) * 9,
          invT * invT * this.tmpV0.z + 2 * invT * t * this.tmpV1.z + t * t * this.tmpV2.z,
        );
        sp.visible = true;
      }
    }
  }

  private syncRings(snapshot: WorldSnapshot): void {
    const rings = snapshot.acousticRings ?? [];
    while (this.ringPool.length < rings.length) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xf4dc98,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 6;
      this.ringGroup.add(mesh);
      this.ringPool.push({ mesh, mat });
    }
    for (let i = 0; i < this.ringPool.length; i++) {
      const slot = this.ringPool[i];
      const r = rings[i];
      if (!r) {
        slot.mesh.visible = false;
        continue;
      }
      slot.mesh.visible = true;
      slot.mesh.position.set(r.x, 3.45, r.y);
      slot.mesh.scale.set(r.radius, r.radius, 1);
      slot.mat.color.set(r.color);
      slot.mat.opacity = r.alpha * 0.72;
    }
  }

  private syncParticles(snapshot: WorldSnapshot, simDt: number): void {
    let idx = 0;
    for (const m of this.ambientMotes) {
      m.x += m.vx * simDt + Math.sin(this.timeSec * 1.4 + m.phase) * 7 * simDt;
      m.y += m.vy * simDt;
      m.z += m.vz * simDt;

      if (m.x > 1640) m.x = 60;
      if (m.z > 1060) m.z = 60;
      if (m.z < 60) m.z = 1040;
      if (m.kind === "leaf" && m.y < 4) {
        m.y = 175 + Math.random() * 40;
      } else if (m.kind === "smoke" && m.y > 240 && this.chimneyPositions.length > 0) {
        const ch = this.chimneyPositions[idx % this.chimneyPositions.length];
        m.x = ch.x + (Math.random() - 0.5) * 10;
        m.y = ch.y;
        m.z = ch.z + (Math.random() - 0.5) * 10;
      } else if (m.kind === "ember" && m.y > 180) {
        m.y = 8;
      }

      if (idx >= MAX_PARTICLES) break;
      this.particlePositions[idx * 3] = m.x;
      this.particlePositions[idx * 3 + 1] = m.y;
      this.particlePositions[idx * 3 + 2] = m.z;
      this.tmpColor.set(
        m.kind === "leaf" ? "#d94f2a" : m.kind === "smoke" ? "#9ab0cc" : "#ffbe48",
      );
      this.particleColors[idx * 3] = this.tmpColor.r;
      this.particleColors[idx * 3 + 1] = this.tmpColor.g;
      this.particleColors[idx * 3 + 2] = this.tmpColor.b;
      idx++;
    }

    for (const p of snapshot.particles ?? []) {
      if (idx >= MAX_PARTICLES) break;
      this.particlePositions[idx * 3] = p.x;
      this.particlePositions[idx * 3 + 1] = p.kind === "ink" ? 58 : 28;
      this.particlePositions[idx * 3 + 2] = p.y;
      this.tmpColor.set(p.color);
      this.particleColors[idx * 3] = this.tmpColor.r;
      this.particleColors[idx * 3 + 1] = this.tmpColor.g;
      this.particleColors[idx * 3 + 2] = this.tmpColor.b;
      idx++;
    }

    this.particleGeo.setDrawRange(0, idx);
    this.particleGeo.attributes.position.needsUpdate = true;
    this.particleGeo.attributes.color.needsUpdate = true;
  }

  private syncProps(props: MapPropState[]): void {
    const activeIds = new Set<string>();
    for (const p of props) {
      const rigId = `prop_${p.socketId}`;
      activeIds.add(rigId);
      const rig = this.getOrCreateCutoutRig(rigId, 64, 66, `prop_${p.propId.toLowerCase()}.png`);
      rig.root.visible = true;
      const shakeX = p.shakeTimer > 0 ? Math.sin(this.timeSec * 52) * 4 : 0;
      rig.root.position.set(p.x + shakeX, 0, p.y);
      rig.card.rotation.z = p.toppled ? 1.1 : 0;
      rig.card.position.y = p.toppled ? 14 : rig.baseH * 0.46;
      rig.material.opacity = p.toppled ? 0.58 : 1.0;
    }
    for (const [id, rig] of this.entityRigs.entries()) {
      if (id.startsWith("prop_") && !activeIds.has(id)) {
        rig.root.visible = false;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const g of this.ownedGeometries) g.dispose();
    this.ownedGeometries.clear();
    this.sceneGeometries.clear();

    for (const m of this.ownedMaterials) m.dispose();
    this.ownedMaterials.clear();
    this.sceneMaterials.clear();

    for (const t of this.ownedTextures) t.dispose();
    this.ownedTextures.clear();
    this.sceneTextures.clear();

    this.labelEntries.clear();
    this.fallbackTextures.clear();
    this.textures.clear();
    this.entityRigs.clear();
    this.coneMeshes.clear();
    this.sealVisuals.clear();
    this.hideoutVisuals.clear();
    this.hazardVisuals.clear();
    this.popupVisuals.clear();
    this.canalRipples = [];
    this.hunterCounterSlots = [];
    this.trackedHunterRigIds.clear();
    this.trackedHunterConeIds.clear();
    this.trackedHornLabelIds.clear();

    this.dirLight?.shadow.map?.dispose();
    this.camera.remove(this.cornerEaveGroup);
    this.scene.clear();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }

    if (this.vignetteEl) {
      this.vignetteEl.remove();
      this.vignetteEl = null;
    }

    this.container = null;
  }
}

export function createMedievalThreeRenderer(
  theme: ThemePack,
  callbacks?: RendererCallbacks,
): WorldRenderer {
  return new MedievalThreeRenderer(theme, callbacks);
}
