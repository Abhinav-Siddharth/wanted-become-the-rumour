import * as THREE from "three";
import type { MythHypothesis, PowerType, ThemePack } from "@wanted/shared";
import { evaluateWhipPanWeight } from "../../poster/cinematic.js";
import {
  SPRITE_MANIFEST_FILES,
  resolveThemeAssetUrl,
  type MapPropState,
  type RendererCallbacks,
  type SpriteManifestFile,
  type VillageMapData,
  type WorldRenderer,
  type WorldSnapshot,
} from "../../engine/types.js";
import {
  KUROKAWA_ROOFTOP_ZONES,
  KUROKAWA_SAKURA_TREES,
  KUROKAWA_TORII_GATES,
  getKurokawaRoofHeightAt,
} from "./rooftops.js";

const CAM_OFFSET_Y = 520;
const CAM_OFFSET_Z = 430;
const CARD_TILT_X = -0.34;
const MAX_PARTICLES = 380;
const AMBIENT_PETAL_COUNT = 56;
const AMBIENT_EMBER_COUNT = 28;

function lineScaleFromText(text: string): number {
  // Give multi-line wrapped barks slightly taller world height so font stays crisp.
  return text.length > 36 ? 34 : 21;
}

function hexToColor(hex: string, fallback = 0x131622): THREE.Color {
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
      return theme.palette.fire;
    case "FLIGHT":
      return theme.palette.flight;
    case "ARMOUR":
      return theme.palette.armour;
    case "INVISIBILITY":
      return theme.palette.invisibility;
    default:
      return theme.palette.parchment;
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
}

interface LabelSpriteEntry {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  text: string;
  accent: string;
  aspect: number;
}

interface KioskVisual {
  id: string;
  x: number;
  y: number;
  posterMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshBasicMaterial;
  pipMats: THREE.MeshBasicMaterial[];
  currentPosterKey: string;
}

interface ExitVisual {
  id: string;
  glowMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  baseColor: THREE.Color;
}

interface RackVisual {
  id: string;
  beaconMat: THREE.MeshBasicMaterial;
}

interface AmbientMote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  isPetal: boolean;
}

export class ThreeDioramaRenderer implements WorldRenderer {
  private theme: ThemePack;
  private callbacks: RendererCallbacks;

  private container: HTMLElement | null = null;
  private vignetteEl: HTMLDivElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-720, 720, 450, -450, 1, 3200);
  private dirLight: THREE.DirectionalLight | null = null;

  private staticGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private whisperGroup = new THREE.Group();
  private ringGroup = new THREE.Group();
  private burstGroup = new THREE.Group();
  private hintGroup = new THREE.Group();

  private viewW = 1440;
  private viewH = 900;
  private camX = 480;
  private camZ = 420;
  private camZoom = 1.08;
  private targetZoom = 1.08;
  private eavesdropActive = false;
  private timeSec = 0;
  private disposed = false;
  private readyFired = false;
  private mapBuilt = false;

  // Texture registry (manifest + procedural fallbacks)
  private textures = new Map<string, THREE.Texture>();
  private fallbackTextures = new Map<string, THREE.CanvasTexture>();
  private ownedTextures = new Set<THREE.Texture>();
  private ownedGeometries = new Set<THREE.BufferGeometry>();
  private ownedMaterials = new Set<THREE.Material>();

  // Shared unit geometries
  private unitPlane = new THREE.PlaneGeometry(1, 1);
  private shadowDiscGeo = new THREE.CircleGeometry(1, 20);
  private shadowTex: THREE.CanvasTexture | null = null;
  private particleTex: THREE.CanvasTexture | null = null;
  private ringGeo = new THREE.RingGeometry(0.84, 1.0, 36);

  // Entity pools
  private entityRigs = new Map<string, CutoutRig>();
  private coneMeshes = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; key: string }>();
  private labelEntries = new Map<string, LabelSpriteEntry>();
  private kioskVisuals: KioskVisual[] = [];
  private exitVisuals = new Map<string, ExitVisual>();
  private rackVisuals = new Map<string, RackVisual>();
  private bellGroup: THREE.Group | null = null;
  private lanternLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number; bulb: THREE.Mesh; swayGroup: THREE.Group }> = [];
  private lanternPostMap = new Map<string, THREE.Group>();

  // Pooled whisper lines & sliding orbs (fixed 21-vertex buffers for zero GC churn)
  private whisperPool: Array<{
    line: THREE.Line;
    positions: Float32Array;
    posAttr: THREE.BufferAttribute;
    mat: THREE.LineBasicMaterial;
    bead: THREE.Mesh;
    beadMat: THREE.MeshBasicMaterial;
  }> = [];

  // Pooled acoustic rings
  private ringPool: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];

  // Pooled power burst shapes
  private burstPool: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];

  // Particle system
  private particleGeo = new THREE.BufferGeometry();
  private particlePositions = new Float32Array(MAX_PARTICLES * 3);
  private particleColors = new Float32Array(MAX_PARTICLES * 3);
  private particlePoints: THREE.Points | null = null;
  private ambientMotes: AmbientMote[] = [];

  // Diegetic opening hints
  private openingHints: Array<{ entry: LabelSpriteEntry; baseX: number; baseY: number; baseZ: number; phase: number }> = [];
  private promptEntry: LabelSpriteEntry | null = null;

  // Manual poster cinematic fallback timer
  private manualCinematic: { power: PowerType; epithet: string; ageMs: number } | null = null;

  constructor(theme: ThemePack, callbacks: RendererCallbacks = {}) {
    this.theme = theme;
    this.callbacks = callbacks;
    this.ownedGeometries.add(this.unitPlane); this.ownedGeometries.add(this.shadowDiscGeo); this.ownedGeometries.add(this.ringGeo); this.ownedGeometries.add(this.particleGeo);
    this.initAmbientMotes();
  }

  private initAmbientMotes(): void {
    this.ambientMotes = [];
    for (let i = 0; i < AMBIENT_PETAL_COUNT + AMBIENT_EMBER_COUNT; i++) {
      const isPetal = i < AMBIENT_PETAL_COUNT;
      this.ambientMotes.push({
        x: 60 + Math.random() * 1560,
        y: isPetal ? 25 + Math.random() * 180 : 12 + Math.random() * 110,
        z: 60 + Math.random() * 980,
        vx: isPetal ? 14 + Math.random() * 16 : 6 + Math.random() * 10,
        vy: isPetal ? -(10 + Math.random() * 12) : 14 + Math.random() * 18,
        vz: isPetal ? 8 + Math.random() * 10 : (Math.random() - 0.5) * 6,
        phase: Math.random() * Math.PI * 2,
        isPetal,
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
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.inset = "0";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    // Lightweight CSS tilt-shift dusk vignette overlay (no heavy post-processing pass required)
    const vignette = document.createElement("div");
    vignette.style.position = "absolute";
    vignette.style.inset = "0";
    vignette.style.pointerEvents = "none";
    vignette.style.background = [
      "linear-gradient(180deg, rgba(19,22,34,0.42) 0%, rgba(19,22,34,0) 16%, rgba(19,22,34,0) 80%, rgba(19,22,34,0.48) 100%)",
      "radial-gradient(ellipse at 50% 48%, rgba(239,161,71,0.03) 0%, rgba(19,22,34,0) 56%, rgba(10,12,20,0.42) 100%)",
    ].join(", ");
    container.appendChild(vignette);
    this.vignetteEl = vignette;

    // Indigo twilight sky & atmospheric fog
    this.scene.background = hexToColor(this.theme.palette.bg, 0x131622);
    this.scene.fog = new THREE.FogExp2(this.theme.palette.fog, 0.00046);

    // Base lighting: cool indigo moonlight + warm cedar hemisphere bounce
    const hemi = new THREE.HemisphereLight(0x94ace0, 0x3b2c26, 1.08);
    this.scene.add(hemi);

    const moon = new THREE.DirectionalLight(0xc2d4ff, 1.55);
    moon.position.set(-280, 620, 290);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.near = 60;
    moon.shadow.camera.far = 2200;
    moon.shadow.camera.left = -980;
    moon.shadow.camera.right = 980;
    moon.shadow.camera.top = 740;
    moon.shadow.camera.bottom = -740;
    moon.shadow.bias = -0.0008;
    moon.shadow.normalBias = 0.04;
    moon.target.position.set(840, 0, 560);
    this.scene.add(moon);
    this.scene.add(moon.target);
    this.dirLight = moon;

    // Subtle warm festival fill from below-right to preserve Edo parchment warmth
    const fill = new THREE.DirectionalLight(0xefa147, 0.42);
    fill.position.set(1400, 260, 1000);
    this.scene.add(fill);

    // Helper textures
    this.shadowTex = this.createRadialDiscTexture("rgba(10, 12, 22, 0.62)", "rgba(10, 12, 22, 0)");
    this.particleTex = this.createRadialDiscTexture("rgba(255, 255, 255, 1)", "rgba(255, 255, 255, 0)");

    this.scene.add(
      this.staticGroup,
      this.ringGroup,
      this.burstGroup,
      this.dynamicGroup,
      this.whisperGroup,
      this.hintGroup,
    );

    // Initialize pooled particle mesh
    this.particleGeo.setAttribute("position", new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleGeo.setAttribute("color", new THREE.BufferAttribute(this.particleColors, 3));
    const pMat = new THREE.PointsMaterial({
      size: 11,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      map: this.particleTex,
      blending: THREE.NormalBlending,
    });
    this.ownedMaterials.add(pMat);
    this.particlePoints = new THREE.Points(this.particleGeo, pMat);
    this.particlePoints.frustumCulled = false;
    this.particlePoints.renderOrder = 32;
    this.scene.add(this.particlePoints);

    // Load manifest sprite textures asynchronously
    this.loadManifestTextures();
    this.updateCameraProjection();

    if (!this.readyFired) {
      this.readyFired = true;
      this.callbacks.onReady?.();
    }
  }

  private createRadialDiscTexture(innerColor: string, outerColor: string): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      grad.addColorStop(0, innerColor);
      grad.addColorStop(0.55, innerColor);
      grad.addColorStop(1, outerColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.ownedTextures.add(tex);
    return tex;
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
          this.ownedTextures.add(tex);

          if (file === "tile_ground.png") {
            this.applyGroundTileTexture(tex);
          } else if (file === "tile_wall.png") {
            this.applyWallTileTexture(tex);
          }
        },
        undefined,
        () => {
          // Missing or blocked asset falls back gracefully to woodblock stand-in texture
        },
      );
    }
  }

  private groundMeshMat: THREE.MeshStandardMaterial | null = null;
  private wallTileMats: THREE.MeshStandardMaterial[] = [];

  private applyGroundTileTexture(tex: THREE.Texture): void {
    if (!this.groundMeshMat) return;
    const cloned = tex.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.repeat.set(9, 6);
    cloned.needsUpdate = true;
    cloned.colorSpace = THREE.SRGBColorSpace;
    this.ownedTextures.add(cloned);
    this.groundMeshMat.map = cloned;
    this.groundMeshMat.color.set("#c8d2e8");
    this.groundMeshMat.needsUpdate = true;
  }

  private applyWallTileTexture(tex: THREE.Texture): void {
    for (const mat of this.wallTileMats) {
      const cloned = tex.clone();
      cloned.wrapS = THREE.RepeatWrapping;
      cloned.wrapT = THREE.RepeatWrapping;
      cloned.repeat.set(2, 1);
      cloned.needsUpdate = true;
      cloned.colorSpace = THREE.SRGBColorSpace;
      this.ownedTextures.add(cloned);
      mat.map = cloned;
      mat.needsUpdate = true;
    }
  }

  private createFallbackGroundTexture(map: VillageMapData): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 1680;
    canvas.height = 1120;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#181d2c";
      ctx.fillRect(0, 0, 1680, 1120);

      // District indigo/cedar stone washes
      const districtTints: Record<string, string> = {
        courtyard: "#22293e",
        square: "#1b2133",
        market: "#242236",
        forge: "#261f2b",
        gate: "#1d2538",
      };
      for (const d of map.districts) {
        ctx.fillStyle = districtTints[d.id] ?? "#1f2438";
        ctx.fillRect(d.x, d.y, d.w, d.h);
      }

      // Indigo-slate stone paving slabs
      for (let y = 60; y < 1060; y += 44) {
        for (let x = 60; x < 1620; x += 58) {
          const jitter = ((x * 13 + y * 29) % 17) - 8;
          ctx.fillStyle = (x + y) % 88 === 0 ? "rgba(48, 59, 88, 0.36)" : "rgba(28, 35, 56, 0.42)";
          ctx.fillRect(x + 2, y + 2, 54 + jitter * 0.25, 39);
          ctx.strokeStyle = "rgba(10, 12, 20, 0.5)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 2, y + 2, 54, 39);
        }
      }

      // Warm festival procession boardwalk paths linking districts
      ctx.fillStyle = "rgba(74, 48, 36, 0.46)";
      ctx.fillRect(360, 290, 1160, 74); // main east-west torii lane
      ctx.fillRect(460, 80, 84, 920); // north-south pagoda lane
      ctx.fillRect(1140, 260, 120, 620); // gate-to-forge lane

      // Woodblock vermilion wave border around opening courtyard
      ctx.strokeStyle = "rgba(214, 69, 58, 0.34)";
      ctx.lineWidth = 4;
      ctx.strokeRect(86, 86, 720, 484);

      // Subtle Edo wave rings under shrine courtyard bell
      ctx.strokeStyle = "rgba(240, 230, 208, 0.14)";
      ctx.lineWidth = 2;
      for (let r = 38; r <= 114; r += 26) {
        ctx.beginPath();
        ctx.arc(map.bell.x, map.bell.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Subtle washi grain speckles
      for (let i = 0; i < 650; i++) {
        const px = (i * 197) % 1680;
        const py = (i * 313) % 1120;
        ctx.fillStyle = i % 3 === 0 ? "rgba(240, 230, 208, 0.05)" : "rgba(12, 14, 24, 0.12)";
        ctx.fillRect(px, py, 3, 2);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.ownedTextures.add(tex);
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

      // Cream washi cutout card border silhouette
      const drawPaperBack = (cx: number, cy: number, rx: number, ry: number) => {
        ctx.fillStyle = "#f0e6d0";
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx + 5, ry + 5, 0, 0, Math.PI * 2);
        ctx.fill();
      };

      if (key.startsWith("protagonist_")) {
        const powerColor =
          key === "protagonist_fire_breath.png"
            ? "#efa147"
            : key === "protagonist_flight.png"
              ? "#5ab3c7"
              : key === "protagonist_armour.png"
                ? "#b89f6d"
                : key === "protagonist_invisibility.png"
                  ? "#8e7cc3"
                  : "#d6453a";
        drawPaperBack(80, 96, 36, 48);
        // Flowing red paper-talisman scarf
        ctx.fillStyle = powerColor;
        ctx.strokeStyle = "#131622";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(64, 108);
        ctx.lineTo(28, 128);
        ctx.lineTo(36, 146);
        ctx.lineTo(76, 122);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Soot body
        ctx.fillStyle = key === "protagonist_invisibility.png" ? "#2d334c" : "#181922";
        ctx.beginPath();
        ctx.ellipse(82, 104, 30, 38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Curved horns / ears
        ctx.fillStyle = powerColor;
        ctx.beginPath();
        ctx.moveTo(62, 72);
        ctx.lineTo(50, 38);
        ctx.lineTo(74, 66);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(96, 72);
        ctx.lineTo(114, 38);
        ctx.lineTo(86, 66);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing golden eyes
        ctx.fillStyle = "#f9d66d";
        ctx.beginPath();
        ctx.ellipse(72, 92, 6, 8, -0.1, 0, Math.PI * 2);
        ctx.ellipse(92, 92, 6, 8, 0.1, 0, Math.PI * 2);
        ctx.fill();

        // Paper talisman charm on brow
        ctx.fillStyle = "#f0e6d0";
        ctx.fillRect(77, 66, 12, 18);
        ctx.strokeStyle = "#d6453a";
        ctx.lineWidth = 2;
        ctx.strokeRect(77, 66, 12, 18);
      } else if (key.startsWith("npc_")) {
        const isHunter = key === "npc_hunter.png";
        const robeMap: Record<string, string> = {
          "npc_baker.png": "#dcd1bb",
          "npc_child.png": "#d6453a",
          "npc_guard.png": "#344668",
          "npc_merchant.png": "#7a4468",
          "npc_blacksmith.png": "#3c3b46",
          "npc_innkeeper.png": "#3d6a6c",
          "npc_hunter.png": "#231924",
        };
        const robe = robeMap[key] ?? "#4a536b";
        drawPaperBack(80, 96, isHunter ? 36 : 28, isHunter ? 58 : 50);

        // Kimono/cloak body
        ctx.fillStyle = robe;
        ctx.strokeStyle = "#131622";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(52, 152);
        ctx.lineTo(62, 74);
        ctx.lineTo(98, 74);
        ctx.lineTo(108, 152);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Sash / obi
        ctx.fillStyle = isHunter ? "#d6453a" : "#efa147";
        ctx.fillRect(58, 108, 44, 12);
        ctx.strokeRect(58, 108, 44, 12);

        // Head
        ctx.fillStyle = "#ead3b2";
        ctx.beginPath();
        ctx.arc(80, 56, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Hat / hair
        ctx.fillStyle = isHunter ? "#18141c" : "#1c1c28";
        if (isHunter || key === "npc_guard.png") {
          ctx.beginPath();
          ctx.moveTo(42, 48);
          ctx.lineTo(80, 22);
          ctx.lineTo(118, 48);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(80, 48, 18, Math.PI, 0);
          ctx.fill();
        }

        // Hunter lantern orb
        if (isHunter) {
          ctx.fillStyle = "#efa147";
          ctx.beginPath();
          ctx.arc(114, 108, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // Props (lanterns, sacks, brazier, crate, etc.)
        const propColor = key.includes("lantern") || key.includes("firework")
          ? "#d6453a"
          : key.includes("flour")
            ? "#f0e6d0"
            : key.includes("anvil") || key.includes("barrel")
              ? "#6b7385"
              : key.includes("awning")
                ? "#4c6b9a"
                : "#8c5c3e";
        drawPaperBack(80, 108, 36, 36);
        ctx.fillStyle = propColor;
        ctx.strokeStyle = "#131622";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(48, 72, 64, 72, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#efa147";
        ctx.fillRect(62, 92, 36, 12);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.fallbackTextures.set(key, tex);
    this.ownedTextures.add(tex);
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
      ctx.fillStyle = "#f0e6d0";
      ctx.fillRect(0, 0, 160, 220);
      ctx.strokeStyle = "#131622";
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, 140, 200);
      ctx.strokeStyle = "#d6453a";
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, 120, 180);

      // Sun/moon disc
      ctx.fillStyle = power ? getHypothesisHex(this.theme, power) : "#d6453a";
      ctx.beginPath();
      ctx.arc(80, 96, 42, 0, Math.PI * 2);
      ctx.fill();

      // Spirit silhouette
      ctx.fillStyle = "#131622";
      ctx.beginPath();
      ctx.ellipse(80, 118, 26, 38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#efa147";
      ctx.beginPath();
      ctx.arc(71, 108, 4, 0, Math.PI * 2);
      ctx.arc(89, 108, 4, 0, Math.PI * 2);
      ctx.fill();

      // Vermilion hanko seal square
      ctx.fillStyle = "#d6453a";
      ctx.fillRect(104, 164, 24, 24);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.fallbackTextures.set(cacheKey, tex);
    this.ownedTextures.add(tex);
    return tex;
  }

  private buildStaticMap(map: VillageMapData): void {
    this.mapBuilt = true;
    this.kioskVisuals = [];
    this.exitVisuals.clear();
    this.rackVisuals.clear();
    this.lanternLights = [];
    this.lanternPostMap.clear();
    this.openingHints = [];

    // 1. Diorama wooden tabletop plinth & skirt
    const plinthGeo = new THREE.BoxGeometry(map.width + 110, 48, map.height + 110);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x0e111b,
      roughness: 0.9,
      metalness: 0.08,
    });
    this.ownedGeometries.add(plinthGeo);
    this.ownedMaterials.add(plinthMat);
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(map.width / 2, -26, map.height / 2);
    plinth.receiveShadow = true;
    this.staticGroup.add(plinth);

    // Subtle vermilion inlay trim frame strictly BELOW y=0 so the stone ground never gets occluded!
    const trimGeo = new THREE.BoxGeometry(map.width + 24, 6, map.height + 24);
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x9e322a,
      roughness: 0.72,
      metalness: 0.15,
    });
    this.ownedGeometries.add(trimGeo);
    this.ownedMaterials.add(trimMat);
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.set(map.width / 2, -4.2, map.height / 2);
    this.staticGroup.add(trim);

    // 2. Ground plane (hot-swaps to tile_ground.png if manifest loads it)
    const groundGeo = new THREE.PlaneGeometry(map.width, map.height);
    const groundTex = this.textures.get("tile_ground.png") ?? this.createFallbackGroundTexture(map);
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.88,
      metalness: 0.04,
      color: this.textures.has("tile_ground.png") ? 0xc8d2e8 : 0xffffff,
    });
    if (this.textures.has("tile_ground.png")) {
      const rep = groundTex.clone();
      rep.wrapS = THREE.RepeatWrapping;
      rep.wrapT = THREE.RepeatWrapping;
      rep.repeat.set(9, 6);
      rep.needsUpdate = true;
      this.ownedTextures.add(rep);
      groundMat.map = rep;
    }
    this.groundMeshMat = groundMat;
    this.ownedGeometries.add(groundGeo);
    this.ownedMaterials.add(groundMat);
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(map.width / 2, 0, map.height / 2);
    ground.receiveShadow = true;
    this.staticGroup.add(ground);

    // 3. Walls, cedar shoji screens & low parapets
    const shojiMat = new THREE.MeshStandardMaterial({
      color: 0xf0e6d0,
      emissive: 0xefa147,
      emissiveIntensity: 0.72,
      roughness: 0.75,
    });
    const darkBeamMat = new THREE.MeshStandardMaterial({
      color: 0x16141a,
      roughness: 0.82,
      metalness: 0.08,
    });
    const stoneWallMat = new THREE.MeshStandardMaterial({
      color: 0x262d42,
      roughness: 0.9,
      metalness: 0.05,
    });
    const cartMat = new THREE.MeshStandardMaterial({
      color: 0x9c7b4a,
      roughness: 0.92,
    });
    this.wallTileMats.push(stoneWallMat);
    this.ownedMaterials.add(shojiMat); this.ownedMaterials.add(darkBeamMat); this.ownedMaterials.add(stoneWallMat); this.ownedMaterials.add(cartMat);

    for (const wall of map.walls) {
      const isLow = wall.kind === "low_hedge" || wall.kind === "cart";
      const h = wall.kind === "cart" ? 26 : wall.kind === "low_hedge" ? 22 : wall.kind === "timber" ? 48 : wall.kind === "roof" ? 42 : 44;
      const geo = new THREE.BoxGeometry(wall.w, h, wall.h);
      this.ownedGeometries.add(geo);
      const mat = wall.kind === "cart" ? cartMat : wall.kind === "timber" ? darkBeamMat : stoneWallMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(wall.x + wall.w / 2, h / 2, wall.y + wall.h / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.staticGroup.add(mesh);

      // Glowing shoji paper window panels on timber/house facades facing the camera (+Z)
      if (!isLow && (wall.kind === "timber" || wall.kind === "roof") && wall.w >= 80) {
        const panelCount = Math.max(1, Math.floor((wall.w - 28) / 48));
        for (let i = 0; i < panelCount; i++) {
          const pw = Math.min(34, (wall.w - 28) / panelCount - 8);
          const pGeo = new THREE.PlaneGeometry(pw, Math.min(22, h - 14));
          this.ownedGeometries.add(pGeo);
          const px = wall.x + 18 + (i + 0.5) * ((wall.w - 36) / panelCount);
          const panel = new THREE.Mesh(pGeo, shojiMat);
          panel.position.set(px, h * 0.48, wall.y + wall.h + 0.6);
          this.staticGroup.add(panel);
        }
      }
    }

    // 4. Two-tier Edo tiled rooftops with upturned eaves (single source of truth!)
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0x2a3552,
      roughness: 0.7,
      metalness: 0.16,
    });
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0xf0e6d0,
      roughness: 0.65,
      metalness: 0.1,
    });
    const eaveTrimMat = new THREE.MeshStandardMaterial({
      color: 0xc23c32,
      roughness: 0.62,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x2b1d1c,
      roughness: 0.85,
    });
    this.ownedMaterials.add(tileMat); this.ownedMaterials.add(ridgeMat); this.ownedMaterials.add(eaveTrimMat); this.ownedMaterials.add(pillarMat);

    for (const roof of KUROKAWA_ROOFTOP_ZONES) {
      const group = new THREE.Group();
      const cx = roof.x + roof.w / 2;
      const cz = roof.y + roof.h / 2;

      // Raised roof slab deck
      const deckGeo = new THREE.BoxGeometry(roof.w, 8, roof.h);
      this.ownedGeometries.add(deckGeo);
      const deck = new THREE.Mesh(deckGeo, tileMat);
      deck.position.set(cx, roof.elevation - 4, cz);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      // Vermilion fascia underside border
      const fasciaGeo = new THREE.BoxGeometry(roof.w - 6, 4, roof.h - 6);
      this.ownedGeometries.add(fasciaGeo);
      const fascia = new THREE.Mesh(fasciaGeo, eaveTrimMat);
      fascia.position.set(cx, roof.elevation - 9.5, cz);
      group.add(fascia);

      // Crisp pale ridge spine beam along longest axis (classic ukiyo-e roof silhouette)
      const isWide = roof.w >= roof.h;
      if (roof.style === "gable") {
        const ridgeGeo = isWide
          ? new THREE.BoxGeometry(roof.w + 10, 10, 12)
          : new THREE.BoxGeometry(12, 10, roof.h + 10);
        this.ownedGeometries.add(ridgeGeo);
        const ridge = new THREE.Mesh(ridgeGeo, ridgeMat);
        ridge.position.set(cx, roof.elevation + 5, cz);
        ridge.castShadow = true;
        group.add(ridge);

        // Gently sloped lower tier skirt planes for authentic curved kawara silhouette
        const hipGeo = new THREE.BoxGeometry(roof.w - 16, 6, roof.h - 16);
        this.ownedGeometries.add(hipGeo);
        const hip = new THREE.Mesh(hipGeo, tileMat);
        hip.position.set(cx, roof.elevation + 1.5, cz);
        group.add(hip);
      } else {
        // Subtle veranda rail markers so tier-1 elevated walkway reads clearly
        const railGeo = isWide
          ? new THREE.BoxGeometry(roof.w - 8, 5, 3)
          : new THREE.BoxGeometry(3, 5, roof.h - 8);
        this.ownedGeometries.add(railGeo);
        const railA = new THREE.Mesh(railGeo, eaveTrimMat);
        const railB = new THREE.Mesh(railGeo, eaveTrimMat);
        if (isWide) {
          railA.position.set(cx, roof.elevation + 2.5, roof.y + 3);
          railB.position.set(cx, roof.elevation + 2.5, roof.y + roof.h - 3);
        } else {
          railA.position.set(roof.x + 3, roof.elevation + 2.5, cz);
          railB.position.set(roof.x + roof.w - 3, roof.elevation + 2.5, cz);
        }
        group.add(railA, railB);

        // Support stilts for the open courtyard festival catwalk
        if (roof.id === "courtyard_catwalk") {
          const legGeo = new THREE.CylinderGeometry(4, 4.5, roof.elevation, 8);
          this.ownedGeometries.add(legGeo);
          const corners = [
            [roof.x + 12, roof.y + 10],
            [roof.x + roof.w - 12, roof.y + 10],
            [roof.x + 12, roof.y + roof.h - 10],
            [roof.x + roof.w - 12, roof.y + roof.h - 10],
          ];
          for (const [lx, lz] of corners) {
            const leg = new THREE.Mesh(legGeo, pillarMat);
            leg.position.set(lx, roof.elevation / 2, lz);
            leg.castShadow = true;
            group.add(leg);
          }
        }
      }

      // Upturned corner eave tips
      const tipGeo = new THREE.BoxGeometry(10, 4, 10);
      this.ownedGeometries.add(tipGeo);
      const tips = [
        [roof.x - 1, roof.y - 1],
        [roof.x + roof.w + 1, roof.y - 1],
        [roof.x - 1, roof.y + roof.h + 1],
        [roof.x + roof.w + 1, roof.y + roof.h + 1],
      ];
      for (const [tx, tz] of tips) {
        const tip = new THREE.Mesh(tipGeo, ridgeMat);
        tip.position.set(tx, roof.elevation + 2.5, tz);
        tip.rotation.z = tx < cx ? 0.35 : -0.35;
        group.add(tip);
      }

      this.staticGroup.add(group);
    }

    // 5. Iconic Vermilion Torii Gates
    const vermilionMat = new THREE.MeshStandardMaterial({
      color: 0xd6453a,
      emissive: 0x5c1410,
      emissiveIntensity: 0.25,
      roughness: 0.56,
      metalness: 0.08,
    });
    const shideMat = new THREE.MeshBasicMaterial({ color: 0xf0e6d0, side: THREE.DoubleSide });
    this.ownedMaterials.add(vermilionMat); this.ownedMaterials.add(shideMat);

    for (const gate of KUROKAWA_TORII_GATES) {
      const g = new THREE.Group();
      g.position.set(gate.x, 0, gate.y);
      g.rotation.y = gate.rotationY;

      const postGeo = new THREE.CylinderGeometry(6.5, 8, gate.height, 10);
      const baseGeo = new THREE.CylinderGeometry(9.5, 11, 16, 10);
      const nukiGeo = new THREE.BoxGeometry(gate.span + 18, 9, 9);
      const kasagiGeo = new THREE.BoxGeometry(gate.span + 44, 12, 16);
      const capGeo = new THREE.BoxGeometry(gate.span + 50, 5, 18);
      const plaqueGeo = new THREE.BoxGeometry(16, 22, 6);
      this.ownedGeometries.add(postGeo); this.ownedGeometries.add(baseGeo); this.ownedGeometries.add(nukiGeo); this.ownedGeometries.add(kasagiGeo); this.ownedGeometries.add(capGeo); this.ownedGeometries.add(plaqueGeo);

      for (const side of [-1, 1]) {
        const px = side * (gate.span * 0.42);
        const post = new THREE.Mesh(postGeo, vermilionMat);
        post.position.set(px, gate.height / 2, 0);
        post.castShadow = true;
        g.add(post);

        const base = new THREE.Mesh(baseGeo, darkBeamMat);
        base.position.set(px, 8, 0);
        g.add(base);
      }

      const nuki = new THREE.Mesh(nukiGeo, vermilionMat);
      nuki.position.set(0, gate.height * 0.78, 0);
      nuki.castShadow = true;
      g.add(nuki);

      const kasagi = new THREE.Mesh(kasagiGeo, vermilionMat);
      kasagi.position.set(0, gate.height + 2, 0);
      kasagi.castShadow = true;
      g.add(kasagi);

      const cap = new THREE.Mesh(capGeo, darkBeamMat);
      cap.position.set(0, gate.height + 9, 0);
      g.add(cap);

      const plaque = new THREE.Mesh(plaqueGeo, darkBeamMat);
      plaque.position.set(0, gate.height * 0.89, 1);
      g.add(plaque);

      // Hanging folded white paper shide zigzags
      const shideGeo = new THREE.PlaneGeometry(6, 12);
      this.ownedGeometries.add(shideGeo);
      for (let i = -2; i <= 2; i++) {
        if (i === 0) continue;
        const shide = new THREE.Mesh(shideGeo, shideMat);
        shide.position.set(i * (gate.span * 0.16), gate.height * 0.7, 5.5);
        g.add(shide);
      }

      this.staticGroup.add(g);
    }

    // 6. Paper-cutout Sakura Festival Trees (layered flat blossom fans + hanging lantern!)
    const sakuraLightMat = new THREE.MeshStandardMaterial({
      color: 0xf6b8c7,
      emissive: 0x61283a,
      emissiveIntensity: 0.35,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const sakuraDeepMat = new THREE.MeshStandardMaterial({
      color: 0xd97392,
      emissive: 0x421928,
      emissiveIntensity: 0.28,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const sakuraRimMat = new THREE.MeshBasicMaterial({ color: 0xf0e6d0, side: THREE.DoubleSide });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2b1c20, roughness: 0.92 });
    const charmBulbMat = new THREE.MeshBasicMaterial({ color: 0xffbe66 });
    this.ownedMaterials.add(sakuraLightMat); this.ownedMaterials.add(sakuraDeepMat); this.ownedMaterials.add(sakuraRimMat); this.ownedMaterials.add(trunkMat); this.ownedMaterials.add(charmBulbMat);

    const sakuraTex = this.createRadialDiscTexture("rgba(248, 192, 206, 0.98)", "rgba(218, 118, 148, 0)");

    for (const tree of KUROKAWA_SAKURA_TREES) {
      const g = new THREE.Group();
      g.position.set(tree.x, 0, tree.y);
      const s = tree.scale;

      const tGeo = new THREE.CylinderGeometry(5 * s, 9 * s, 72 * s, 7);
      const limbGeo = new THREE.CylinderGeometry(2.5 * s, 4 * s, 38 * s, 6);
      const haloGeo = new THREE.PlaneGeometry(88 * s, 68 * s);
      const bGeo = new THREE.SphereGeometry(5.5 * s, 8, 8);
      const discGeo = new THREE.CircleGeometry(30 * s, 14);
      this.ownedGeometries.add(tGeo); this.ownedGeometries.add(limbGeo); this.ownedGeometries.add(haloGeo); this.ownedGeometries.add(bGeo); this.ownedGeometries.add(discGeo);

      const trunk = new THREE.Mesh(tGeo, trunkMat);
      trunk.position.set(0, 36 * s, 0);
      trunk.castShadow = true;
      g.add(trunk);

      const limb = new THREE.Mesh(limbGeo, trunkMat);
      limb.position.set(16 * s, 56 * s, 4 * s);
      limb.rotation.z = -0.82;
      g.add(limb);

      // Layered flat paper-cutout blossom clouds angled toward camera with cream washi backing
      const puffs: Array<[number, number, number, number, THREE.Material]> = [
        [-14 * s, 74 * s, -4 * s, 1.05, sakuraDeepMat],
        [18 * s, 68 * s, 5 * s, 0.92, sakuraLightMat],
        [-2 * s, 88 * s, 2 * s, 1.15, sakuraLightMat],
        [-24 * s, 66 * s, 8 * s, 0.78, sakuraDeepMat],
      ];
      for (const [px, py, pz, ps, pMat] of puffs) {
        const rim = new THREE.Mesh(discGeo, sakuraRimMat);
        rim.scale.set(ps * 1.12, ps * 0.78, 1);
        rim.position.set(px, py, pz - 1.2);
        rim.rotation.x = CARD_TILT_X;
        g.add(rim);

        const cloud = new THREE.Mesh(discGeo, pMat);
        cloud.scale.set(ps * 1.04, ps * 0.71, 1);
        cloud.position.set(px, py, pz);
        cloud.rotation.x = CARD_TILT_X;
        cloud.castShadow = true;
        g.add(cloud);
      }

      // Soft blossom crown sheen
      const hazeMat = new THREE.MeshBasicMaterial({ map: sakuraTex, transparent: true, opacity: 0.28, depthWrite: false });
      this.ownedMaterials.add(hazeMat);
      const haze = new THREE.Mesh(haloGeo, hazeMat);
      haze.position.set(0, 76 * s, 12 * s);
      haze.rotation.x = CARD_TILT_X;
      g.add(haze);

      // Tiny hanging festival lantern under the bough
      const lantern = new THREE.Mesh(bGeo, charmBulbMat);
      lantern.scale.set(0.9, 1.25, 0.9);
      lantern.position.set(28 * s, 54 * s, 8 * s);
      g.add(lantern);

      this.staticGroup.add(g);
    }

    // 7. Chochin Paper Lantern Posts + PointLights (4 warm shoji-amber hero lights for smooth WebGL + clean indigo cobbles)
    const poleGeo = new THREE.CylinderGeometry(2.5, 3.2, 66, 6);
    const bulbGeo = new THREE.CylinderGeometry(7.5, 7.5, 16, 10);
    const glowDiscGeo = new THREE.PlaneGeometry(118, 118);
    const lampHaloTex = this.createRadialDiscTexture("rgba(255, 210, 126, 0.42)", "rgba(239, 161, 71, 0)");
    this.ownedGeometries.add(poleGeo); this.ownedGeometries.add(bulbGeo); this.ownedGeometries.add(glowDiscGeo);

    const rankedLanterns = [...map.lanterns].sort((a, b) => b.intensity - a.intensity);
    const litIds = new Set(rankedLanterns.slice(0, 4).map((l) => l.id));

    for (const lamp of map.lanterns) {
      const post = new THREE.Group();
      post.position.set(lamp.x, 0, lamp.y);

      const pole = new THREE.Mesh(poleGeo, darkBeamMat);
      pole.position.set(0, 33, 0);
      pole.castShadow = true;
      post.add(pole);

      const swayGroup = new THREE.Group();
      swayGroup.position.set(0, 62, 10);

      const isVermilion = lamp.phase > 3.2;
      const bulbMat = new THREE.MeshBasicMaterial({
        color: isVermilion ? 0xe8644a : 0xffbe66,
      });
      this.ownedMaterials.add(bulbMat);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(0, -10, 0);
      swayGroup.add(bulb);
      post.add(swayGroup);

      // Zero-cost radial floor lightpool disc under every lantern so the courtyard glows warmly
      const poolMat = new THREE.MeshBasicMaterial({
        map: lampHaloTex,
        transparent: true,
        opacity: isVermilion ? 0.34 : 0.48,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.ownedMaterials.add(poolMat);
      const pool = new THREE.Mesh(glowDiscGeo, poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(0, 1.2, 0);
      post.add(pool);

      if (litIds.has(lamp.id)) {
        const pt = new THREE.PointLight(0xefa147, lamp.intensity * 130, lamp.radius * 1.9, 1.5);
        pt.position.set(0, 62, 10);
        pt.castShadow = false;
        post.add(pt);
        this.lanternLights.push({
          light: pt,
          baseIntensity: lamp.intensity * 130,
          phase: lamp.phase,
          bulb,
          swayGroup,
        });
      }

      this.lanternPostMap.set(lamp.id, post);
      this.staticGroup.add(post);
    }

    // String lantern garlands between key courtyard poles
    const garlandPairs: Array<[number, number, number, number]> = [
      [255, 215, 492, 398],
      [492, 398, 642, 316],
      [642, 316, 830, 342],
      [255, 690, 490, 790],
    ];
    const cordMat = new THREE.LineBasicMaterial({ color: 0x2f2529 });
    this.ownedMaterials.add(cordMat);
    for (const [x1, z1, x2, z2] of garlandPairs) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(x1, 64, z1),
        new THREE.Vector3((x1 + x2) / 2, 46, (z1 + z2) / 2),
        new THREE.Vector3(x2, 64, z2),
      );
      const gGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(16));
      this.ownedGeometries.add(gGeo);
      const line = new THREE.Line(gGeo, cordMat);
      this.staticGroup.add(line);

      // Tiny glowing beads hanging along garland cord
      for (const t of [0.25, 0.5, 0.75]) {
        const pt = curve.getPoint(t);
        const beadMat = new THREE.MeshBasicMaterial({ color: t === 0.5 ? 0xd6453a : 0xefa147 });
        this.ownedMaterials.add(beadMat);
        const bead = new THREE.Mesh(this.shadowDiscGeo, beadMat);
        bead.scale.set(5.5, 7, 1);
        bead.rotation.x = CARD_TILT_X;
        bead.position.set(pt.x, pt.y - 4, pt.z);
        this.staticGroup.add(bead);
      }
    }

    // 8. Courtyard Shrine Bell
    const bellStand = new THREE.Group();
    bellStand.position.set(map.bell.x, 0, map.bell.y);
    const bellBodyGeo = new THREE.CylinderGeometry(8, 12, 20, 12);
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xb89f6d, roughness: 0.42, metalness: 0.65 });
    this.ownedGeometries.add(bellBodyGeo);
    this.ownedMaterials.add(bronzeMat);
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(5, 48, 5), darkBeamMat);
    frameL.position.set(-14, 24, 0);
    const frameR = new THREE.Mesh(new THREE.BoxGeometry(5, 48, 5), darkBeamMat);
    frameR.position.set(14, 24, 0);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(36, 6, 8), vermilionMat);
    cross.position.set(0, 48, 0);
    this.ownedGeometries.add(frameL.geometry); this.ownedGeometries.add(frameR.geometry); this.ownedGeometries.add(cross.geometry);
    const bellMesh = new THREE.Mesh(bellBodyGeo, bronzeMat);
    bellMesh.position.set(0, 28, 0);
    bellMesh.castShadow = true;
    bellStand.add(frameL, frameR, cross, bellMesh);
    this.bellGroup = bellStand;
    this.staticGroup.add(bellStand);

    // 9. Wanted Poster Kiosks (with miniature poster plane & 4 live belief pip lights)
    for (const kiosk of map.kiosks) {
      const kGroup = new THREE.Group();
      kGroup.position.set(kiosk.x, 0, kiosk.y);

      const boardGeo = new THREE.BoxGeometry(44, 56, 7);
      const roofGeo = new THREE.BoxGeometry(58, 8, 22);
      const posterGeo = new THREE.PlaneGeometry(34, 46);
      const glowGeo = new THREE.RingGeometry(24, 34, 28);
      const pipGeo = new THREE.SphereGeometry(3.4, 8, 8);
      this.ownedGeometries.add(boardGeo); this.ownedGeometries.add(roofGeo); this.ownedGeometries.add(posterGeo); this.ownedGeometries.add(glowGeo); this.ownedGeometries.add(pipGeo);

      const board = new THREE.Mesh(boardGeo, darkBeamMat);
      board.position.set(0, 28, 0);
      board.castShadow = true;
      kGroup.add(board);

      const kRoof = new THREE.Mesh(roofGeo, eaveTrimMat);
      kRoof.position.set(0, 58, 0);
      kRoof.castShadow = true;
      kGroup.add(kRoof);

      const posterMat = new THREE.MeshStandardMaterial({
        map: this.textures.get("poster_base.png") ?? this.createFallbackPosterTexture(null),
        emissive: 0x3b2c1a,
        emissiveIntensity: 0.45,
        roughness: 0.7,
      });
      this.ownedMaterials.add(posterMat);
      const posterPlane = new THREE.Mesh(posterGeo, posterMat);
      posterPlane.position.set(0, 29, 4.1);
      kGroup.add(posterPlane);

      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xefa147,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
      });
      this.ownedMaterials.add(glowMat);
      const glowRing = new THREE.Mesh(glowGeo, glowMat);
      glowRing.rotation.x = -Math.PI / 2;
      glowRing.position.set(0, 1.8, 0);
      kGroup.add(glowRing);

      const pipMats: THREE.MeshBasicMaterial[] = [];
      for (let i = 0; i < 3; i++) {
        const pMat = new THREE.MeshBasicMaterial({ color: 0x2a2f42 });
        this.ownedMaterials.add(pMat);
        const pip = new THREE.Mesh(pipGeo, pMat);
        pip.position.set(-12 + i * 12, 65, 5);
        kGroup.add(pip);
        pipMats.push(pMat);
      }

      this.kioskVisuals.push({
        id: kiosk.id,
        x: kiosk.x,
        y: kiosk.y,
        posterMat,
        glowMat,
        pipMats,
        currentPosterKey: this.textures.has("poster_base.png") ? "poster_base.png" : "poster_fb_BASE",
      });
      this.staticGroup.add(kGroup);
    }

    // 10. Hunter Counter Racks
    for (const rack of map.racks) {
      const rGroup = new THREE.Group();
      rGroup.position.set(rack.x, 0, rack.y);

      const rGeo = new THREE.BoxGeometry(28, 30, 14);
      const bGeo = new THREE.SphereGeometry(5, 8, 8);
      this.ownedGeometries.add(rGeo); this.ownedGeometries.add(bGeo);
      const body = new THREE.Mesh(rGeo, darkBeamMat);
      body.position.set(0, 15, 0);
      body.castShadow = true;
      rGroup.add(body);

      const beaconMat = new THREE.MeshBasicMaterial({ color: hexToColor(getHypothesisHex(this.theme, rack.power)) });
      this.ownedMaterials.add(beaconMat);
      const beacon = new THREE.Mesh(bGeo, beaconMat);
      beacon.position.set(0, 34, 0);
      rGroup.add(beacon);

      this.rackVisuals.set(rack.id, { id: rack.id, beaconMat });
      this.staticGroup.add(rGroup);
    }

    // 11. 5 Escape Exit Portals
    for (const spec of map.exitSpecs) {
      const def = this.theme.exits.find((e) => e.id === spec.id);
      const powerHex = def ? getHypothesisHex(this.theme, def.requiredPower) : this.theme.palette.accent;
      const baseColor = hexToColor(powerHex, 0xd6453a);
      const cx = spec.x + spec.w / 2;
      const cz = spec.y + spec.h / 2;

      const glowGeo = new THREE.PlaneGeometry(spec.w, spec.h);
      const ringGeo = new THREE.RingGeometry(Math.min(spec.w, spec.h) * 0.42, Math.min(spec.w, spec.h) * 0.62, 24);
      this.ownedGeometries.add(glowGeo); this.ownedGeometries.add(ringGeo);

      const glowMat = new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
      });
      this.ownedMaterials.add(glowMat); this.ownedMaterials.add(ringMat);

      const floorGlow = new THREE.Mesh(glowGeo, glowMat);
      floorGlow.rotation.x = -Math.PI / 2;
      floorGlow.position.set(cx, 1.8, cz);
      this.staticGroup.add(floorGlow);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cx, 2.2, cz);
      this.staticGroup.add(ring);

      this.exitVisuals.set(spec.id, { id: spec.id, glowMat, ringMat, baseColor });
    }

    // 12. Opening courtyard diegetic controls (no tutorial wall)
    const hints = [
      { key: "hint_wasd", text: "[WASD] Scamper", x: map.spawn.x, y: 102, z: map.spawn.y + 42, phase: 0.0 },
      { key: "hint_space", text: "[Space] Squeak", x: map.spawn.x, y: 84, z: map.spawn.y - 38, phase: 1.1 },
      { key: "hint_e", text: "[E] Topple Lantern", x: 492, y: 88, z: 408, phase: 2.0 },
    ];
    for (const h of hints) {
      const entry = this.makeLabelEntry(h.key, h.text, "#d6453a", 13);
      entry.sprite.position.set(h.x, h.y, h.z);
      this.hintGroup.add(entry.sprite);
      this.openingHints.push({ entry, baseX: h.x, baseY: h.y, baseZ: h.z, phase: h.phase });
    }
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
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      alphaTest: 0.16,
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
      emissive: id === "player" ? new THREE.Color(0xfff1dc) : new THREE.Color(0xf2e4cc),
      emissiveIntensity: id === "player" ? 0.56 : 0.34,
      transparent: true,
      opacity: 1,
    });
    this.ownedMaterials.add(mat);

    const card = new THREE.Mesh(this.unitPlane, mat);
    card.scale.set(w, h, 1);
    card.position.set(0, h * 0.46, 0);
    card.rotation.x = CARD_TILT_X;
    card.castShadow = true;
    card.receiveShadow = false;
    root.add(card);

    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    this.ownedMaterials.add(shadowMat);
    const shadow = new THREE.Mesh(this.shadowDiscGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(w * 0.42, w * 0.26, 1);
    shadow.position.set(0, 1.4, 0);
    root.add(shadow);

    let aura: THREE.Mesh | undefined;
    if (hasAura) {
      const auraMat = new THREE.MeshBasicMaterial({
        color: 0xefa147,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
      this.ownedMaterials.add(auraMat);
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
    };
    this.entityRigs.set(id, rig);
    return rig;
  }

  private createLabelTexture(text: string, accent: string, fontSize: number): { texture: THREE.CanvasTexture; aspect: number } {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const padX = 14;
    const padY = 8;
    const font = `700 ${fontSize}px "Cinzel", Georgia, serif`;
    const maxLineW = fontSize >= 24 ? 120 : 380;

    // Word-wrap long barks cleanly onto up to 2 lines so nothing ever clips!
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

    let widest = 40;
    if (ctx) {
      ctx.font = font;
      for (const line of lines) {
        widest = Math.max(widest, Math.ceil(ctx.measureText(line).width));
      }
    }
    const lineH = Math.round(fontSize * 1.28);
    const cw = Math.max(48, Math.min(480, widest + padX * 2 + 12));
    const ch = Math.max(30, lines.length * lineH + padY * 2 + 4);
    canvas.width = cw;
    canvas.height = ch;

    if (ctx) {
      // Warm washi paper speech tag with sumi-ink woodblock border
      ctx.fillStyle = "rgba(240, 230, 208, 0.96)";
      ctx.beginPath();
      ctx.roundRect(2, 2, cw - 4, ch - 4, 4);
      ctx.fill();

      ctx.strokeStyle = "#131622";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Vermilion/myth side chop accent stripe
      ctx.fillStyle = accent;
      ctx.fillRect(5, 5, 5, ch - 10);

      ctx.font = font;
      ctx.fillStyle = "#161318";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      const startY = ch / 2 - ((lines.length - 1) * lineH) / 2 + 1;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], padX + 4, startY + i * lineH);
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    this.ownedTextures.add(texture);
    return { texture, aspect: cw / ch };
  }

  private makeLabelEntry(id: string, text: string, accent: string, fontSize = 15): LabelSpriteEntry {
    const existing = this.labelEntries.get(id);
    if (existing) {
      if (existing.text !== text || existing.accent !== accent) {
        const next = this.createLabelTexture(text, accent, fontSize);
        this.ownedTextures.delete(existing.texture);
        existing.texture.dispose();
        existing.texture = next.texture;
        existing.material.map = next.texture;
        existing.material.needsUpdate = true;
        existing.text = text;
        existing.accent = accent;
        existing.aspect = next.aspect;
        const h = fontSize === 28 ? 32 : lineScaleFromText(text);
        existing.sprite.scale.set(h * next.aspect, h, 1);
      }
      return existing;
    }

    const built = this.createLabelTexture(text, accent, fontSize);
    const mat = new THREE.SpriteMaterial({
      map: built.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.ownedMaterials.add(mat);
    const sprite = new THREE.Sprite(mat);
    const h = fontSize === 28 ? 32 : lineScaleFromText(text);
    sprite.scale.set(h * built.aspect, h, 1);
    sprite.renderOrder = 60;
    const entry: LabelSpriteEntry = {
      sprite,
      material: mat,
      texture: built.texture,
      text,
      accent,
      aspect: built.aspect,
    };
    this.labelEntries.set(id, entry);
    return entry;
  }

  private getOrCreateCone(id: string, range: number, halfAngle: number): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
    const shapeKey = `${Math.round(range)}_${halfAngle.toFixed(2)}`;
    const existing = this.coneMeshes.get(id);
    if (existing && existing.key === shapeKey) return existing;
    if (existing) {
      this.dynamicGroup.remove(existing.mesh);
      this.ownedGeometries.delete(existing.mesh.geometry);
      existing.mesh.geometry.dispose();
      this.ownedMaterials.delete(existing.mat);
      existing.mat.dispose();
    }

    const geo = new THREE.CircleGeometry(range, 20, -halfAngle, halfAngle * 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xefa147,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 4;
    this.dynamicGroup.add(mesh);
    this.ownedGeometries.add(geo);
    this.ownedMaterials.add(mat);
    const entry = { mesh, mat, key: shapeKey };
    this.coneMeshes.set(id, entry);
    return entry;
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
    const halfW = this.viewW / (2 * this.camZoom);
    const halfH = this.viewH / (2 * this.camZoom);
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  public update(snapshot: WorldSnapshot, simDt: number): void {
    if (this.disposed || !this.renderer) return;
    this.timeSec += simDt;

    if (this.manualCinematic) {
      this.manualCinematic.ageMs += simDt * 1000;
      if (this.manualCinematic.ageMs >= 1600) {
        this.manualCinematic = null;
      }
    }

    if (!this.mapBuilt && snapshot.map) {
      this.buildStaticMap(snapshot.map);
    }

    // Smooth camera tracking + eavesdrop zoom + poster kiosk whip-pan cinematic
    this.targetZoom = this.eavesdropActive ? 1.38 : snapshot.phase === "title" ? 0.96 : 1.08;
    const lerpRate = Math.min(1, simDt * 5.8 + 0.08);
    this.camZoom += (this.targetZoom - this.camZoom) * lerpRate;

    let desiredX = snapshot.player.x;
    let desiredZ = snapshot.player.y;

    const cine = snapshot.posterCinematic;
    if (cine?.active) {
      const w = evaluateWhipPanWeight(cine.progress);
      desiredX = snapshot.player.x + (cine.kioskX - snapshot.player.x) * w;
      desiredZ = snapshot.player.y + (cine.kioskY - snapshot.player.y) * w;
      this.camZoom = 1.08 + w * 0.42;
    } else if (snapshot.phase === "title") {
      desiredX = 640 + Math.sin(this.timeSec * 0.25) * 60;
      desiredZ = 390 + Math.cos(this.timeSec * 0.2) * 28;
    }

    // Clamp camera gracefully inside diorama bounds so outer ink gap never dominates viewport
    const minX = 560;
    const maxX = 1120;
    const minZ = 380;
    const maxZ = 760;
    desiredX = Math.max(minX, Math.min(maxX, desiredX));
    desiredZ = Math.max(minZ, Math.min(maxZ, desiredZ));

    const shake = snapshot.cameraShake ?? 0;
    const jx = shake > 0.01 ? (Math.random() - 0.5) * shake * 10 : 0;
    const jz = shake > 0.01 ? (Math.random() - 0.5) * shake * 10 : 0;

    this.camX += (desiredX - this.camX) * lerpRate;
    this.camZ += (desiredZ - this.camZ) * lerpRate;
    this.camera.position.set(this.camX + jx, CAM_OFFSET_Y, this.camZ + CAM_OFFSET_Z + jz);
    this.camera.lookAt(this.camX + jx, 18, this.camZ + jz);
    this.updateCameraProjection();

    // Animate lanterns gently (organic paper lantern sway & amber flicker)
    for (const lamp of this.lanternLights) {
      const flick =
        0.92 +
        Math.sin(this.timeSec * 4.8 + lamp.phase) * 0.06 +
        Math.cos(this.timeSec * 9.5 + lamp.phase * 1.6) * 0.03;
      lamp.light.intensity = lamp.baseIntensity * flick;
      lamp.swayGroup.rotation.z = Math.sin(this.timeSec * 1.9 + lamp.phase) * 0.08;
    }

    // Ring shrine bell visually when active
    if (this.bellGroup && snapshot.bell) {
      const r = snapshot.bell.ringTimerMs > 0 ? Math.sin(this.timeSec * 28) * 0.14 : 0;
      this.bellGroup.rotation.z = r;
    }

    // Update Wanted Poster Kiosks with active power poster + live believer pip orbs
    const activePower = snapshot.belief.activeTransformation;
    const targetPosterKey = activePower
      ? `poster_${activePower.toLowerCase()}.png`
      : "poster_base.png";
    let topCount = 0;
    let topColorHex = this.theme.palette.accent;
    for (const p of ["FIRE_BREATH", "FLIGHT", "ARMOUR", "INVISIBILITY"] as const) {
      const count = snapshot.belief.believerCounts[p];
      if (count > topCount) {
        topCount = count;
        topColorHex = getHypothesisHex(this.theme, p);
      }
    }
    for (const kv of this.kioskVisuals) {
      const manifestTex = this.textures.get(targetPosterKey);
      const nextKey = manifestTex ? targetPosterKey : `poster_fb_${activePower ?? "BASE"}`;
      if (kv.currentPosterKey !== nextKey) {
        kv.posterMat.map = manifestTex ?? this.createFallbackPosterTexture(activePower);
        kv.posterMat.needsUpdate = true;
        kv.currentPosterKey = nextKey;
      }
      const distCine = cine?.active ? Math.hypot(kv.x - cine.kioskX, kv.y - cine.kioskY) : 999;
      kv.glowMat.opacity = distCine < 40 ? 0.58 + 0.25 * Math.sin(this.timeSec * 10) : 0.16 + topCount * 0.06;
      kv.glowMat.color.set(topColorHex);

      for (let i = 0; i < kv.pipMats.length; i++) {
        kv.pipMats[i].color.set(i < topCount ? topColorHex : "#2a2f42");
      }
    }

    // Update Hunter counter racks
    if (snapshot.racks) {
      for (const r of snapshot.racks) {
        const rv = this.rackVisuals.get(r.id);
        if (rv) {
          rv.beaconMat.color.set(r.armed ? "#d6453a" : getHypothesisHex(this.theme, r.power));
        }
      }
    }

    // Update Exit portals
    if (snapshot.exits) {
      for (const ex of snapshot.exits) {
        const ev = this.exitVisuals.get(ex.id);
        if (!ev) continue;
        const pulse = 0.5 + 0.5 * Math.sin(this.timeSec * 4.5);
        ev.glowMat.opacity = ex.unlocked ? 0.45 + pulse * 0.22 : 0.12;
        ev.ringMat.opacity = ex.unlocked ? 0.85 : 0.35;
      }
    }

    // Sync props (paper-cutout upright cards)
    if (snapshot.props) {
      this.syncProps(snapshot.props);
    }

    // Sync player cutout (two-tier rooftop elevation + active power aura + flight lift!)
    const playerPower = snapshot.player.activePower;
    const playerKey = playerPower ? `protagonist_${playerPower.toLowerCase()}.png` : "protagonist_base.png";
    const pRig = this.getOrCreateCutoutRig("player", 74, 82, playerKey, true);
    const pRoofH = getKurokawaRoofHeightAt(snapshot.player.x, snapshot.player.y);
    const pElev = pRoofH + snapshot.player.z * 56;
    const pBob = Math.abs(Math.sin((snapshot.player.bobPhase ?? 0) * 1.4)) * 5.5;
    const pAirGap = Math.max(0, pElev - pRoofH);
    const sq = snapshot.player.squash ?? 1;
    pRig.root.position.set(snapshot.player.x, pElev, snapshot.player.y);
    pRig.shadow.position.y = -pAirGap + 1.4;
    const shScale = Math.max(0.55, 1 - pAirGap / 180);
    pRig.shadow.scale.set(pRig.baseW * 0.42 * shScale, pRig.baseW * 0.26 * shScale, 1);
    pRig.card.position.y = pRig.baseH * 0.46 + pBob;
    pRig.card.scale.set(
      pRig.baseW * (snapshot.player.facingX < -0.1 ? -1 : 1) * (1 / sq),
      pRig.baseH * sq,
      1,
    );
    pRig.material.opacity = snapshot.player.hidden
      ? 0.34
      : playerPower === "INVISIBILITY"
        ? 0.58
        : snapshot.player.inCrowdBlend
          ? 0.62
          : 1.0;
    if (pRig.aura) {
      pRig.aura.visible = Boolean(playerPower);
      if (playerPower) {
        (pRig.aura.material as THREE.MeshBasicMaterial).color.set(getHypothesisHex(this.theme, playerPower));
        const s = 0.92 + Math.sin(this.timeSec * 5) * 0.08;
        pRig.aura.scale.set(pRig.baseW * 0.62 * s, pRig.baseW * 0.62 * s, 1);
      }
    }

    // Sync NPCs + LoS vision cones + barks + `?` runes
    if (snapshot.npcs) {
      for (const npc of snapshot.npcs) {
        const npcKey = `npc_${npc.id}.png`;
        const rig = this.getOrCreateCutoutRig(`npc_${npc.id}`, 72, 86, npcKey);
        const roofH = getKurokawaRoofHeightAt(npc.x, npc.y);
        const bob = Math.abs(Math.sin(npc.bobPhase)) * 3.5;
        rig.root.position.set(npc.x, roofH, npc.y);
        rig.card.position.y = rig.baseH * 0.46 + bob;
        rig.card.scale.x = rig.baseW * (npc.facingX < -0.1 ? -1 : 1);

        const cone = this.getOrCreateCone(`cone_${npc.id}`, npc.sightRange, npc.sightHalfAngleRad);
        cone.mesh.position.set(npc.x, roofH + 2.0, npc.y);
        cone.mesh.rotation.y = -Math.atan2(npc.facingY, npc.facingX);
        cone.mat.color.set(
          npc.mode === "gasp" || npc.mode === "flee"
            ? this.theme.palette.accent
            : npc.isBeliever
              ? getHypothesisHex(this.theme, npc.hypothesis)
              : "#efa147",
        );
        cone.mat.opacity = npc.mode === "gasp" ? 0.24 : 0.11;

        // Overhead speech bark
        const barkId = `bark_${npc.id}`;
        if (npc.bark && npc.barkRemainingMs > 0) {
          const entry = this.makeLabelEntry(
            barkId,
            npc.bark,
            getHypothesisHex(this.theme, npc.hypothesis),
            14,
          );
          if (!entry.sprite.parent) this.hintGroup.add(entry.sprite);
          entry.sprite.visible = true;
          entry.sprite.position.set(npc.x, roofH + 106, npc.y);
        } else {
          const old = this.labelEntries.get(barkId);
          if (old) old.sprite.visible = false;
        }

        // Overhead `?` alert rune (floats cleanly above any speech bark)
        const runeId = `rune_${npc.id}`;
        if (npc.questionRuneTimerMs > 0 || npc.mode === "gasp") {
          const entry = this.makeLabelEntry(runeId, "?", "#d6453a", 28);
          if (!entry.sprite.parent) this.hintGroup.add(entry.sprite);
          entry.sprite.visible = true;
          const barkOffset = npc.bark && npc.barkRemainingMs > 0 ? 148 : 106;
          entry.sprite.position.set(
            npc.x,
            roofH + barkOffset + Math.abs(Math.sin(this.timeSec * 8)) * 7,
            npc.y,
          );
        } else {
          const old = this.labelEntries.get(runeId);
          if (old) old.sprite.visible = false;
        }
      }
    }

    // Sync Hunter + threatening vision cone
    if (snapshot.hunter) {
      const h = snapshot.hunter;
      const hRig = this.getOrCreateCutoutRig("hunter", 80, 96, "npc_hunter.png", true);
      const hRoofH = getKurokawaRoofHeightAt(h.x, h.y);
      const hBob = Math.abs(Math.sin(h.bobPhase)) * 4;
      hRig.root.position.set(h.x, hRoofH, h.y);
      hRig.card.position.y = hRig.baseH * 0.46 + hBob;
      hRig.card.scale.x = hRig.baseW * (h.facingX < -0.1 ? -1 : 1);
      if (hRig.aura) {
        hRig.aura.visible = h.mode === "chase" || h.equippedCounter !== "NONE";
        (hRig.aura.material as THREE.MeshBasicMaterial).color.set("#d6453a");
      }

      const hCone = this.getOrCreateCone("cone_hunter", h.sightRange, h.sightHalfAngleRad);
      hCone.mesh.position.set(h.x, hRoofH + 2.2, h.y);
      hCone.mesh.rotation.y = -Math.atan2(h.facingY, h.facingX);
      hCone.mat.color.set(h.mode === "chase" ? "#d6453a" : "#efa147");
      hCone.mat.opacity = h.mode === "chase" ? 0.25 : 0.14;
    }

    // Sync Whisper Thread bezier ribbons arcing above eaves
    this.syncWhispers(snapshot);

    // Sync Acoustic Rings
    this.syncRings(snapshot);

    // Sync Power Bursts
    this.syncPowerBursts(snapshot);

    // Sync Particle pool (ambient petals/sparks + simulation embers/flour/ink)
    this.syncParticles(snapshot, simDt);

    // Opening diegetic courtyard prompts (fade cleanly after 18s)
    const showHints = snapshot.phase === "playing" && snapshot.elapsedMs < 18_000;
    for (const h of this.openingHints) {
      h.entry.sprite.visible = showHints;
      if (showHints) {
        h.entry.sprite.position.set(
          h.baseX,
          h.baseY + Math.sin(this.timeSec * 3.0 + h.phase) * 4,
          h.baseZ,
        );
      }
    }

    // Nearest interactable diegetic prompt badge
    if (snapshot.nearestInteractable && snapshot.phase === "playing") {
      const hint = snapshot.nearestInteractable;
      const text = `[${hint.key}] ${hint.label}`;
      if (!this.promptEntry) {
        this.promptEntry = this.makeLabelEntry("active_prompt", text, "#d6453a", 14);
        this.hintGroup.add(this.promptEntry.sprite);
      } else {
        this.makeLabelEntry("active_prompt", text, "#d6453a", 14);
      }
      this.promptEntry.sprite.visible = true;
      this.promptEntry.sprite.position.set(hint.x, 78 + Math.sin(this.timeSec * 5) * 3, hint.y);
    } else if (this.promptEntry) {
      this.promptEntry.sprite.visible = false;
    }

    this.renderer.render(this.scene, this.camera);
  }

  private syncProps(props: MapPropState[]): void {
    for (const p of props) {
      const texKey = `prop_${p.propId.toLowerCase()}.png`;
      const rig = this.getOrCreateCutoutRig(`prop_${p.socketId}`, 60, 64, texKey);
      const roofH = getKurokawaRoofHeightAt(p.x, p.y);
      const shakeX = p.shakeTimer > 0 ? Math.sin(this.timeSec * 52) * 3.5 : 0;
      rig.root.position.set(p.x + shakeX, roofH, p.y);
      rig.card.rotation.z = p.toppled ? 1.15 : 0;
      rig.card.position.y = p.toppled ? 10 : rig.baseH * 0.44;
      rig.material.opacity = p.toppled ? 0.56 : 1.0;
    }
  }

  private syncWhispers(snapshot: WorldSnapshot): void {
    const whispers = snapshot.activeWhispers ?? [];
    const SEGMENTS = 20;
    while (this.whisperPool.length < whispers.length) {
      const positions = new Float32Array((SEGMENTS + 1) * 3);
      const posAttr = new THREE.BufferAttribute(positions, 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", posAttr);
      const mat = new THREE.LineBasicMaterial({ color: 0xefa147, transparent: true, opacity: 0.9 });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.renderOrder = 40;
      const beadGeo = new THREE.SphereGeometry(5, 8, 8);
      const beadMat = new THREE.MeshBasicMaterial({ color: 0xefa147 });
      const bead = new THREE.Mesh(beadGeo, beadMat);
      bead.renderOrder = 41;
      this.ownedGeometries.add(geo); this.ownedGeometries.add(beadGeo);
      this.ownedMaterials.add(mat); this.ownedMaterials.add(beadMat);
      this.whisperGroup.add(line, bead);
      this.whisperPool.push({ line, positions, posAttr, mat, bead, beadMat });
    }

    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const out = new THREE.Vector3();

    for (let i = 0; i < this.whisperPool.length; i++) {
      const slot = this.whisperPool[i];
      const w = whispers[i];
      if (!w) {
        slot.line.visible = false;
        slot.bead.visible = false;
        continue;
      }
      p0.set(w.fromX, 46, w.fromY);
      p1.set((w.fromX + w.toX) / 2, 118, (w.fromY + w.toY) / 2);
      p2.set(w.toX, 46, w.toY);
      for (let k = 0; k <= SEGMENTS; k++) {
        const u = k / SEGMENTS;
        const inv = 1 - u;
        out.set(
          inv * inv * p0.x + 2 * inv * u * p1.x + u * u * p2.x,
          inv * inv * p0.y + 2 * inv * u * p1.y + u * u * p2.y,
          inv * inv * p0.z + 2 * inv * u * p1.z + u * u * p2.z,
        );
        slot.posAttr.setXYZ(k, out.x, out.y, out.z);
      }
      slot.posAttr.needsUpdate = true;

      const color = getHypothesisHex(this.theme, w.power);
      slot.mat.color.set(color);
      slot.mat.opacity = Math.max(0.18, 1 - w.ageMs / Math.max(1, w.durationMs));
      slot.line.visible = true;

      const t = (w.ageMs / Math.max(1, w.durationMs)) % 1;
      const invT = 1 - t;
      slot.bead.position.set(
        invT * invT * p0.x + 2 * invT * t * p1.x + t * t * p2.x,
        invT * invT * p0.y + 2 * invT * t * p1.y + t * t * p2.y,
        invT * invT * p0.z + 2 * invT * t * p1.z + t * t * p2.z,
      );
      slot.beadMat.color.set(color);
      slot.bead.visible = true;
    }
  }

  private syncRings(snapshot: WorldSnapshot): void {
    const rings = snapshot.acousticRings ?? [];
    while (this.ringPool.length < rings.length) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf0e6d0,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 6;
      this.ownedMaterials.add(mat);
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
      slot.mesh.position.set(r.x, 3.0, r.y);
      slot.mesh.scale.set(r.radius, r.radius, 1);
      slot.mat.color.set(r.color);
      slot.mat.opacity = r.alpha * 0.72;
    }
  }

  private syncPowerBursts(snapshot: WorldSnapshot): void {
    const bursts = snapshot.powerBursts ?? [];
    while (this.burstPool.length < bursts.length) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xefa147,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.shadowDiscGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 22;
      this.ownedMaterials.add(mat);
      this.burstGroup.add(mesh);
      this.burstPool.push({ mesh, mat });
    }

    for (let i = 0; i < this.burstPool.length; i++) {
      const slot = this.burstPool[i];
      const b = bursts[i];
      if (!b) {
        slot.mesh.visible = false;
        continue;
      }
      const progress = 1 - b.lifeMs / Math.max(1, b.maxLifeMs);
      const radius = 34 + progress * 92;
      slot.mesh.visible = true;
      slot.mesh.position.set(b.x + b.dirX * progress * 68, 22, b.y + b.dirY * progress * 68);
      slot.mesh.scale.set(radius, radius * 0.7, 1);
      slot.mat.color.set(getHypothesisHex(this.theme, b.power));
      slot.mat.opacity = Math.max(0, (1 - progress) * 0.78);
    }
  }

  private syncParticles(snapshot: WorldSnapshot, simDt: number): void {
    const col = new THREE.Color();
    let idx = 0;

    // Kurokawa ambient festival sakura petals & floating lantern embers
    for (const m of this.ambientMotes) {
      m.x += m.vx * simDt + Math.sin(this.timeSec * 1.4 + m.phase) * 8 * simDt;
      m.y += m.vy * simDt;
      m.z += m.vz * simDt;

      if (m.x > 1640) m.x = 60;
      if (m.z > 1060) m.z = 60;
      if (m.z < 60) m.z = 1040;
      if (m.isPetal && m.y < 6) {
        m.y = 175 + Math.random() * 40;
      } else if (!m.isPetal && m.y > 165) {
        m.y = 8;
      }

      if (idx >= MAX_PARTICLES) break;
      this.particlePositions[idx * 3] = m.x;
      this.particlePositions[idx * 3 + 1] = m.y;
      this.particlePositions[idx * 3 + 2] = m.z;
      col.set(m.isPetal ? "#f4c2cc" : "#efa147");
      this.particleColors[idx * 3] = col.r;
      this.particleColors[idx * 3 + 1] = col.g;
      this.particleColors[idx * 3 + 2] = col.b;
      idx++;
    }

    // Simulation particles (embers, flour, feathers, flying ink, sparks)
    for (const p of snapshot.particles ?? []) {
      if (idx >= MAX_PARTICLES) break;
      this.particlePositions[idx * 3] = p.x;
      this.particlePositions[idx * 3 + 1] = p.kind === "ink" ? 54 : 26;
      this.particlePositions[idx * 3 + 2] = p.y;
      col.set(p.color);
      this.particleColors[idx * 3] = col.r;
      this.particleColors[idx * 3 + 1] = col.g;
      this.particleColors[idx * 3 + 2] = col.b;
      idx++;
    }

    this.particleGeo.setDrawRange(0, idx);
    this.particleGeo.attributes.position.needsUpdate = true;
    this.particleGeo.attributes.color.needsUpdate = true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.clear();

    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.clear();

    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures.clear();

    for (const entry of this.labelEntries.values()) {
      entry.texture.dispose();
      entry.material.dispose();
    }
    this.labelEntries.clear();

    if (this.dirLight) {
      this.dirLight.shadow.map?.dispose();
    }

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
