import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import {
  Background,
  GoogleGenAI,
  type GenerateContentResponse,
} from "@google/genai";
import { getThemePack, THEME_IDS } from "../packages/shared/src/themes/index.js";
import type { NpcId, PowerType, PropId, ThemeId, ThemePack } from "../packages/shared/src/schemas.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const LOCK_PATH = "/tmp/wanted-genai-img.lock";
const LOCK_STALE_MS = 360_000;
const LOCK_WAIT_POLL_MS = 750;
const LOCK_MAX_WAIT_MS = 2_400_000;
const BACKOFF_BASE_MS = [2_000, 4_000, 8_000, 16_000] as const;

const IMAGE_MODEL = "gemini-nano-banana-3";
const MUSIC_MODEL = "lyria-3-clip-preview";
const TTS_MODEL = "gemini-3.8-flash-lite-tts";

type ImageSize = "1K" | "2K";

interface LockRecord {
  pid: number;
  createdAtMs: number;
}

interface PngInfo {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  hasAlphaChannel: boolean;
  cornerAlphas: number[] | null;
  transparentCornerCount: number | null;
}

interface AssetSpec {
  filename: string;
  aspectRatio: "1:1" | "3:4";
  transparent: boolean;
  prompt: string;
}

interface CliArgs {
  bakeoff: boolean;
  anchor: boolean;
  sprites: boolean;
  audio: boolean;
  optimizeOnly: boolean;
  noOptimize: boolean;
  force: boolean;
  theme: ThemeId;
  size: ImageSize;
  only: Set<string> | null;
}

const BAKEOFF_PROMPTS: Record<string, Record<"anchor-a" | "anchor-b" | "anchor-c", string>> = {
  "v1-medieval": {
    "anchor-a":
      "Warm hand-painted Grimms' storybook woodcut gouache style-anchor sheet, overhead 3/4 isometric medieval village courtyard of Oakhaven at twilight, visible brush texture, dark soot-slate village lit by glowing amber tallow lanterns, timber gables, flour sacks, iron weapon rack, chunky readable miniature silhouettes, featuring a tiny fluffy horned black soot creature with glowing golden eyes and flowing crimson scarf in the lower center, cohesive warm parchment highlights, zero text, zero letters, zero UI.",
    "anchor-b":
      "Ink-wash and warm parchment tabletop diorama style-anchor sheet, overhead 3/4 isometric European folk-tale village courtyard at dusk, crisp sepia crosshatching, deep umber shadows, candle-gold rim highlights, charming crooked timber architecture, stacked flour sacks, hanging oil lanterns, iron anvil rack, featuring a tiny horned black puff creature with glowing golden eyes and a fluttering red scarf in the courtyard, cohesive picturebook palette, zero text, zero letters, zero UI.",
    "anchor-c":
      "Candlelit oil-painted miniature village style-anchor sheet in Chiaroscuro tabletop theater aesthetic, overhead 3/4 isometric medieval courtyard at twilight, rich impasto cobblestone and weathered timber, warm amber key light against cool soot-slate mist, exaggerated storybook proportions, lantern posts, flour sacks, iron rack, featuring a tiny fluffy horned black imp with glowing golden eyes and fluttering crimson scarf, dramatic rim lighting, zero text, zero letters, zero UI.",
  },
};

function parseArgs(argv: string[]): CliArgs {
  let bakeoff = false;
  let anchor = false;
  let sprites = false;
  let audio = false;
  let optimizeOnly = false;
  let noOptimize = false;
  let force = false;
  let themeRaw = "v1-medieval";
  let sizeRaw = "2K";
  let only: Set<string> | null = null;

  for (const arg of argv) {
    if (arg === "--bakeoff") bakeoff = true;
    else if (arg === "--anchor") anchor = true;
    else if (arg === "--sprites") sprites = true;
    else if (arg === "--audio") audio = true;
    else if (arg === "--optimize-only") optimizeOnly = true;
    else if (arg === "--no-optimize") noOptimize = true;
    else if (arg === "--force") force = true;
    else if (arg.startsWith("--theme=")) themeRaw = arg.slice("--theme=".length).trim();
    else if (arg.startsWith("--size=")) sizeRaw = arg.slice("--size=".length).trim().toUpperCase();
    else if (arg.startsWith("--only=")) {
      const items = arg
        .slice("--only=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => (s.endsWith(".png") ? s : `${s}.png`));
      if (items.length > 0) only = new Set(items);
    } else if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    } else {
      throw new Error(`Unknown CLI flag: ${arg}`);
    }
  }

  if (!THEME_IDS.includes(themeRaw as ThemeId)) {
    throw new Error(`Invalid --theme=${themeRaw}. Expected one of: ${THEME_IDS.join(", ")}`);
  }
  if (sizeRaw !== "1K" && sizeRaw !== "2K") {
    throw new Error(`Invalid --size=${sizeRaw}. Expected 1K or 2K.`);
  }
  if (!bakeoff && !anchor && !sprites && !audio && !optimizeOnly) {
    printUsage();
    process.exit(1);
  }

  return {
    bakeoff,
    anchor,
    sprites,
    audio,
    optimizeOnly,
    noOptimize,
    force,
    theme: themeRaw as ThemeId,
    size: sizeRaw,
    only,
  };
}

function printUsage(): void {
  console.log(`Usage: npx tsx scripts/gen-assets.ts [flags]
  --bakeoff --theme=v1-medieval            Generate 3 competing 16:9 2K style anchors into apps/web/assets-bakeoff/<theme>/
  --anchor --theme=<id> [--force]          Generate 16:9 1K master style-anchor into assets-bakeoff/<id>/ and copy to public/assets/<id>/
  --sprites --theme=<id> [--only=a,b] [--size=1K|2K] [--force] [--no-optimize]
                                           Generate style-locked RGBA sprites, tiles, and poster frames (auto-optimized via PIL)
  --optimize-only --theme=<id> [--only=a,b]
                                           Scrub faint alpha, tight-crop RGBA sprites (6% pad -> 512x512), resize tiles/posters/anchor
  --audio [--force]                        Probe optional Lyria 3 clips and Gemini TTS gasp stingers (graceful skip)`);
}

function createClient(): GoogleGenAI {
  const project = process.env.GOOGLE_CLOUD_PROJECT || "gemini-sprints26hyd-1327";
  return new GoogleGenAI({
    enterprise: true,
    project,
    location: "global",
    httpOptions: { timeout: 300_000 },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ESRCH") return false;
    // EPERM or other error implies the process exists.
    return true;
  }
}

function readLockFile(): LockRecord | null {
  try {
    const raw = fs.readFileSync(LOCK_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<LockRecord>;
    if (typeof parsed.pid === "number" && typeof parsed.createdAtMs === "number") {
      return { pid: parsed.pid, createdAtMs: parsed.createdAtMs };
    }
    return null;
  } catch {
    return null;
  }
}

function tryReclaimStaleLock(): boolean {
  const existing = readLockFile();
  if (!existing) {
    // Check file mtime if JSON is unreadable/corrupt; only reclaim if stale.
    try {
      const stat = fs.statSync(LOCK_PATH);
      if (Date.now() - stat.mtimeMs >= LOCK_STALE_MS) {
        fs.unlinkSync(LOCK_PATH);
        return true;
      }
    } catch {
      return true;
    }
    return false;
  }

  const ageMs = Date.now() - existing.createdAtMs;
  const dead = !isPidAlive(existing.pid);
  if (ageMs >= LOCK_STALE_MS || dead) {
    try {
      // Re-verify content hasn't changed before unlinking.
      const check = readLockFile();
      if (check && check.pid === existing.pid && check.createdAtMs === existing.createdAtMs) {
        fs.unlinkSync(LOCK_PATH);
        console.log(
          `[lock] Reclaimed stale lock (pid=${existing.pid}, ageMs=${ageMs}, dead=${dead})`,
        );
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

async function withFileLock<T>(fn: () => Promise<T>): Promise<T> {
  const waitStartMs = Date.now();
  let mine: LockRecord = { pid: process.pid, createdAtMs: waitStartMs };
  let acquired = false;

  while (!acquired) {
    try {
      const fd = fs.openSync(LOCK_PATH, "wx");
      mine = { pid: process.pid, createdAtMs: Date.now() };
      try {
        fs.writeFileSync(fd, JSON.stringify(mine), "utf8");
      } finally {
        fs.closeSync(fd);
      }
      acquired = true;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "EEXIST") throw err;
      if (tryReclaimStaleLock()) continue;
      if (Date.now() - waitStartMs > LOCK_MAX_WAIT_MS) {
        throw new Error(`Timed out waiting for image generation lock at ${LOCK_PATH}`);
      }
      const jitterMs = 100 + Math.floor(Math.random() * 250);
      await sleep(LOCK_WAIT_POLL_MS + jitterMs);
    }
  }

  try {
    return await fn();
  } finally {
    const current = readLockFile();
    if (current && current.pid === mine.pid && current.createdAtMs === mine.createdAtMs) {
      try {
        fs.unlinkSync(LOCK_PATH);
      } catch {
        // Already removed.
      }
    }
  }
}

function isQuotaOr429Error(err: unknown): boolean {
  const message = formatError(err);
  const status = (err as { status?: number; code?: number | string })?.status;
  const code = (err as { status?: number; code?: number | string })?.code;
  return (
    status === 429 ||
    code === 429 ||
    code === "RESOURCE_EXHAUSTED" ||
    /\b429\b|RESOURCE_EXHAUSTED|quota|rate limit|Too Many Requests/i.test(message)
  );
}

function formatError(err: unknown): string {
  if (err instanceof Error) {
    const extra = err as Error & { status?: number; code?: unknown; details?: unknown };
    const meta: string[] = [];
    if (extra.status !== undefined) meta.push(`status=${extra.status}`);
    if (extra.code !== undefined) meta.push(`code=${String(extra.code)}`);
    return `${err.message}${meta.length > 0 ? ` (${meta.join(", ")})` : ""}`;
  }
  return String(err);
}

async function withBackoff<T>(label: string, fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: unknown) {
      if (!isQuotaOr429Error(err) || attempt >= BACKOFF_BASE_MS.length) {
        throw err;
      }
      const base = BACKOFF_BASE_MS[attempt];
      const jitter = Math.floor(Math.random() * 600);
      const waitMs = base + jitter;
      attempt += 1;
      console.warn(
        `[retry] ${label} hit 429/quota (attempt ${attempt}/${BACKOFF_BASE_MS.length}), sleeping ${waitMs}ms: ${formatError(err)}`,
      );
      await sleep(waitMs);
    }
  }
}

function extractImageBytes(res: GenerateContentResponse): { bytes: Buffer; mimeType: string } {
  const candidates = res.candidates ?? [];
  for (const candidate of candidates) {
    const parts = candidate.content?.parts ?? [];
    for (const part of parts) {
      if (part.thought) continue;
      const inline = part.inlineData;
      if (inline?.data) {
        const mimeType = inline.mimeType || "image/png";
        return { bytes: Buffer.from(inline.data, "base64"), mimeType };
      }
    }
  }
  const textSnippet = res.text ? ` (text: ${res.text.slice(0, 200)})` : "";
  throw new Error(`No non-thought inlineData image returned from ${IMAGE_MODEL}${textSnippet}`);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function inspectPng(buf: Buffer): PngInfo {
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(pngSig)) {
    throw new Error("Output buffer is not a valid PNG (missing PNG signature)");
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) break;

    if (type === "IHDR") {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf.readUInt8(dataStart + 8);
      colorType = buf.readUInt8(dataStart + 9);
      interlace = buf.readUInt8(dataStart + 12);
    } else if (type === "IDAT") {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  const hasAlphaChannel = colorType === 6 || colorType === 4;
  let cornerAlphas: number[] | null = null;
  let transparentCornerCount: number | null = null;

  // Decode non-interlaced 8-bit RGBA (colorType 6) scanlines to verify true alpha corners.
  if (colorType === 6 && bitDepth === 8 && interlace === 0 && width > 0 && height > 0 && idatChunks.length > 0) {
    const raw = zlib.inflateSync(Buffer.concat(idatChunks));
    const bpp = 4;
    const stride = width * bpp;
    const recon = Buffer.alloc(height * stride);
    let srcOffset = 0;

    for (let y = 0; y < height; y++) {
      const filter = raw[srcOffset++];
      const rowOffset = y * stride;
      const prevRowOffset = (y - 1) * stride;

      for (let x = 0; x < stride; x++) {
        const xVal = raw[srcOffset++];
        const a = x >= bpp ? recon[rowOffset + x - bpp] : 0;
        const b = y > 0 ? recon[prevRowOffset + x] : 0;
        const c = x >= bpp && y > 0 ? recon[prevRowOffset + x - bpp] : 0;

        let out = xVal;
        if (filter === 1) out = (xVal + a) & 0xff;
        else if (filter === 2) out = (xVal + b) & 0xff;
        else if (filter === 3) out = (xVal + Math.floor((a + b) / 2)) & 0xff;
        else if (filter === 4) out = (xVal + paethPredictor(a, b, c)) & 0xff;
        recon[rowOffset + x] = out;
      }
    }

    const alphaAt = (px: number, py: number): number => recon[py * stride + px * bpp + 3];
    cornerAlphas = [
      alphaAt(0, 0),
      alphaAt(width - 1, 0),
      alphaAt(0, height - 1),
      alphaAt(width - 1, height - 1),
    ];
    transparentCornerCount = cornerAlphas.filter((a) => a === 0).length;
  }

  return {
    width,
    height,
    bitDepth,
    colorType,
    hasAlphaChannel,
    cornerAlphas,
    transparentCornerCount,
  };
}

function buildSpriteManifest(theme: ThemePack): AssetSpec[] {
  const prefix = theme.spritePromptPrefix;
  const specs: AssetSpec[] = [
    {
      filename: "protagonist_base.png",
      aspectRatio: "1:1",
      transparent: true,
      prompt: `${prefix} Full-body character cutout of ${theme.protagonist.baseName}: ${theme.protagonist.baseVisual}. Neutral ready scamper pose, facing 3/4 front-right, transparent background.`,
    },
  ];

  const powerOrder: PowerType[] = ["FIRE_BREATH", "FLIGHT", "ARMOUR", "INVISIBILITY"];
  for (const power of powerOrder) {
    const form = theme.protagonist.forms[power];
    specs.push({
      filename: `protagonist_${power.toLowerCase()}.png`,
      aspectRatio: "1:1",
      transparent: true,
      prompt: `${prefix} Full-body character cutout of ${form.name} (transformed version of ${theme.protagonist.baseName}): ${form.visual}. Dynamic iconic silhouette facing 3/4 front-right, transparent background.`,
    });
  }

  const npcOrder: NpcId[] = ["baker", "child", "guard", "merchant", "blacksmith", "innkeeper"];
  for (const npcId of npcOrder) {
    const npc = theme.npcs[npcId];
    specs.push({
      filename: `npc_${npcId}.png`,
      aspectRatio: "1:1",
      transparent: true,
      prompt: `${prefix} Full-body villager character cutout in ${theme.settingName}: ${npc.roleName}. Distinct readable silhouette, folk costume and prop fitting their trade, standing 3/4 front-right, transparent background.`,
    });
  }

  specs.push({
    filename: "npc_hunter.png",
    aspectRatio: "1:1",
    transparent: true,
    prompt: `${prefix} Full-body imposing Hunter investigator character cutout in ${theme.settingName}: heavy hooded coat, brass lantern or search beacon, gear belt with pouches, determined hunched pursuit posture, facing 3/4 front-right, transparent background.`,
  });

  const propOrder: PropId[] = [
    "OIL_LANTERN",
    "FLOUR_SACK_STACK",
    "ANVIL_HOIST",
    "FIREWORK_CRATE",
    "CLOTH_AWNING_SPRING",
    "SMOKE_BRAZIER",
    "IRON_BARREL_RAMP",
  ];
  for (const propId of propOrder) {
    const prop = theme.props[propId];
    specs.push({
      filename: `prop_${propId.toLowerCase()}.png`,
      aspectRatio: "1:1",
      transparent: true,
      prompt: `${prefix} Single tabletop prop cutout in ${theme.settingName}: ${prop.label}. Physical details hinting at ${prop.sensoryTags.join(", ")}. Overhead 3/4 miniature angle, isolated subject, transparent background.`,
    });
  }

  specs.push(
    {
      filename: "tile_ground.png",
      aspectRatio: "1:1",
      transparent: false,
      prompt: `Seamless tileable top-down game ground texture matching the reference style of ${theme.settingName}, weathered paving stones/ground surface with subtle grit and muted dark base tone ${theme.palette.bg}, evenly lit with zero strong directional shadows, zero characters, zero props, zero text.`,
    },
    {
      filename: "tile_wall.png",
      aspectRatio: "1:1",
      transparent: false,
      prompt: `Seamless tileable wall and building facade masonry texture matching the reference style of ${theme.settingName}, weathered stone/timber construction in deep muted tones ${theme.palette.surface} with crisp ink crosshatching, evenly lit, zero characters, zero text.`,
    },
    {
      filename: "poster_base.png",
      aspectRatio: "3:4",
      transparent: false,
      prompt: `${theme.posterPromptStyle} Subject: mischievous silhouette of ${theme.protagonist.baseName} (${theme.protagonist.baseVisual}), framed with ornamental ink border, zero text, zero letters, zero numbers.`,
    },
  );

  for (const power of powerOrder) {
    const form = theme.protagonist.forms[power];
    specs.push({
      filename: `poster_${power.toLowerCase()}.png`,
      aspectRatio: "3:4",
      transparent: false,
      prompt: `${theme.posterPromptStyle} Subject: dramatic legend portrait of ${form.name} (${form.visual}), bold centered engraving composition inside vintage border, zero text, zero letters, zero numbers.`,
    });
  }

  return specs;
}

async function generateImageToFile(
  ai: GoogleGenAI,
  opts: {
    prompt: string;
    outPath: string;
    aspectRatio: "16:9" | "1:1" | "3:4";
    imageSize: ImageSize;
    transparent: boolean;
    referencePngBase64?: string;
    force: boolean;
    label: string;
  },
): Promise<{ skipped: boolean; bytesLen: number; png: PngInfo }> {
  if (!opts.force && fs.existsSync(opts.outPath)) {
    const existing = fs.readFileSync(opts.outPath);
    const png = inspectPng(existing);
    console.log(
      `[skip] ${opts.label} already exists (${existing.length} bytes, ${png.width}x${png.height}, colorType=${png.colorType})`,
    );
    return { skipped: true, bytesLen: existing.length, png };
  }

  fs.mkdirSync(path.dirname(opts.outPath), { recursive: true });

  const contents = opts.referencePngBase64
    ? [
        { inlineData: { data: opts.referencePngBase64, mimeType: "image/png" } },
        { text: opts.prompt },
      ]
    : opts.prompt;

  const result = await withFileLock(async () => {
    return await withBackoff(opts.label, async () => {
      const startedMs = Date.now();
      const response = await ai.models.generateContent({
        model: IMAGE_MODEL,
        contents,
        config: {
          responseModalities: ["IMAGE"],
          imageConfig: {
            aspectRatio: opts.aspectRatio,
            imageSize: opts.imageSize,
            background: opts.transparent ? Background.TRANSPARENT : Background.OPAQUE,
            imageOutputOptions: { mimeType: "image/png" },
          },
        },
      });
      const elapsedMs = Date.now() - startedMs;
      const { bytes, mimeType } = extractImageBytes(response);
      return { bytes, mimeType, elapsedMs };
    });
  });

  const png = inspectPng(result.bytes);
  fs.writeFileSync(opts.outPath, result.bytes);

  const alphaNote = opts.transparent
    ? ` alphaChannel=${png.hasAlphaChannel} cornerAlphas=${JSON.stringify(png.cornerAlphas)} transparentCorners=${png.transparentCornerCount}/4`
    : " opaque";

  console.log(
    `[ok] ${opts.label} -> ${path.relative(REPO_ROOT, opts.outPath)} (${result.bytes.length} bytes, ${png.width}x${png.height}, colorType=${png.colorType}, mime=${result.mimeType},${alphaNote}, ${result.elapsedMs}ms)`,
  );

  if (opts.transparent && (!png.hasAlphaChannel || (png.transparentCornerCount ?? 0) === 0)) {
    console.warn(
      `[warn] ${opts.label} expected transparent RGBA corners, got colorType=${png.colorType} cornerAlphas=${JSON.stringify(png.cornerAlphas)}`,
    );
  }

  return { skipped: false, bytesLen: result.bytes.length, png };
}

async function runBakeoff(ai: GoogleGenAI, args: CliArgs): Promise<void> {
  const theme = getThemePack(args.theme);
  const outDir = path.join(REPO_ROOT, "apps/web/assets-bakeoff", theme.id);
  fs.mkdirSync(outDir, { recursive: true });

  const custom = BAKEOFF_PROMPTS[theme.id];
  const sheets: Array<{ key: "anchor-a" | "anchor-b" | "anchor-c"; prompt: string }> = custom
    ? [
        { key: "anchor-a", prompt: custom["anchor-a"] },
        { key: "anchor-b", prompt: custom["anchor-b"] },
        { key: "anchor-c", prompt: custom["anchor-c"] },
      ]
    : [
        { key: "anchor-a", prompt: `${theme.styleAnchorPrompt} Hand-painted gouache woodcut storybook treatment.` },
        { key: "anchor-b", prompt: `${theme.styleAnchorPrompt} Crisp ink-wash and warm parchment tabletop diorama treatment.` },
        { key: "anchor-c", prompt: `${theme.styleAnchorPrompt} Rich chiaroscuro oil-painted miniature theater treatment.` },
      ];

  console.log(`[bakeoff] Generating 3 style anchors for ${theme.id} into ${path.relative(REPO_ROOT, outDir)}`);
  for (const sheet of sheets) {
    const outPath = path.join(outDir, `${sheet.key}.png`);
    await generateImageToFile(ai, {
      prompt: sheet.prompt,
      outPath,
      aspectRatio: "16:9",
      imageSize: "2K",
      transparent: false,
      force: args.force,
      label: `bakeoff:${theme.id}/${sheet.key}`,
    });
  }
}

const PIL_OPTIMIZE_SCRIPT = `
import glob, json, os, sys
from PIL import Image, ImageOps

folder = sys.argv[1]
include_anchor = sys.argv[2] == "1"
only_set = set(json.loads(sys.argv[3])) if sys.argv[3] else None

SPRITE_SIZE = 512
SPRITE_PAD_RATIO = 0.06
TARGET_MAX = round(SPRITE_SIZE * (1.0 - 2.0 * SPRITE_PAD_RATIO))  # 450px (~6% pad each side)
ALPHA_SCRUB_THRESHOLD = 10

paths = sorted(glob.glob(os.path.join(folder, "*.png")))
before_total = 0
after_total = 0
changed = 0
skipped = 0
bad_alpha = []

for p in paths:
    name = os.path.basename(p)
    if only_set is not None and name not in only_set:
        continue
    if name == "style-anchor.png" and not include_anchor:
        continue

    sz_before = os.path.getsize(p)
    before_total += sz_before
    im = Image.open(p)

    if name.startswith(("protagonist_", "npc_", "prop_")):
        rgba = im.convert("RGBA")
        alpha = rgba.getchannel("A")
        hist = alpha.histogram()
        has_faint_dust = sum(hist[1:ALPHA_SCRUB_THRESHOLD]) > 0
        clean_alpha = alpha.point(lambda a: 0 if a < ALPHA_SCRUB_THRESHOLD else a) if has_faint_dust else alpha
        bbox = clean_alpha.getbbox()

        already_framed = False
        if rgba.size == (SPRITE_SIZE, SPRITE_SIZE) and im.mode == "RGBA" and not has_faint_dust and bbox is not None:
            bw = bbox[2] - bbox[0]
            bh = bbox[3] - bbox[1]
            longest = max(bw, bh)
            cx = (bbox[0] + bbox[2]) / 2.0
            cy = (bbox[1] + bbox[3]) / 2.0
            if (TARGET_MAX - 8) <= longest <= (TARGET_MAX + 8) and abs(cx - SPRITE_SIZE / 2.0) <= 2.5 and abs(cy - SPRITE_SIZE / 2.0) <= 2.5:
                already_framed = True

        if already_framed:
            out = rgba
            after_total += sz_before
            skipped += 1
            action = "skip"
        else:
            if has_faint_dust:
                rgba.putalpha(clean_alpha)
            if bbox is None:
                out = Image.new("RGBA", (SPRITE_SIZE, SPRITE_SIZE), (0, 0, 0, 0))
            else:
                cropped = rgba.crop(bbox)
                cw, ch = cropped.size
                scale = TARGET_MAX / float(max(cw, ch))
                nw = max(1, min(SPRITE_SIZE, round(cw * scale)))
                nh = max(1, min(SPRITE_SIZE, round(ch * scale)))
                resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
                out = Image.new("RGBA", (SPRITE_SIZE, SPRITE_SIZE), (0, 0, 0, 0))
                out.paste(resized, ((SPRITE_SIZE - nw) // 2, (SPRITE_SIZE - nh) // 2))
            # Scrub any Lanczos edge alpha < 10 on the outer ring only? No, run full scrub so corners stay exactly 0.
            final_a = out.getchannel("A").point(lambda a: 0 if a < ALPHA_SCRUB_THRESHOLD else a)
            out.putalpha(final_a)
            out.save(p, format="PNG", optimize=True, compress_level=9)
            sz_after = os.path.getsize(p)
            after_total += sz_after
            changed += 1
            action = "opt"

        w, h = out.size
        corners = [out.getpixel(c)[3] for c in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]]
        final_bbox = out.getchannel("A").getbbox()
        fill_pct = 0.0
        if final_bbox:
            fill_pct = 100.0 * max(final_bbox[2] - final_bbox[0], final_bbox[3] - final_bbox[1]) / SPRITE_SIZE
        if max(corners) != 0:
            bad_alpha.append((name, corners))
        sz_now = os.path.getsize(p) / 1024.0
        print(f"[opt:{action}] {name:30s} {w}x{h} RGBA {sz_now:6.1f}KB fill={fill_pct:4.1f}% corners={corners}")

    elif name in ("tile_ground.png", "tile_wall.png"):
        if im.mode == "RGB" and im.size == (512, 512):
            after_total += sz_before
            skipped += 1
            print(f"[opt:skip] {name:30s} 512x512 RGB  {sz_before/1024.0:6.1f}KB")
        else:
            out = im.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
            out.save(p, format="PNG", optimize=True, compress_level=9)
            sz_after = os.path.getsize(p)
            after_total += sz_after
            changed += 1
            print(f"[opt:opt ] {name:30s} 512x512 RGB  {sz_after/1024.0:6.1f}KB")

    elif name.startswith("poster_"):
        if im.mode == "RGB" and im.size == (480, 640):
            after_total += sz_before
            skipped += 1
            print(f"[opt:skip] {name:30s} 480x640 RGB  {sz_before/1024.0:6.1f}KB")
        else:
            out = ImageOps.fit(im.convert("RGB"), (480, 640), method=Image.Resampling.LANCZOS)
            out.save(p, format="PNG", optimize=True, compress_level=9)
            sz_after = os.path.getsize(p)
            after_total += sz_after
            changed += 1
            print(f"[opt:opt ] {name:30s} 480x640 RGB  {sz_after/1024.0:6.1f}KB")

    elif name == "style-anchor.png":
        if im.mode == "RGB" and im.size == (640, 360):
            after_total += sz_before
            skipped += 1
            print(f"[opt:skip] {name:30s} 640x360 RGB  {sz_before/1024.0:6.1f}KB")
        else:
            out = ImageOps.fit(im.convert("RGB"), (640, 360), method=Image.Resampling.LANCZOS)
            out.save(p, format="PNG", optimize=True, compress_level=9)
            sz_after = os.path.getsize(p)
            after_total += sz_after
            changed += 1
            print(f"[opt:opt ] {name:30s} 640x360 RGB  {sz_after/1024.0:6.1f}KB")

print(f"[opt] Summary: changed={changed}, skipped={skipped}, before={before_total/1024/1024:.2f}MB, after={after_total/1024/1024:.2f}MB, badCorners={bad_alpha}")
if bad_alpha:
    sys.exit(2)
`;

function optimizeAssetsInDir(
  outDir: string,
  options: { includeAnchor: boolean; only: Set<string> | null },
): void {
  if (!fs.existsSync(outDir)) {
    throw new Error(`Asset directory does not exist: ${path.relative(REPO_ROOT, outDir)}`);
  }
  const onlyJson = options.only ? JSON.stringify([...options.only]) : "";
  const proc = spawnSync(
    "python3",
    ["-c", PIL_OPTIMIZE_SCRIPT, outDir, options.includeAnchor ? "1" : "0", onlyJson],
    { encoding: "utf8" },
  );
  if (proc.stdout) process.stdout.write(proc.stdout);
  if (proc.stderr) process.stderr.write(proc.stderr);
  if (proc.error) {
    throw new Error(`Failed to invoke python3 PIL optimizer: ${proc.error.message}`);
  }
  if (proc.status !== 0) {
    throw new Error(`PIL optimization failed with exit code ${String(proc.status)}`);
  }
}

async function runAnchor(ai: GoogleGenAI, args: CliArgs): Promise<void> {
  const theme = getThemePack(args.theme);
  const masterDir = path.join(REPO_ROOT, "apps/web/assets-bakeoff", theme.id);
  const masterPath = path.join(masterDir, "style-anchor.png");
  const publicDir = path.join(REPO_ROOT, "apps/web/public/assets", theme.id);
  const publicPath = path.join(publicDir, "style-anchor.png");

  fs.mkdirSync(masterDir, { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });

  await generateImageToFile(ai, {
    prompt: theme.styleAnchorPrompt,
    outPath: masterPath,
    aspectRatio: "16:9",
    imageSize: "1K",
    transparent: false,
    force: args.force,
    label: `anchor:${theme.id}`,
  });

  if (args.force || !fs.existsSync(publicPath)) {
    fs.copyFileSync(masterPath, publicPath);
    console.log(
      `[anchor] Copied master -> ${path.relative(REPO_ROOT, publicPath)} (${fs.statSync(publicPath).size} bytes)`,
    );
  } else {
    console.log(`[anchor:skip] ${path.relative(REPO_ROOT, publicPath)} already exists`);
  }
}

async function runSprites(ai: GoogleGenAI, args: CliArgs): Promise<void> {
  const theme = getThemePack(args.theme);
  const outDir = path.join(REPO_ROOT, "apps/web/public/assets", theme.id);
  const masterAnchorPath = path.join(REPO_ROOT, "apps/web/assets-bakeoff", theme.id, "style-anchor.png");
  const publicAnchorPath = path.join(outDir, "style-anchor.png");
  const anchorPath = fs.existsSync(masterAnchorPath) ? masterAnchorPath : publicAnchorPath;

  if (!fs.existsSync(anchorPath)) {
    throw new Error(
      `Missing style anchor at ${path.relative(REPO_ROOT, masterAnchorPath)} or ${path.relative(REPO_ROOT, publicAnchorPath)}. Run --anchor --theme=${theme.id} or copy the winning bake-off sheet first.`,
    );
  }

  console.log(`[sprites] Using reference anchor: ${path.relative(REPO_ROOT, anchorPath)}`);
  const anchorBase64 = fs.readFileSync(anchorPath).toString("base64");
  const allSpecs = buildSpriteManifest(theme);
  const selected = args.only ? allSpecs.filter((s) => args.only!.has(s.filename)) : allSpecs;

  if (args.only) {
    const valid = new Set(allSpecs.map((s) => s.filename));
    const unknown = [...args.only].filter((name) => !valid.has(name));
    if (unknown.length > 0) {
      throw new Error(`Unknown --only filenames: ${unknown.join(", ")}`);
    }
  }

  console.log(
    `[sprites] theme=${theme.id} size=${args.size} count=${selected.length}/${allSpecs.length} force=${args.force} optimize=${!args.noOptimize}`,
  );
  let generated = 0;
  let skipped = 0;
  let alphaWarnings = 0;

  for (const spec of selected) {
    const outPath = path.join(outDir, spec.filename);
    const res = await generateImageToFile(ai, {
      prompt: spec.prompt,
      outPath,
      aspectRatio: spec.aspectRatio,
      imageSize: args.size,
      transparent: spec.transparent,
      referencePngBase64: anchorBase64,
      force: args.force,
      label: `${theme.id}/${spec.filename}`,
    });
    if (res.skipped) skipped += 1;
    else generated += 1;
    if (spec.transparent && (!res.png.hasAlphaChannel || (res.png.transparentCornerCount ?? 0) === 0)) {
      alphaWarnings += 1;
    }
  }

  if (!args.noOptimize) {
    console.log(`[opt] Running PIL optimization on ${path.relative(REPO_ROOT, outDir)}`);
    optimizeAssetsInDir(outDir, {
      includeAnchor: !args.only,
      only: args.only,
    });
  }

  console.log(
    `[sprites] Done theme=${theme.id}: generated=${generated}, skipped=${skipped}, alphaWarnings=${alphaWarnings}`,
  );
}

async function runAudio(ai: GoogleGenAI, args: CliArgs): Promise<void> {
  const audioDir = path.join(REPO_ROOT, "apps/web/public/assets/audio");
  fs.mkdirSync(audioDir, { recursive: true });

  const musicJobs = [
    {
      filename: "stealth.mp3",
      prompt:
        "30-second sneaky medieval village night stealth loop, sparse plucked lute, muted wooden frame drum, soft night wind ambience, mischievous storybook tone, no vocals.",
    },
    {
      filename: "chase.mp3",
      prompt:
        "30-second frantic medieval cobblestone chase loop, rapid fiddle ostinato, rattling hand drums, tense brass stabs, energetic comic folklore pursuit, no vocals.",
    },
  ];

  for (const job of musicJobs) {
    const outPath = path.join(audioDir, job.filename);
    if (!args.force && fs.existsSync(outPath)) {
      console.log(`[audio:skip] ${job.filename} already exists (${fs.statSync(outPath).size} bytes)`);
      continue;
    }
    try {
      const startedMs = Date.now();
      const interaction = await ai.interactions.create({
        model: MUSIC_MODEL,
        input: job.prompt,
      });
      let audioBase64: string | undefined =
        typeof interaction.output_audio?.data === "string" && interaction.output_audio.data.length > 0
          ? interaction.output_audio.data
          : undefined;
      let audioSource = "output_audio";

      if (!audioBase64) {
        const steps = interaction.steps ?? [];
        for (const step of steps) {
          if (step.type !== "model_output") continue;
          const contentList = Array.isArray(step.content) ? step.content : [];
          for (const item of contentList) {
            if (
              item &&
              typeof item === "object" &&
              "type" in item &&
              item.type === "audio" &&
              "data" in item &&
              typeof item.data === "string"
            ) {
              audioBase64 = item.data;
              audioSource = "steps";
              break;
            }
          }
          if (audioBase64) break;
        }
      }

      if (audioBase64) {
        const bytes = Buffer.from(audioBase64, "base64");
        fs.writeFileSync(outPath, bytes);
        console.log(
          `[audio:ok] ${job.filename} -> ${path.relative(REPO_ROOT, outPath)} (${bytes.length} bytes, model=${MUSIC_MODEL}, via=${audioSource}, ${Date.now() - startedMs}ms)`,
        );
      } else {
        const stepSummary = (interaction.steps ?? []).map((s) => ({
          type: s.type,
          contentTypes:
            "content" in s && Array.isArray(s.content)
              ? s.content.map((c) => (c && typeof c === "object" && "type" in c ? c.type : typeof c))
              : [],
        }));
        const outAudioKeys = interaction.output_audio ? Object.keys(interaction.output_audio) : null;
        console.warn(
          `[audio:skip] ${job.filename} (${MUSIC_MODEL}): no audio content returned (status=${String(interaction.status)}, keys=${Object.keys(interaction).join(",")}, output_audio=${JSON.stringify(outAudioKeys)}, steps=${JSON.stringify(stepSummary)}, output_text=${JSON.stringify((interaction.output_text ?? "").slice(0, 120))})`,
        );
      }
    } catch (err: unknown) {
      console.warn(`[audio:skip] ${job.filename} (${MUSIC_MODEL}) error: ${formatError(err)}`);
    }
  }

  const ttsJobs = [
    {
      filename: "gasp_baker.wav",
      voice: "Orus",
      style: "startled older baker gasping aloud in fear, brisk medieval village voice",
      text: "Whoa! Sparks by the flour sacks!",
    },
    {
      filename: "gasp_child.wav",
      voice: "Leda",
      style: "excited startled child yelping in wonder, quick breath",
      text: "Look! Wings above the eaves!",
    },
    {
      filename: "gasp_guard.wav",
      voice: "Charon",
      style: "gruff suspicious watchman startled alert, low bark",
      text: "Halt! Who struck the iron?",
    },
    {
      filename: "squeak_note.wav",
      voice: "Puck",
      style: "tiny playful impish squeak chirp, very short and cute",
      text: "Meep!",
    },
  ];

  for (const job of ttsJobs) {
    const outPath = path.join(audioDir, job.filename);
    if (!args.force && fs.existsSync(outPath)) {
      console.log(`[audio:skip] ${job.filename} already exists (${fs.statSync(outPath).size} bytes)`);
      continue;
    }
    try {
      const startedMs = Date.now();
      const response = await ai.models.generateContent({
        model: TTS_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: job.text,
                speechMetadata: { style: job.style },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: job.voice },
            },
          },
        },
      });
      const part = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      const data = part?.inlineData?.data;
      if (!data) {
        console.warn(`[audio:skip] ${job.filename} (${TTS_MODEL}): no inlineData audio returned`);
        continue;
      }
      const bytes = Buffer.from(data, "base64");
      fs.writeFileSync(outPath, bytes);
      console.log(
        `[audio:ok] ${job.filename} -> ${path.relative(REPO_ROOT, outPath)} (${bytes.length} bytes, mime=${part?.inlineData?.mimeType ?? "unknown"}, model=${TTS_MODEL}, ${Date.now() - startedMs}ms)`,
      );
    } catch (err: unknown) {
      console.warn(`[audio:skip] ${job.filename} (${TTS_MODEL}) error: ${formatError(err)}`);
    }
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.optimizeOnly) {
    const outDir = path.join(REPO_ROOT, "apps/web/public/assets", args.theme);
    console.log(`[opt] Standalone optimization for ${path.relative(REPO_ROOT, outDir)}`);
    optimizeAssetsInDir(outDir, {
      includeAnchor: !args.only,
      only: args.only,
    });
    return;
  }

  const ai = createClient();

  if (args.bakeoff) {
    await runBakeoff(ai, args);
  }
  if (args.anchor) {
    await runAnchor(ai, args);
  }
  if (args.sprites) {
    await runSprites(ai, args);
  }
  if (args.audio) {
    await runAudio(ai, args);
  }
}

main().catch((err: unknown) => {
  console.error(`[fatal] ${formatError(err)}`);
  process.exit(1);
});
