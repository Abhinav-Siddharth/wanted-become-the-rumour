import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
  TilingSprite,
} from "pixi.js";
import type { MythHypothesis, NpcId, PowerType, ThemePack } from "@wanted/shared";
import { evaluateWhipPanWeight } from "../poster/cinematic.js";
import {
  SPRITE_MANIFEST_FILES,
  resolveThemeAssetUrl,
  type RendererCallbacks,
  type SpriteManifestFile,
  type VariantHooks,
  type VillageMapData,
  type WorldRenderer,
  type WorldSnapshot,
} from "./types.js";

function hexToNum(hex: string): number {
  const clean = hex.replace("#", "");
  const n = parseInt(clean, 16);
  return Number.isFinite(n) ? n : 0x161c28;
}

function getHypothesisColor(theme: ThemePack, hyp: MythHypothesis): string {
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

function fitSpriteHeight(sp: Sprite, tex: Texture, targetHeight: number): void {
  const h = Math.max(1, tex.height);
  const scale = targetHeight / h;
  sp.scale.set(scale);
}

function shortRackLabel(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("water")) return "Water";
  if (lower.includes("net")) return "Nets";
  if (lower.includes("pitch") || lower.includes("trap")) return "Traps";
  if (lower.includes("flour")) return "Flour";
  return raw.split(" ")[0] ?? raw;
}

function getDistrictPlaques(theme: ThemePack): {
  courtyard: string;
  market: string;
  forge: string;
  gate: string;
} {
  switch (theme.id) {
    case "v2-edo-yokai":
      return {
        courtyard: "LANTERN COURT",
        market: "NIGHT MARKET",
        forge: "BELL FOUNDRY",
        gate: "TORII GATE",
      };
    case "v3-gaslight":
      return {
        courtyard: "WHARF SQUARE",
        market: "BROADSHEET ROW",
        forge: "BOILER ALLEY",
        gate: "CUSTOMS GATE",
      };
    case "v4-atomic-57":
      return {
        courtyard: "DINER PLAZA",
        market: "GAS LOT",
        forge: "GARAGE BAY",
        gate: "HIGHWAY ARCH",
      };
    case "v5-masquerade":
      return {
        courtyard: "PIAZZA MASCHERA",
        market: "CANAL QUAY",
        forge: "BRONZE FOUNDRY",
        gate: "PALAZZO GATE",
      };
    default:
      return {
        courtyard: "BAKERY SQUARE",
        market: "MARKET CROSS",
        forge: "FORGE ALLEY",
        gate: "GATEHOUSE",
      };
  }
}

export class PixiWorldRenderer implements WorldRenderer {
  private theme: ThemePack;
  private hooks: VariantHooks;
  private callbacks: RendererCallbacks;

  private app: Application | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private overlayCtx: CanvasRenderingContext2D | null = null;
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;
  private lightSprite: Sprite | null = null;
  private lightTexture: Texture | null = null;
  private underlayCanvas: HTMLCanvasElement | null = null;
  private underlayCtx: CanvasRenderingContext2D | null = null;
  private underlaySprite: Sprite | null = null;
  private underlayTexture: Texture | null = null;
  private washTexture: Texture | null = null;

  private worldContainer = new Container();
  private floorLayer = new Container();
  private underlayLayer = new Container();
  private decalLayer = new Graphics();
  private coneLayer = new Graphics();
  private wallShadowLayer = new Graphics();
  private ySortLayer = new Container();
  private fxLayer = new Graphics();
  private whisperLayer = new Graphics();
  private openingHintsContainer = new Container();
  private barkLayer = new Container();
  private promptLayer = new Container();

  private mapInitialized = false;
  private texturesReady = false;
  private disposed = false;
  private readyFired = false;
  private viewW = 1440;
  private viewH = 900;
  private camX = 520;
  private camY = 390;
  private camZoom = 1.06;
  private targetZoom = 1.06;
  private eavesdropActive = false;
  private diegeticTime = 0;

  private textures = new Map<string, Texture>();
  private entityNodes = new Map<string, Container>();
  private entitySprites = new Map<string, Sprite>();
  private spriteBaseScales = new Map<string, number>();
  private barkTexts = new Map<string, Text>();
  private barkBgs = new Map<string, Graphics>();
  private runeTexts = new Map<string, Text>();
  private propGlints = new Map<string, Graphics>();
  private exitLabels = new Map<string, Text>();
  private kioskPips = new Map<string, Graphics>();
  private promptText: Text | null = null;
  private promptBg: Graphics | null = null;
  private playerGlow: Graphics | null = null;
  private manualCinematic: { power: PowerType; epithet: string; ageMs: number } | null = null;

  constructor(theme: ThemePack, hooks: VariantHooks = {}, callbacks: RendererCallbacks = {}) {
    this.theme = theme;
    this.hooks = hooks;
    this.callbacks = callbacks;
  }

  public async mount(container: HTMLElement): Promise<void> {
    this.viewW = Math.max(320, container.clientWidth || window.innerWidth);
    this.viewH = Math.max(240, container.clientHeight || window.innerHeight);

    const app = new Application();
    await app.init({
      width: this.viewW,
      height: this.viewH,
      background: hexToNum(this.theme.palette.bg),
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    if (this.disposed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    app.canvas.style.position = "absolute";
    app.canvas.style.inset = "0";
    app.canvas.style.width = "100%";
    app.canvas.style.height = "100%";
    container.appendChild(app.canvas);

    // Offscreen 1/4-res twilight lightmap (cool soot-slate blue #161C28 vs amber lanterns)
    this.lightCanvas = document.createElement("canvas");
    this.lightCanvas.width = 420;
    this.lightCanvas.height = 280;
    this.lightCtx = this.lightCanvas.getContext("2d");
    this.lightTexture = Texture.from(this.lightCanvas);
    this.lightSprite = new Sprite(this.lightTexture);
    this.lightSprite.width = 1680;
    this.lightSprite.height = 1120;

    // 2D overlay canvas for variant hooks (v1 lantern bloom & dust, v3 raycast cones, v4 halftone, v5 canals)
    this.overlayCanvas = document.createElement("canvas");
    this.overlayCanvas.width = this.viewW;
    this.overlayCanvas.height = this.viewH;
    this.overlayCanvas.style.position = "absolute";
    this.overlayCanvas.style.inset = "0";
    this.overlayCanvas.style.width = "100%";
    this.overlayCanvas.style.height = "100%";
    this.overlayCanvas.style.pointerEvents = "none";
    container.appendChild(this.overlayCanvas);
    this.overlayCtx = this.overlayCanvas.getContext("2d");

    // Offscreen 1/2-res underlay canvas mounted inside Pixi ABOVE floorLayer and BELOW Y-sorted sprites/barks
    if (this.hooks.renderUnderlay) {
      this.underlayCanvas = document.createElement("canvas");
      this.underlayCanvas.width = 840;
      this.underlayCanvas.height = 560;
      this.underlayCtx = this.underlayCanvas.getContext("2d");
      this.underlayTexture = Texture.from(this.underlayCanvas);
      this.underlaySprite = new Sprite(this.underlayTexture);
      this.underlaySprite.width = 1680;
      this.underlaySprite.height = 1120;
      this.underlayLayer.addChild(this.underlaySprite);
    }

    this.ySortLayer.sortableChildren = true;
    this.worldContainer.addChild(
      this.floorLayer,
      this.underlayLayer,
      this.decalLayer,
      this.coneLayer,
      this.wallShadowLayer,
      this.ySortLayer,
      this.lightSprite,
      this.whisperLayer,
      this.fxLayer,
      this.openingHintsContainer,
      this.barkLayer,
      this.promptLayer,
    );
    app.stage.addChild(this.worldContainer);

    this.promptBg = new Graphics();
    this.promptText = new Text({
      text: "",
      style: {
        fontFamily: "Cinzel, Georgia, serif",
        fontSize: 12,
        fontWeight: "700",
        fill: "#1f1812",
      },
    });
    this.promptLayer.addChild(this.promptBg, this.promptText);

    await this.loadManifestTextures();
    this.texturesReady = true;
    // Rebuild static map & cached entity nodes once all Nano Banana textures finish loading
    this.resetWorldVisuals();

    if (!this.readyFired) {
      this.readyFired = true;
      this.callbacks.onReady?.();
    }
  }

  private resetWorldVisuals(): void {
    this.mapInitialized = false;
    this.floorLayer.removeChildren();
    if (this.washTexture) {
      this.washTexture.destroy(true);
      this.washTexture = null;
    }
    this.ySortLayer.removeChildren();
    this.barkLayer.removeChildren();
    this.openingHintsContainer.removeChildren();
    this.entityNodes.clear();
    this.entitySprites.clear();
    this.spriteBaseScales.clear();
    this.barkTexts.clear();
    this.barkBgs.clear();
    this.runeTexts.clear();
    this.propGlints.clear();
    this.kioskPips.clear();
    this.playerGlow = null;
  }

  private async loadManifestTextures(): Promise<void> {
    const loads = SPRITE_MANIFEST_FILES.map(async (file: SpriteManifestFile) => {
      const url = resolveThemeAssetUrl(this.theme.id, file);
      if (!url) return;
      try {
        const tex = await Assets.load<Texture>(url);
        if (!this.disposed && tex) {
          this.textures.set(file, tex);
        }
      } catch {
        // Fallback procedural drawing handles absent textures gracefully
      }
    });
    await Promise.all(loads);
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
    if (this.app) {
      this.app.renderer.resize(this.viewW, this.viewH);
    }
    if (this.overlayCanvas) {
      this.overlayCanvas.width = this.viewW;
      this.overlayCanvas.height = this.viewH;
    }
  }

  private buildStaticMap(map: VillageMapData): void {
    this.mapInitialized = true;
    this.floorLayer.removeChildren();
    this.wallShadowLayer.clear();
    this.decalLayer.clear();

    const groundTex = this.textures.get("tile_ground.png");
    if (groundTex) {
      const tiled = new TilingSprite({
        texture: groundTex,
        width: map.width,
        height: map.height,
      });
      // Miniature diorama stone scale true to style-anchor.png
      tiled.tileScale.set(0.28, 0.28);
      tiled.tint = 0xd2cabd;
      this.floorLayer.addChild(tiled);
    }

    // Subtle district ambient washes, wheel ruts, warm courtyard bounce & etched plaques
    const washCanvas = document.createElement("canvas");
    washCanvas.width = map.width;
    washCanvas.height = map.height;
    const c = washCanvas.getContext("2d");
    if (c) {
      if (!groundTex) {
        c.fillStyle = "#36312d";
        c.fillRect(0, 0, map.width, map.height);
        for (let y = 60; y < 1060; y += 30) {
          const shift = ((y / 30) % 2) * 18;
          for (let x = 60 - shift; x < 1620; x += 38) {
            c.fillStyle = "rgba(88, 76, 66, 0.26)";
            c.strokeStyle = "rgba(18, 22, 32, 0.42)";
            c.lineWidth = 1.2;
            c.beginPath();
            c.roundRect(x + 2, y + 2, 33, 25, 5);
            c.fill();
            c.stroke();
          }
        }
      }

      // District mood washes (cool slate corners vs warm bakery hearth)
      const sqGrad = c.createRadialGradient(485, 350, 30, 485, 350, 360);
      sqGrad.addColorStop(0, "rgba(232, 168, 82, 0.22)");
      sqGrad.addColorStop(1, "rgba(22, 28, 40, 0.16)");
      c.fillStyle = sqGrad;
      c.fillRect(60, 60, 780, 530);

      const forgeGrad = c.createRadialGradient(1080, 810, 20, 1080, 810, 340);
      forgeGrad.addColorStop(0, "rgba(232, 100, 40, 0.24)");
      forgeGrad.addColorStop(1, "rgba(22, 28, 40, 0.2)");
      c.fillStyle = forgeGrad;
      c.fillRect(840, 590, 780, 470);

      // Cool blue tint over outer perimeter & gatehouse
      c.fillStyle = "rgba(22, 30, 46, 0.18)";
      c.fillRect(840, 60, 780, 530);

      // Worn dirt footpath connecting archway crossroads
      c.strokeStyle = "rgba(196, 166, 118, 0.18)";
      c.lineWidth = 24;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(490, 355);
      c.lineTo(1235, 355);
      c.moveTo(490, 355);
      c.lineTo(490, 755);
      c.lineTo(1205, 755);
      c.lineTo(1205, 355);
      c.stroke();

      // Hay scatter tucked inside player spawn alcove
      c.fillStyle = "rgba(224, 182, 86, 0.42)";
      for (let i = 0; i < 28; i++) {
        const hx = 362 + ((i * 37) % 108);
        const hy = 450 + ((i * 23) % 52);
        c.fillRect(hx, hy, 9, 2.5);
      }

      // Theme-localized brass district plaques etched into stones
      const plaques = getDistrictPlaques(this.theme);
      c.fillStyle = "rgba(240, 224, 192, 0.28)";
      c.font = "700 16px Cinzel, Georgia, serif";
      c.textAlign = "center";
      c.fillText(plaques.courtyard, 480, 128);
      c.fillText(plaques.market, 460, 660);
      c.fillText(plaques.forge, 1220, 660);
      c.fillText(plaques.gate, 1045, 112);

      if (this.washTexture) {
        this.washTexture.destroy(true);
      }
      this.washTexture = Texture.from(washCanvas);
      this.floorLayer.addChild(new Sprite(this.washTexture));
    }

    // Soft projected architectural drop shadows
    for (const wall of map.walls) {
      this.wallShadowLayer
        .roundRect(wall.x + 12, wall.y + 18, wall.w, wall.h, 6)
        .fill({ color: 0x0b0f18, alpha: 0.48 });
    }

    // Architectural walls, timber gables & slate-tiled roofs using tile_wall.png
    const wallTex = this.textures.get("tile_wall.png");
    for (const wall of map.walls) {
      const node = new Container();
      node.zIndex = wall.y + wall.h;
      const g = new Graphics();

      if (wall.kind === "cart") {
        // Woodcut-detailed hay-cart alcove shelter with slatted timber, crosshatched straw, spoked wheels
        const cx = wall.x;
        const cy = wall.y;
        const cw = wall.w;
        const ch = wall.h;
        // Ground shadow under cart & wheels
        g.ellipse(cx + cw / 2, cy + ch + 4, cw * 0.56, 11).fill({ color: 0x0a0d16, alpha: 0.56 });
        // Timber cart shafts extending west
        g.moveTo(cx + 4, cy + ch - 18).lineTo(cx - 22, cy + ch - 12).stroke({ color: 0x3b2414, width: 4.5 });
        g.moveTo(cx + 4, cy + ch - 8).lineTo(cx - 20, cy + ch - 3).stroke({ color: 0x3b2414, width: 4.5 });
        // Wooden spoked wheels with iron rims
        for (const wx of [cx + 22, cx + cw - 22]) {
          const wy = cy + ch + 1;
          g.circle(wx, wy, 11.5).fill(0x281910).stroke({ color: 0x0f0b08, width: 2.6 });
          g.circle(wx, wy, 8.5).stroke({ color: 0x6b4728, width: 2 });
          for (let a = 0; a < 4; a++) {
            const ang = (a * Math.PI) / 4;
            g.moveTo(wx - Math.cos(ang) * 8, wy - Math.sin(ang) * 8)
              .lineTo(wx + Math.cos(ang) * 8, wy + Math.sin(ang) * 8)
              .stroke({ color: 0x56381e, width: 1.5 });
          }
          g.circle(wx, wy, 2.5).fill(0x8c8780);
        }
        // Heaped golden straw bed with darker base & organic tufted crest
        g.moveTo(cx + 4, cy + 20)
          .quadraticCurveTo(cx + 12, cy - 11, cx + 38, cy - 9)
          .quadraticCurveTo(cx + cw * 0.55, cy - 17, cx + cw * 0.72, cy - 8)
          .quadraticCurveTo(cx + cw - 10, cy - 12, cx + cw - 4, cy + 20)
          .closePath()
          .fill(0xa97d31)
          .stroke({ color: 0x261a0e, width: 2.2 });
        // Bright warm straw top highlight mound
        g.moveTo(cx + 12, cy + 12)
          .quadraticCurveTo(cx + 36, cy - 10, cx + cw * 0.55, cy - 11)
          .quadraticCurveTo(cx + cw - 18, cy - 6, cx + cw - 12, cy + 14)
          .closePath()
          .fill(0xcda148);
        // Crosshatched straw stalks & tufts spilling over sides
        for (let sx = cx + 10; sx < cx + cw - 10; sx += 7) {
          const offset = ((sx * 13) % 7) - 3;
          g.moveTo(sx, cy - 4 + Math.abs(offset))
            .lineTo(sx + offset * 1.4, cy + 13)
            .stroke({ color: sx % 2 === 0 ? 0xf0cc74 : 0x6b4c1b, width: 1.4, alpha: 0.88 });
        }
        for (let sy = cy - 2; sy <= cy + 12; sy += 5) {
          g.moveTo(cx + 10, sy)
            .lineTo(cx + cw - 10, sy + ((sy % 2) * 2 - 1))
            .stroke({ color: 0x7b5822, width: 1, alpha: 0.55 });
        }
        // Loose overhang wisps on left/right edges
        g.moveTo(cx + 6, cy + 8).lineTo(cx - 2, cy + 18)
          .moveTo(cx + 10, cy + 12).lineTo(cx + 4, cy + 24)
          .moveTo(cx + cw - 6, cy + 9).lineTo(cx + cw + 3, cy + 19)
          .moveTo(cx + cw - 12, cy + 13).lineTo(cx + cw - 5, cy + 25)
          .stroke({ color: 0xdcb152, width: 1.5, alpha: 0.9 });
        // Slatted dark-timber cart box & rails
        g.roundRect(cx, cy + 12, cw, ch - 11, 3)
          .fill(0x4b2f1c)
          .stroke({ color: 0x120c08, width: 2.5 });
        // Horizontal plank grooves
        g.moveTo(cx + 2, cy + 22).lineTo(cx + cw - 2, cy + 22)
          .moveTo(cx + 2, cy + 31).lineTo(cx + cw - 2, cy + 31)
          .stroke({ color: 0x24150c, width: 1.8 });
        // Vertical wooden slats & riveted iron corner straps
        for (let px = cx + 16; px < cx + cw - 10; px += 18) {
          g.moveTo(px, cy + 10).lineTo(px, cy + ch).stroke({ color: 0x2f1d11, width: 2.6 });
        }
        g.rect(cx + 1, cy + 12, 6, ch - 11).fill(0x3a3735).stroke({ color: 0x110e0c, width: 1.2 });
        g.rect(cx + cw - 7, cy + 12, 6, ch - 11).fill(0x3a3735).stroke({ color: 0x110e0c, width: 1.2 });
        node.addChild(g);
      } else if (wall.kind === "low_hedge") {
        g.roundRect(wall.x, wall.y, wall.w, wall.h, 8)
          .fill(0x3f464e)
          .stroke({ color: 0x121620, width: 2.5 });
        g.roundRect(wall.x + 6, wall.y + 6, wall.w - 12, wall.h - 16, 5).fill(0x58626b);
        g.moveTo(wall.x + 8, wall.y + 8)
          .lineTo(wall.x + wall.w - 8, wall.y + 8)
          .stroke({ color: 0xaab9cb, width: 1.5, alpha: 0.45 });
        node.addChild(g);
      } else {
        // Raised half-timbered / stone facade with tile_wall.png texture
        const isBuilding = wall.h >= 46 && wall.w >= 70;
        const facadeY = wall.y;
        const facadeH = wall.h;

        if (wallTex) {
          const facade = new TilingSprite({
            texture: wallTex,
            width: wall.w,
            height: facadeH,
          });
          facade.x = wall.x;
          facade.y = facadeY;
          facade.tileScale.set(0.24, 0.24);
          facade.tint = wall.kind === "stone" ? 0x8b95a6 : 0xb8a48c;
          node.addChild(facade);
        } else {
          g.roundRect(wall.x, facadeY, wall.w, facadeH, 4).fill(
            wall.kind === "timber" ? 0x5c3e2b : 0x3b4048,
          );
        }

        // Ink woodcut border & eaves shadow
        g.roundRect(wall.x, facadeY, wall.w, facadeH, 3).stroke({
          color: 0x10131b,
          width: 2.6,
        });

        // Slate-blue pitched gable roof cap matching style-anchor.png
        const roofH = isBuilding ? Math.min(44, Math.max(24, facadeH * 0.56)) : Math.min(20, facadeH * 0.5);
        const roofColor = wall.kind === "roof" ? 0x384354 : wall.kind === "timber" ? 0x2f3b4d : 0x343d4b;
        g.roundRect(wall.x - 4, wall.y - 14, wall.w + 8, roofH + 10, 4)
          .fill(roofColor)
          .stroke({ color: 0x0f141e, width: 2.6 });

        // Shingle course lines across roof
        for (let ry = wall.y - 4; ry < wall.y + roofH - 8; ry += 9) {
          g.moveTo(wall.x, ry)
            .lineTo(wall.x + wall.w, ry)
            .stroke({ color: 0x1a2230, width: 1.4, alpha: 0.7 });
        }

        // Ridge beam highlight + moonlight rim
        const ridgeY = wall.y - 14 + (roofH + 10) * 0.48;
        g.moveTo(wall.x - 2, ridgeY)
          .lineTo(wall.x + wall.w + 2, ridgeY)
          .stroke({ color: 0x8ea2bc, width: 2, alpha: 0.5 });

        // Gable eaves overhang shadow on wall front
        g.rect(wall.x + 1, wall.y + roofH - 4, wall.w - 2, 7).fill({
          color: 0x0d121b,
          alpha: 0.5,
        });

        // Warm glowing amber diamond-lattice windows along building facades
        if (wall.kind === "timber" && wall.w > 90 && wall.h >= 60) {
          for (let wx = wall.x + 34; wx < wall.x + wall.w - 34; wx += 74) {
            const wy = wall.y + facadeH - 26;
            g.roundRect(wx - 4, wy - 4, 26, 22, 4).fill({ color: 0xe89b3c, alpha: 0.25 });
            g.roundRect(wx, wy, 18, 16, 2)
              .fill(0xf3ae49)
              .stroke({ color: 0x20150d, width: 2 });
            g.moveTo(wx + 9, wy).lineTo(wx + 9, wy + 16).stroke({ color: 0x452b16, width: 1.4 });
            g.moveTo(wx, wy + 8).lineTo(wx + 18, wy + 8).stroke({ color: 0x452b16, width: 1.4 });
          }
          // Stone chimney stack on timber house roof
          g.roundRect(wall.x + wall.w - 36, wall.y - 26, 18, 22, 2)
            .fill(0x525760)
            .stroke({ color: 0x10131b, width: 2 });
        }

        // Stone battlements for gate/barracks buildings
        if (wall.id === "guard_barracks") {
          g.roundRect(wall.x + 24, wall.y + facadeH - 28, 20, 18, 2)
            .fill(0xe89b3c)
            .stroke({ color: 0x181310, width: 2 });
          g.roundRect(wall.x + wall.w - 48, wall.y + facadeH - 28, 20, 18, 2)
            .fill(0xe89b3c)
            .stroke({ color: 0x181310, width: 2 });
        }

        node.addChild(g);
      }

      this.ySortLayer.addChild(node);
    }

    // Optional variant map decorations
    const decs = this.hooks.getMapDecorations?.(map) ?? [];
    for (const d of decs) {
      const dg = new Graphics();
      dg.zIndex = d.y;
      dg.circle(d.x, d.y, 18 * (d.scale ?? 1)).fill({
        color: hexToNum(d.color ?? this.theme.palette.accent),
        alpha: 0.32,
      });
      this.ySortLayer.addChild(dg);
    }

    // Subtle opening world prompt cleanly below the hay-cart alcove (zero overlap with hay or props)
    this.openingHintsContainer.removeChildren();
    const hints = [
      { x: 410, y: 562, text: "WASD Scamper  ·  Space Squeak  ·  Shift Eavesdrop" },
    ];
    for (const h of hints) {
      const t = new Text({
        text: h.text,
        style: {
          fontFamily: "Cinzel, Georgia, serif",
          fontSize: 10,
          fontWeight: "700",
          fill: this.theme.palette.parchment,
          stroke: { color: "#121622", width: 3 },
        },
      });
      t.anchor.set(0.5);
      t.x = h.x;
      t.y = h.y;
      this.openingHintsContainer.addChild(t);
    }
  }

  public update(snapshot: WorldSnapshot, simDt: number): void {
    if (!this.app || this.disposed) return;
    this.diegeticTime += simDt;
    if (this.manualCinematic) {
      this.manualCinematic.ageMs += (simDt * 1000) / 0.15;
      if (this.manualCinematic.ageMs >= 1400) this.manualCinematic = null;
    }

    const map = snapshot.map;
    if (!map) return;
    if (!this.texturesReady) {
      return;
    }
    if (!this.mapInitialized) {
      this.buildStaticMap(map);
    }

    const distFromSpawn = Math.hypot(
      snapshot.player.x - map.spawn.x,
      snapshot.player.y - map.spawn.y,
    );
    const hasProgress = snapshot.belief.causalityChain.length > 0;
    this.openingHintsContainer.alpha =
      snapshot.phase === "playing" && !hasProgress && distFromSpawn < 115
        ? Math.max(0, 0.85 - distFromSpawn / 115)
        : 0;

    this.drawExits(snapshot);
    this.drawCones(snapshot);
    this.syncProps(snapshot);
    this.syncKiosksAndRacks(snapshot);
    this.syncBell(snapshot);
    this.syncNpcs(snapshot);
    this.syncHunter(snapshot);
    this.syncPlayer(snapshot);
    this.drawWhispers(snapshot);
    this.drawEffects(snapshot);
    this.drawInteractPrompt(snapshot);
    this.updateCamera(snapshot, simDt);
    this.drawVariantUnderlay(snapshot);
    this.updateLightmap(snapshot);
    this.drawVariantOverlay(snapshot);
  }

  private drawVariantUnderlay(snapshot: WorldSnapshot): void {
    if (!this.hooks.renderUnderlay || !this.underlayCtx || !this.underlayCanvas || !this.underlayTexture || !snapshot.map) {
      return;
    }
    const ctx = this.underlayCtx;
    const scaleX = this.underlayCanvas.width / snapshot.map.width;
    const scaleY = this.underlayCanvas.height / snapshot.map.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.underlayCanvas.width, this.underlayCanvas.height);
    ctx.save();
    ctx.scale(scaleX, scaleY);
    this.hooks.renderUnderlay(ctx, snapshot);
    ctx.restore();
    this.underlayTexture.source.update();
  }

  private drawExits(snapshot: WorldSnapshot): void {
    this.decalLayer.clear();
    const exits = snapshot.exits ?? [];
    for (const ex of exits) {
      const color =
        ex.requiredPower === "MUNDANE"
          ? hexToNum(this.theme.palette.parchment)
          : hexToNum(getHypothesisColor(this.theme, ex.requiredPower));
      const pulse = 0.65 + 0.3 * Math.sin(this.diegeticTime * 5);

      if (ex.unlocked) {
        this.decalLayer
          .roundRect(ex.x - 16, ex.y - 16, ex.w + 32, ex.h + 32, 16)
          .fill({ color, alpha: 0.3 * pulse });
      }
      this.decalLayer
        .roundRect(ex.x, ex.y, ex.w, ex.h, 6)
        .fill({ color: ex.unlocked ? color : 0x222733, alpha: ex.unlocked ? 0.58 : 0.9 })
        .stroke({ color, width: ex.unlocked ? 4 : 2, alpha: ex.unlocked ? 0.95 : 0.6 });

      if (!ex.unlocked) {
        for (let bx = ex.x + 12; bx < ex.x + ex.w - 8; bx += 14) {
          this.decalLayer
            .moveTo(bx, ex.y + 4)
            .lineTo(bx, ex.y + ex.h - 4)
            .stroke({ color: 0x0f121a, width: 3 });
        }
      }

      const key = `exit_lbl_${ex.id}`;
      let label = this.exitLabels.get(key);
      if (!label) {
        label = new Text({
          text: ex.label,
          style: {
            fontFamily: "Cinzel, Georgia, serif",
            fontSize: 10,
            fontWeight: "700",
            fill: ex.unlocked ? "#fff5d8" : this.theme.palette.parchment,
            stroke: { color: "#121622", width: 3 },
          },
        });
        label.anchor.set(0.5);
        this.promptLayer.addChild(label);
        this.exitLabels.set(key, label);
      }
      // Show exit labels prominently when unlocked or when player is within 340px
      const cx = ex.x + ex.w / 2;
      const cy = ex.y + ex.h / 2;
      const dist = Math.hypot(snapshot.player.x - cx, snapshot.player.y - cy);
      label.visible = ex.unlocked || dist < 360;
      label.text = ex.unlocked ? `OPEN: ${ex.label}` : ex.label;
      label.x = cx;
      label.y = Math.max(26, ex.y - 12);
      label.style.fill = ex.unlocked ? "#fff5d8" : this.theme.palette.parchment;
    }

    if (snapshot.theme.setup.hasCrowdBlend && snapshot.map) {
      for (const cc of snapshot.map.crowdClusters) {
        this.decalLayer
          .circle(cc.x, cc.y, cc.radius)
          .fill({ color: hexToNum(snapshot.theme.palette.invisibility), alpha: 0.08 })
          .stroke({ color: hexToNum(snapshot.theme.palette.accent), width: 1.5, alpha: 0.25 });
      }
    }
  }

  private drawCones(snapshot: WorldSnapshot): void {
    this.coneLayer.clear();
    const drawSightCone = (
      x: number,
      y: number,
      fx: number,
      fy: number,
      range: number,
      halfAngle: number,
      color: number,
      alpha: number,
    ) => {
      const base = Math.atan2(fy, fx);
      this.coneLayer.moveTo(x, y);
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const ang = base - halfAngle + (i / steps) * (halfAngle * 2);
        this.coneLayer.lineTo(x + Math.cos(ang) * range, y + Math.sin(ang) * range);
      }
      this.coneLayer.closePath().fill({ color, alpha });
    };

    for (const npc of snapshot.npcs ?? []) {
      const col =
        npc.mode === "gasp"
          ? 0xf08c32
          : npc.isBeliever
            ? hexToNum(getHypothesisColor(this.theme, npc.hypothesis))
            : 0xf4dfba;
      drawSightCone(
        npc.x,
        npc.y,
        npc.facingX,
        npc.facingY,
        npc.sightRange * 0.85,
        npc.sightHalfAngleRad * 0.85,
        col,
        npc.mode === "gasp" ? 0.16 : 0.07,
      );
    }

    const hunters = snapshot.hunters ?? (snapshot.hunter ? [snapshot.hunter] : []);
    for (const hunter of hunters) {
      const coneColor =
        hunter.mode === "chase"
          ? 0xd6453a
          : hunter.archetype === "trapper"
            ? 0x38b8c8
            : hunter.archetype === "sentinel"
              ? 0xf4c85a
              : 0xe89b3c;
      drawSightCone(
        hunter.x,
        hunter.y,
        hunter.facingX,
        hunter.facingY,
        hunter.sightRange,
        hunter.sightHalfAngleRad,
        coneColor,
        hunter.mode === "chase" ? 0.22 : hunter.archetype === "sentinel" ? 0.17 : 0.13,
      );
    }
  }

  private syncProps(snapshot: WorldSnapshot): void {
    for (const prop of snapshot.props ?? []) {
      const key = `prop_${prop.socketId}`;
      let node = this.entityNodes.get(key);
      if (!node) {
        node = new Container();
        const shadow = new Graphics();
        shadow.ellipse(0, 6, 23, 10).fill({ color: 0x0a0d16, alpha: 0.56 });
        node.addChild(shadow);

        const texFile = `prop_${prop.propId.toLowerCase()}.png`;
        const tex = this.textures.get(texFile);
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 0.88);
          const targetH =
            prop.propId === "CLOTH_AWNING_SPRING"
              ? 64
              : prop.propId === "ANVIL_HOIST"
                ? 62
                : prop.propId === "OIL_LANTERN"
                  ? 52
                  : 56;
          fitSpriteHeight(sp, tex, targetH);
          node.addChild(sp);
          this.entitySprites.set(key, sp);
        } else {
          node.addChild(this.buildProceduralPropGraphic(prop.propId));
        }

        const glint = new Graphics();
        node.addChild(glint);
        this.propGlints.set(key, glint);

        this.ySortLayer.addChild(node);
        this.entityNodes.set(key, node);
      }

      const jitter = prop.shakeTimer > 0 ? Math.sin(this.diegeticTime * 50) * 4 : 0;
      node.x = prop.x + jitter;
      node.y = prop.y;
      node.zIndex = prop.y;
      node.rotation = prop.toppled ? 0.58 : 0;
      node.alpha = prop.toppled ? 0.5 : 1;

      // Subtle warm glint dot only (floating prop names suppressed when far away)
      const glint = this.propGlints.get(key);
      if (glint) {
        glint.clear();
        if (!prop.toppled) {
          const d = Math.hypot(snapshot.player.x - prop.x, snapshot.player.y - prop.y);
          const pulse = 0.5 + 0.45 * Math.sin(this.diegeticTime * 4 + prop.x * 0.05);
          if (prop.isOpeningProp || d < 165) {
            glint.circle(0, -48, d < 88 ? 4.2 : 3.0).fill({
              color: 0xf4c25e,
              alpha: pulse * (d < 88 ? 0.95 : 0.72),
            });
          }
        }
      }
    }
  }

  private buildProceduralPropGraphic(propId: string): Graphics {
    const g = new Graphics();
    switch (propId) {
      case "OIL_LANTERN":
        g.roundRect(-9, -20, 18, 24, 5).fill(0x2a1f16).stroke({ color: 0x0e0906, width: 2 });
        g.roundRect(-6, -15, 12, 14, 3).fill(0xf3a943);
        break;
      case "FLOUR_SACK_STACK":
        g.ellipse(-6, -4, 12, 10).fill(0xdecba8).stroke({ color: 0x3b2c1e, width: 2 });
        g.ellipse(7, -2, 11, 9).fill(0xd3be96).stroke({ color: 0x3b2c1e, width: 2 });
        break;
      default:
        g.roundRect(-14, -18, 28, 22, 4).fill(0x6c655c).stroke({ color: 0x1a1614, width: 2 });
        break;
    }
    return g;
  }

  private syncKiosksAndRacks(snapshot: WorldSnapshot): void {
    const active = snapshot.belief.activeTransformation;
    const leadCount = active
      ? snapshot.belief.believerCounts[active]
      : Math.max(...Object.values(snapshot.belief.believerCounts));
    const accentColor = active
      ? hexToNum(getHypothesisColor(this.theme, active))
      : hexToNum(this.theme.palette.accent);

    for (const kiosk of snapshot.kiosks ?? []) {
      const key = `kiosk_${kiosk.id}`;
      let node = this.entityNodes.get(key);
      if (!node) {
        node = new Container();
        const g = new Graphics();
        g.ellipse(0, 12, 24, 9).fill({ color: 0x090c14, alpha: 0.55 });
        g.rect(-19, -36, 5, 46).fill(0x4b311d).stroke({ color: 0x131016, width: 2 });
        g.rect(14, -36, 5, 46).fill(0x4b311d).stroke({ color: 0x131016, width: 2 });
        g.moveTo(-26, -34).lineTo(0, -49).lineTo(26, -34).closePath().fill(0x2f3b4d).stroke({ color: 0x10131b, width: 2 });
        g.roundRect(-14, -31, 28, 34, 2).fill(hexToNum(this.theme.palette.parchment)).stroke({ color: 0x2b2016, width: 2 });
        node.addChild(g);

        const pips = new Graphics();
        node.addChild(pips);
        this.kioskPips.set(key, pips);

        this.ySortLayer.addChild(node);
        this.entityNodes.set(key, node);
      }
      node.x = kiosk.x;
      node.y = kiosk.y;
      node.zIndex = kiosk.y;

      const pips = this.kioskPips.get(key);
      if (pips) {
        pips.clear();
        pips.circle(0, -19, 5.5).fill({ color: 0x1f1812, alpha: Math.min(0.95, 0.25 + leadCount * 0.24) });
        for (let i = 0; i < 3; i++) {
          pips
            .circle(-7 + i * 7, -4, 2.5)
            .fill(i < leadCount ? accentColor : 0xb59c72)
            .stroke({ color: 0x1f1812, width: 1 });
        }
        if (snapshot.belief.pendingTransformation) {
          pips.moveTo(-11, -28).lineTo(2, -13).lineTo(11, -1).stroke({ color: 0xd6453a, width: 2.2 });
        }
      }
    }

    // 4 crisp Hunter counter-gear racks neatly positioned inside Gatehouse margins
    for (const rack of snapshot.racks ?? []) {
      const key = `rack_${rack.id}`;
      let node = this.entityNodes.get(key);
      if (!node) {
        node = new Container();
        const g = new Graphics();
        const rackCol = hexToNum(getHypothesisColor(this.theme, rack.power));
        g.ellipse(0, 6, 20, 8).fill({ color: 0x090c14, alpha: 0.48 });
        g.roundRect(-18, -28, 36, 32, 4).fill(0x392c22).stroke({ color: 0x10131b, width: 2.2 });
        g.roundRect(-14, -23, 28, 8, 2).fill(rackCol).stroke({ color: 0x140e09, width: 1.2 });
        // Miniature weapon/gear icon notches
        g.moveTo(-8, -11).lineTo(-8, 1).moveTo(0, -11).lineTo(0, 1).moveTo(8, -11).lineTo(8, 1).stroke({
          color: 0xb7a78e,
          width: 2.2,
        });
        node.addChild(g);

        const lbl = new Text({
          text: shortRackLabel(rack.label),
          style: {
            fontFamily: "Cinzel, Georgia, serif",
            fontSize: 9,
            fontWeight: "700",
            fill: this.theme.palette.parchment,
            stroke: { color: "#121622", width: 2.8 },
          },
        });
        lbl.anchor.set(0.5);
        lbl.y = -36;
        node.addChild(lbl);

        const glow = new Graphics();
        node.addChild(glow);
        this.kioskPips.set(key, glow);

        this.ySortLayer.addChild(node);
        this.entityNodes.set(key, node);
      }
      node.x = rack.x;
      node.y = rack.y;
      node.zIndex = rack.y;
      const glow = this.kioskPips.get(key);
      if (glow) {
        glow.clear();
        if (rack.armed) {
          glow.roundRect(-20, -30, 40, 36, 5).stroke({ color: 0xe86428, width: 3.2, alpha: 0.92 });
        }
      }
    }
  }

  private syncBell(snapshot: WorldSnapshot): void {
    const bell = snapshot.bell;
    if (!bell) return;
    const key = "courtyard_bell";
    let node = this.entityNodes.get(key);
    if (!node) {
      node = new Container();
      const g = new Graphics();
      g.ellipse(0, 10, 20, 8).fill({ color: 0x090c14, alpha: 0.5 });
      g.moveTo(-15, 10).lineTo(-10, -30).lineTo(10, -30).lineTo(15, 10).stroke({ color: 0x4b311d, width: 4.5 });
      g.moveTo(-10, -8).lineTo(10, -8).lineTo(6.5, -26).lineTo(-6.5, -26).closePath().fill(0xe4b24e).stroke({ color: 0x1b120c, width: 2 });
      node.addChild(g);
      const t = new Text({
        text: "Bell",
        style: {
          fontFamily: "Cinzel, Georgia, serif",
          fontSize: 9.5,
          fontWeight: "700",
          fill: "#f5d384",
          stroke: { color: "#121622", width: 2.8 },
        },
      });
      t.anchor.set(0.5);
      t.y = -40;
      node.addChild(t);
      this.ySortLayer.addChild(node);
      this.entityNodes.set(key, node);
    }
    node.x = bell.x;
    node.y = bell.y;
    node.zIndex = bell.y;
    node.rotation = bell.ringTimerMs > 0 ? Math.sin(this.diegeticTime * 36) * 0.22 : 0;
  }

  private syncNpcs(snapshot: WorldSnapshot): void {
    const npcs = snapshot.npcs ?? [];
    // Cap world speech bubbles to max 2 visible at once, prioritizing active/closest
    const barkCandidates = npcs
      .filter((n) => n.barkRemainingMs > 0 && n.bark.length > 0)
      .sort((a, b) => {
        const da = Math.hypot(a.x - snapshot.player.x, a.y - snapshot.player.y);
        const db = Math.hypot(b.x - snapshot.player.x, b.y - snapshot.player.y);
        return da - db;
      })
      .slice(0, 2);
    const activeBarkIds = new Set(barkCandidates.map((n) => n.id));
    const placedBarks: Array<{ x: number; y: number; w: number; h: number }> = [];

    for (const npc of npcs) {
      const key = `npc_${npc.id}`;
      let node = this.entityNodes.get(key);
      if (!node) {
        node = new Container();
        const shadow = new Graphics();
        shadow.ellipse(0, 4, 21, 9).fill({ color: 0x0a0d16, alpha: 0.58 });
        node.addChild(shadow);

        const tex = this.textures.get(`npc_${npc.id}.png`);
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 0.92);
          const targetH = npc.id === "child" ? 66 : 80;
          fitSpriteHeight(sp, tex, targetH);
          node.addChild(sp);
          this.entitySprites.set(key, sp);
          this.spriteBaseScales.set(key, sp.scale.y);
        } else {
          node.addChild(this.buildProceduralNpcGraphic(npc.id));
        }

        const role = new Text({
          text: npc.roleName,
          style: {
            fontFamily: "Crimson Pro, Georgia, serif",
            fontSize: 10.5,
            fontWeight: "700",
            fill: this.theme.palette.parchment,
            stroke: { color: "#121622", width: 2.8 },
          },
        });
        role.anchor.set(0.5);
        role.y = 14;
        node.addChild(role);

        const badge = new Graphics();
        node.addChild(badge);
        this.kioskPips.set(key, badge);

        // Barks & '?' runes live cleanly above the twilight lightmap
        const barkBg = new Graphics();
        const barkTxt = new Text({
          text: "",
          style: {
            fontFamily: "IM Fell English, Georgia, serif",
            fontSize: 11.5,
            fill: "#1f1812",
            wordWrap: true,
            wordWrapWidth: 162,
            align: "center",
          },
        });
        barkTxt.anchor.set(0.5, 1);
        this.barkLayer.addChild(barkBg, barkTxt);
        this.barkBgs.set(key, barkBg);
        this.barkTexts.set(key, barkTxt);

        const rune = new Text({
          text: "?",
          style: {
            fontFamily: "Cinzel, Georgia, serif",
            fontSize: 24,
            fontWeight: "900",
            fill: "#f8c75e",
            stroke: { color: "#141016", width: 4 },
          },
        });
        rune.anchor.set(0.5);
        this.barkLayer.addChildAt(rune, 0);
        this.runeTexts.set(key, rune);

        this.ySortLayer.addChild(node);
        this.entityNodes.set(key, node);
      }

      const moving = npc.mode !== "gasp" && npc.mode !== "gossip";
      const bob = Math.abs(Math.sin(npc.bobPhase)) * (moving ? 3.2 : 0.8);
      node.x = npc.x;
      node.y = npc.y - bob;
      node.zIndex = npc.y;

      const sp = this.entitySprites.get(key);
      const baseScale = this.spriteBaseScales.get(key);
      if (sp && baseScale) {
        const breathe = 1 + Math.sin(this.diegeticTime * 3.1 + npc.bobPhase) * 0.02;
        sp.scale.set(
          (npc.facingX < -0.1 ? -1 : 1) * baseScale,
          baseScale * breathe,
        );
      }

      const badge = this.kioskPips.get(key);
      if (badge) {
        badge.clear();
        if (npc.hypothesis !== "MUNDANE" && npc.conviction > 0.1) {
          const hCol = hexToNum(getHypothesisColor(this.theme, npc.hypothesis));
          const by = npc.id === "child" ? -64 : -76;
          badge
            .circle(0, by, npc.isBeliever ? 7.5 : 5.5)
            .fill(hCol)
            .stroke({ color: npc.isBeliever ? 0xfff5d8 : 0x161214, width: npc.isBeliever ? 2.5 : 1.5 });
        }
      }

      const rune = this.runeTexts.get(key);
      if (rune) {
        rune.visible = npc.questionRuneTimerMs > 0;
        rune.x = npc.x;
        rune.y = npc.y - bob - (npc.id === "child" ? 72 : 86) - Math.sin(this.diegeticTime * 11) * 3;
      }

      const bTxt = this.barkTexts.get(key);
      const bBg = this.barkBgs.get(key);
      if (bTxt && bBg) {
        const showBark = activeBarkIds.has(npc.id);
        bTxt.visible = showBark;
        bBg.visible = showBark;
        if (showBark) {
          bTxt.text = npc.bark;
          const bw = Math.min(184, bTxt.width + 18);
          const bh = bTxt.height + 10;

          // Keep bark inside safe viewport (away from right Village Mind Ledger drawer)
          const drawerMarginWorld = snapshot.drawerOpen ? (this.viewW * 0.34 + 20) / this.camZoom : 28 / this.camZoom;
          const maxWorldX = this.camX + this.viewW / (2 * this.camZoom) - drawerMarginWorld - bw / 2;
          const minWorldX = this.camX - this.viewW / (2 * this.camZoom) + 28 / this.camZoom + bw / 2;
          let bx = Math.max(minWorldX, Math.min(maxWorldX, npc.x));
          let by = npc.y - bob - (npc.id === "child" ? 74 : 88);

          // Resolve vertical collisions with already placed bark
          for (const prev of placedBarks) {
            const overlapX = Math.abs(bx - prev.x) < (bw + prev.w) * 0.5 + 8;
            const overlapY = Math.abs(by - bh / 2 - (prev.y - prev.h / 2)) < (bh + prev.h) * 0.5 + 8;
            if (overlapX && overlapY) {
              by = prev.y - prev.h - 12;
            }
          }
          placedBarks.push({ x: bx, y: by, w: bw, h: bh });

          bTxt.x = bx;
          bTxt.y = by;
          bBg.clear();
          bBg
            .roundRect(bx - bw / 2, by - bh + 4, bw, bh, 7)
            .fill(hexToNum(this.theme.palette.parchment))
            .stroke({ color: 0x2b2016, width: 2.2 });
        }
      }
    }
  }

  private buildProceduralNpcGraphic(id: NpcId): Graphics {
    const g = new Graphics();
    const tunicColors: Record<NpcId, number> = {
      baker: 0xd9cbb0,
      child: 0x6f97b0,
      guard: 0x875447,
      merchant: 0x7c4f78,
      blacksmith: 0x4b4440,
      innkeeper: 0x5c7c4e,
    };
    g.roundRect(-12, -26, 24, 30, 7).fill(tunicColors[id]).stroke({ color: 0x160f0a, width: 2 });
    g.circle(0, -34, 10).fill(0xe4bfa0).stroke({ color: 0x160f0a, width: 2 });
    return g;
  }

  private syncHunter(snapshot: WorldSnapshot): void {
    const hunters = snapshot.hunters ?? (snapshot.hunter ? [snapshot.hunter] : []);
    const activeKeys = new Set<string>();

    for (let idx = 0; idx < hunters.length; idx++) {
      const hunter = hunters[idx];
      const key = `actor_hunter_${idx}`;
      activeKeys.add(key);
      let node = this.entityNodes.get(key);
      if (!node) {
        node = new Container();
        const shadow = new Graphics();
        shadow.ellipse(0, 5, 24, 10).fill({ color: 0x080b12, alpha: 0.6 });
        node.addChild(shadow);

        const tex = this.textures.get("npc_hunter.png");
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 0.92);
          fitSpriteHeight(sp, tex, 88);
          node.addChild(sp);
          this.entitySprites.set(key, sp);
          this.spriteBaseScales.set(key, sp.scale.y);
        } else {
          const g = new Graphics();
          g.roundRect(-14, -30, 28, 34, 6).fill(0x2e2120).stroke({ color: 0x0c0807, width: 2.5 });
          node.addChild(g);
        }

        const roleLabel =
          hunter.archetype === "captain"
            ? "Captain"
            : hunter.archetype === "trapper"
              ? "Trapper"
              : hunter.archetype === "sentinel"
                ? "Sentinel"
                : "Hunter";
        const tag = new Text({
          text: roleLabel,
          style: {
            fontFamily: "Cinzel, Georgia, serif",
            fontSize: 10,
            fontWeight: "900",
            fill: hunter.archetype === "trapper" ? "#72d8e8" : hunter.archetype === "sentinel" ? "#f6d27a" : "#f59d7a",
            stroke: { color: "#121622", width: 3 },
          },
        });
        tag.label = "hunter_role_tag";
        tag.anchor.set(0.5);
        tag.y = 16;
        node.addChild(tag);

        const gear = new Graphics();
        node.addChild(gear);
        this.kioskPips.set(key, gear);

        this.ySortLayer.addChild(node);
        this.entityNodes.set(key, node);
      }

      const roleTag = node.getChildByLabel("hunter_role_tag") as Text | null;
      if (roleTag) {
        const expectedRole =
          hunter.archetype === "captain"
            ? "Captain"
            : hunter.archetype === "trapper"
              ? "Trapper"
              : hunter.archetype === "sentinel"
                ? "Sentinel"
                : "Hunter";
        if (roleTag.text !== expectedRole) {
          roleTag.text = expectedRole;
          roleTag.style.fill =
            hunter.archetype === "trapper" ? "#72d8e8" : hunter.archetype === "sentinel" ? "#f6d27a" : "#f59d7a";
        }
      }

      node.visible = true;
      const bob = Math.abs(Math.sin(hunter.bobPhase)) * 3;
      node.x = hunter.x;
      node.y = hunter.y - bob;
      node.zIndex = hunter.y;

      const sp = this.entitySprites.get(key);
      const baseScale = this.spriteBaseScales.get(key);
      if (sp && baseScale) {
        sp.scale.set((hunter.facingX < -0.1 ? -1 : 1) * baseScale, baseScale);
      }

      const gear = this.kioskPips.get(key);
      if (gear) {
        gear.clear();
        if (hunter.mode === "stunned") {
          gear.circle(0, -86, 8).stroke({ color: 0xf4cf76, width: 2.6 });
        } else if ((hunter.hornActiveMs ?? 0) > 0) {
          gear.circle(0, -88, 10).stroke({ color: 0xffd060, width: 3 });
        } else if (hunter.equippedCounter !== "NONE") {
          gear.circle(0, -86, 6.5).fill(0xe86428).stroke({ color: 0xfff3d0, width: 2.2 });
        } else if (hunter.alertProgress > 0.05) {
          gear.roundRect(-18, -92, 36, 5.5, 2).fill(0x161c28);
          gear.roundRect(-17, -91, 34 * hunter.alertProgress, 3.5, 2).fill(0xe86428);
        }
      }
    }

    // Hide any unused Hunter nodes from prior scenes
    for (const [key, node] of this.entityNodes.entries()) {
      if ((key === "actor_hunter" || key.startsWith("actor_hunter_")) && !activeKeys.has(key)) {
        node.visible = false;
      }
    }
  }

  private syncPlayer(snapshot: WorldSnapshot): void {
    const p = snapshot.player;
    const key = "actor_player";
    let node = this.entityNodes.get(key);
    if (!node) {
      node = new Container();

      // Warm candle-gold rim glow halo + soft contact shadow so imp pops off twilight cobbles
      const glow = new Graphics();
      node.addChild(glow);
      this.playerGlow = glow;

      const shadow = new Graphics();
      shadow.ellipse(0, 5, 22, 9).fill({ color: 0x070a12, alpha: 0.62 });
      node.addChild(shadow);

      const body = new Container();
      body.label = "player_body";
      node.addChild(body);

      const squeakLbl = new Text({
        text: "*meep!*",
        style: {
          fontFamily: "IM Fell English, Georgia, serif",
          fontSize: 13.5,
          fontStyle: "italic",
          fill: "#fff3d6",
          stroke: { color: "#121622", width: 3 },
        },
      });
      squeakLbl.anchor.set(0.5);
      squeakLbl.y = -76;
      node.addChild(squeakLbl);
      this.runeTexts.set(key, squeakLbl);

      this.ySortLayer.addChild(node);
      this.entityNodes.set(key, node);
    }

    const body = node.getChildByLabel("player_body") as Container;
    const desiredFormKey = p.activePower
      ? `protagonist_${p.activePower.toLowerCase()}.png`
      : "protagonist_base.png";
    const stateTag = `${desiredFormKey}:${this.textures.has(desiredFormKey) ? "img" : "vec"}`;
    if (node.label !== stateTag) {
      node.label = stateTag;
      body.removeChildren();
      const tex = this.textures.get(desiredFormKey);
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5, 0.92);
        fitSpriteHeight(sp, tex, p.activePower ? 80 : 72);
        body.addChild(sp);
      } else {
        body.addChild(this.buildProceduralPlayerGraphic(p.activePower));
      }
    }

    if (this.playerGlow) {
      const haloCol = p.activePower
        ? hexToNum(getHypothesisColor(this.theme, p.activePower))
        : 0xf4b652;
      const pulse = 0.85 + 0.15 * Math.sin(this.diegeticTime * 5.2);
      this.playerGlow.clear();
      this.playerGlow
        .ellipse(0, -18, 34 * pulse, 26 * pulse)
        .fill({ color: haloCol, alpha: p.hidden ? 0.08 : 0.24 });
      this.playerGlow
        .ellipse(0, 4, 27 * pulse, 12 * pulse)
        .stroke({ color: haloCol, width: 2, alpha: p.hidden ? 0.15 : 0.45 });
    }

    const bob = Math.abs(Math.sin(p.bobPhase ?? 0)) * 3.8;
    const lift = p.z * 28;
    node.x = p.x;
    node.y = p.y - bob - lift;
    node.zIndex = p.y + (p.z > 0.3 ? 120 : 0);
    body.scale.set(
      (p.facingX < -0.1 ? -1 : 1) * (1 / Math.max(0.75, p.squash ?? 1)),
      p.squash ?? 1,
    );
    body.alpha = p.hidden ? 0.32 : p.inCrowdBlend ? 0.6 : 1;

    const squeak = this.runeTexts.get(key);
    if (squeak) {
      squeak.visible = (p.squeakLabelTimerMs ?? 0) > 0;
    }
  }

  private buildProceduralPlayerGraphic(power: PowerType | null): Graphics {
    const g = new Graphics();
    const accent = power ? hexToNum(getHypothesisColor(this.theme, power)) : hexToNum(this.theme.palette.accent);
    g.roundRect(-14, -28, 28, 30, 10).fill(0x221d1a).stroke({ color: 0x0b0806, width: 2 });
    g.circle(-5, -18, 3.2).fill(accent);
    g.circle(5, -18, 3.2).fill(accent);
    return g;
  }

  private drawWhispers(snapshot: WorldSnapshot): void {
    this.whisperLayer.clear();
    for (const w of snapshot.activeWhispers ?? []) {
      const col = hexToNum(getHypothesisColor(this.theme, w.power));
      const t = Math.min(1, w.ageMs / w.durationMs);
      const alpha = Math.sin(t * Math.PI) * 0.94;
      const mx = (w.fromX + w.toX) / 2;
      const my = Math.min(w.fromY, w.toY) - 58 - Math.sin(this.diegeticTime * 6) * 8;

      this.whisperLayer
        .moveTo(w.fromX, w.fromY)
        .bezierCurveTo(mx - 20, my, mx + 20, my, w.toX, w.toY)
        .stroke({ color: col, width: 8, alpha: alpha * 0.28 });
      this.whisperLayer
        .moveTo(w.fromX, w.fromY)
        .bezierCurveTo(mx - 20, my, mx + 20, my, w.toX, w.toY)
        .stroke({ color: col, width: 3, alpha });

      const p = (this.diegeticTime * 1.4) % 1;
      const inv = 1 - p;
      const bx = inv * inv * w.fromX + 2 * inv * p * mx + p * p * w.toX;
      const by = inv * inv * w.fromY + 2 * inv * p * my + p * p * w.toY;
      this.whisperLayer.circle(bx, by, 5).fill({ color: 0xfff5d8, alpha });
    }
  }

  private drawEffects(snapshot: WorldSnapshot): void {
    this.fxLayer.clear();
    for (const r of snapshot.acousticRings ?? []) {
      this.fxLayer
        .circle(r.x, r.y, r.radius)
        .stroke({ color: hexToNum(r.color), width: 3.2, alpha: r.alpha });
    }

    for (const b of snapshot.powerBursts ?? []) {
      const ratio = Math.max(0, b.lifeMs / b.maxLifeMs);
      const col = hexToNum(getHypothesisColor(this.theme, b.power));
      if (b.power === "FIRE_BREATH") {
        const base = Math.atan2(b.dirY, b.dirX);
        const reach = 152 * (1.2 - ratio * 0.35);
        this.fxLayer.moveTo(b.x, b.y - 14);
        this.fxLayer.arc(b.x, b.y - 14, reach, base - 0.56, base + 0.56);
        this.fxLayer.closePath().fill({ color: col, alpha: ratio * 0.65 });
        this.fxLayer.moveTo(b.x, b.y - 14);
        this.fxLayer.arc(b.x, b.y - 14, reach * 0.62, base - 0.3, base + 0.3);
        this.fxLayer.closePath().fill({ color: 0xfff2ba, alpha: ratio * 0.68 });
      } else {
        this.fxLayer
          .circle(b.x, b.y, 35 + (1 - ratio) * 72)
          .stroke({ color: col, width: 4, alpha: ratio * 0.85 });
      }
    }

    for (const p of snapshot.particles ?? []) {
      this.fxLayer
        .circle(p.x, p.y, p.size)
        .fill({ color: hexToNum(p.color), alpha: p.alpha * 0.9 });
    }
  }

  private drawInteractPrompt(snapshot: WorldSnapshot): void {
    if (!this.promptBg || !this.promptText) return;
    const hint = snapshot.nearestInteractable;
    if (!hint || snapshot.phase !== "playing") {
      this.promptBg.visible = false;
      this.promptText.visible = false;
      return;
    }
    this.promptBg.visible = true;
    this.promptText.visible = true;
    this.promptText.text = `[${hint.key}] ${hint.label}`;
    this.promptText.anchor.set(0.5);

    // Place pill cleanly below the prop so it never overlaps NPC nameplates above it
    let py = hint.y + 38;
    const npcs = snapshot.npcs ?? [];
    const collidesNpc = npcs.some(
      (n) => Math.abs(n.x - hint.x) < 92 && Math.abs(n.y + 14 - py) < 26,
    );
    if (collidesNpc) {
      py = hint.y + 62;
    }

    this.promptText.x = hint.x;
    this.promptText.y = py;
    const pw = this.promptText.width + 20;
    const ph = 24;
    this.promptBg.clear();
    this.promptBg
      .roundRect(hint.x - pw / 2, py - ph / 2, pw, ph, 4)
      .fill(hexToNum(this.theme.palette.parchment))
      .stroke({ color: 0x2b2016, width: 2.2 });
  }

  private updateCamera(snapshot: WorldSnapshot, simDt: number): void {
    const worldW = snapshot.map?.width ?? 1680;
    const worldH = snapshot.map?.height ?? 1120;
    const minCoverZoom = Math.max(
      1.0,
      (this.viewW + 18) / worldW,
      (this.viewH + 18) / worldH,
    );

    let targetX = snapshot.player.x;
    let targetY = snapshot.player.y;
    const cin = snapshot.posterCinematic;
    if (cin && cin.active) {
      const weight = evaluateWhipPanWeight(cin.progress);
      targetX = snapshot.player.x + (cin.kioskX - snapshot.player.x) * weight;
      targetY = snapshot.player.y + (cin.kioskY - snapshot.player.y) * weight;
      this.targetZoom = Math.max(minCoverZoom, 1.06 + weight * 0.3);
    } else if (this.eavesdropActive || snapshot.eavesdropActive) {
      this.targetZoom = Math.max(minCoverZoom, 1.28);
    } else if (snapshot.phase === "title") {
      targetX = 580;
      targetY = 390;
      this.targetZoom = Math.max(minCoverZoom, 1.04);
    } else {
      this.targetZoom = Math.max(minCoverZoom, 1.06);
    }

    const lerp = Math.min(1, Math.max(0.08, simDt * 8));
    this.camX += (targetX - this.camX) * lerp;
    this.camY += (targetY - this.camY) * lerp;
    this.camZoom += (this.targetZoom - this.camZoom) * Math.min(1, lerp * 1.1);
    this.camZoom = Math.max(minCoverZoom, this.camZoom);

    const shake = snapshot.cameraShake ?? 0;
    const sx = shake > 0.2 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0.2 ? (Math.random() - 0.5) * shake : 0;

    const scaledW = worldW * this.camZoom;
    const scaledH = worldH * this.camZoom;
    const rawTx = this.viewW / 2 - this.camX * this.camZoom + sx;
    const rawTy = this.viewH / 2 - this.camY * this.camZoom + sy;

    const tx =
      scaledW <= this.viewW
        ? (this.viewW - scaledW) / 2
        : Math.max(this.viewW - scaledW, Math.min(0, rawTx));
    const ty =
      scaledH <= this.viewH
        ? (this.viewH - scaledH) / 2
        : Math.max(this.viewH - scaledH, Math.min(0, rawTy));

    // Sync clamped camera center back so bark clamping matches screen edges exactly
    this.camX = (this.viewW / 2 - tx) / this.camZoom;
    this.camY = (this.viewH / 2 - ty) / this.camZoom;

    this.worldContainer.scale.set(this.camZoom);
    this.worldContainer.x = tx;
    this.worldContainer.y = ty;
  }

  private updateLightmap(snapshot: WorldSnapshot): void {
    if (!this.lightCtx || !this.lightCanvas || !this.lightTexture || !snapshot.map) return;
    const ctx = this.lightCtx;
    const sw = this.lightCanvas.width;
    const sh = this.lightCanvas.height;
    const sx = sw / snapshot.map.width;
    const sy = sh / snapshot.map.height;

    // Cool twilight soot-slate blue veil (#161C28) contrasting amber lantern pools!
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, sw, sh);
    ctx.fillStyle = "rgba(22, 28, 40, 0.54)";
    ctx.fillRect(0, 0, sw, sh);

    ctx.globalCompositeOperation = "destination-out";
    const punchLight = (x: number, y: number, radius: number, strength = 0.96) => {
      const lx = x * sx;
      const ly = y * sy;
      const lr = radius * sx;
      const grad = ctx.createRadialGradient(lx, ly, lr * 0.08, lx, ly, lr);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(0.55, `rgba(0,0,0,${strength * 0.62})`);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.fill();
    };

    for (const lamp of snapshot.map.lanterns) {
      const flicker = 0.92 + Math.sin(this.diegeticTime * 5.2 + lamp.phase) * 0.07;
      punchLight(lamp.x, lamp.y, lamp.radius * 1.15 * flicker, 0.96 * lamp.intensity);
    }

    // Crisp rim halo around player so horned imp pops cleanly anywhere
    punchLight(snapshot.player.x, snapshot.player.y, 195, 0.92);

    // Light around Hunter counter racks so player always spots them cleanly
    punchLight(1026, 256, 175, 0.72);

    for (const ex of snapshot.exits ?? []) {
      if (ex.unlocked) {
        punchLight(ex.x + ex.w / 2, ex.y + ex.h / 2, 170, 0.98);
      }
    }

    this.lightTexture.source.update();
  }

  private drawVariantOverlay(snapshot: WorldSnapshot): void {
    if (!this.overlayCtx || !this.overlayCanvas) return;
    const ctx = this.overlayCtx;
    ctx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);

    ctx.save();
    ctx.translate(this.worldContainer.x, this.worldContainer.y);
    ctx.scale(this.camZoom, this.camZoom);
    this.hooks.renderOverlay?.(ctx, snapshot);
    ctx.restore();

    // Cool soot-slate framing vignette
    const vig = ctx.createRadialGradient(
      this.viewW / 2,
      this.viewH / 2,
      Math.min(this.viewW, this.viewH) * 0.34,
      this.viewW / 2,
      this.viewH / 2,
      Math.max(this.viewW, this.viewH) * 0.74,
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(12, 16, 26, 0.48)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
  }

  public dispose(): void {
    this.disposed = true;
    this.textures.clear();
    if (this.overlayCanvas?.parentElement) {
      this.overlayCanvas.parentElement.removeChild(this.overlayCanvas);
    }
    if (this.app) {
      if (this.app.canvas.parentElement) {
        this.app.canvas.parentElement.removeChild(this.app.canvas);
      }
      this.app.destroy(true);
      this.app = null;
    }
    this.lightTexture?.destroy(true);
    this.lightTexture = null;
    this.underlayTexture?.destroy(true);
    this.underlayTexture = null;
    this.washTexture?.destroy(true);
    this.washTexture = null;
  }
}
