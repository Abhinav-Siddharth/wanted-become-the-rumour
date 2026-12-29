import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright";

const REPO_ROOT = process.cwd();
const OUT_DIR = path.join(REPO_ROOT, "test-results", "trailer");
const RAW_VIDEO_DIR = path.join(OUT_DIR, "raw");
const CUES_PATH = path.join(OUT_DIR, "cues.json");
const PORT = 8092;
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface CueEvent {
  atMs: number;
  kind:
    | "start"
    | "guide_open"
    | "guide_close"
    | "play"
    | "prop_lantern"
    | "voice_baker"
    | "squeak"
    | "prop_flour"
    | "eavesdrop"
    | "voice_merchant"
    | "ledger_open"
    | "ledger_close"
    | "poster_slam"
    | "seal_blast"
    | "dodge_roll"
    | "barrel_in"
    | "barrel_out"
    | "ward_2"
    | "hunter_horn"
    | "ward_3"
    | "escape"
    | "end";
  label?: string;
}

interface DebugCoords {
  player: { x: number; y: number };
  props: Array<{ socketId: string; x: number; y: number; toppled: boolean }>;
  npcs: Array<{ id: string; x: number; y: number; isBeliever: boolean }>;
  seals?: Array<{ id: string; x: number; y: number; broken: boolean }>;
  hideouts?: Array<{ id: string; kind: string; x: number; y: number }>;
  exits: Array<{ id: string; x: number; y: number; unlocked: boolean }>;
}

interface DebugState {
  phase: string;
  belief: { activeTransformation: string | null };
  posterCinematic?: { active: boolean } | null;
}

async function moveToward(page: Page, tx: number, ty: number, tol = 52, maxSteps = 32): Promise<void> {
  for (let i = 0; i < maxSteps; i++) {
    const coords = await page.evaluate(() => {
      const dbg = (window as unknown as { __WANTED_DEBUG__?: { getCoords: () => DebugCoords; getState: () => DebugState } }).__WANTED_DEBUG__;
      if (!dbg || dbg.getState().phase !== "playing") return null;
      return dbg.getCoords();
    });
    if (!coords) break;
    const dx = tx - coords.player.x;
    const dy = ty - coords.player.y;
    if (Math.hypot(dx, dy) <= tol) break;
    const keys: string[] = [];
    if (dx > 14) keys.push("KeyD");
    else if (dx < -14) keys.push("KeyA");
    if (dy > 14) keys.push("KeyS");
    else if (dy < -14) keys.push("KeyW");
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(95);
    for (const k of keys) await page.keyboard.up(k);
  }
}

async function waitForServer(url: string, timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/healthz`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not come up at ${url}`);
}

function getAccessToken(): string | null {
  try {
    return execFileSync(
      "gcloud",
      ["auth", "print-access-token", "--account=abhinavsid16@gmail.com", "--quiet"],
      { encoding: "utf8" },
    ).trim();
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  fs.mkdirSync(RAW_VIDEO_DIR, { recursive: true });
  for (const f of fs.readdirSync(RAW_VIDEO_DIR)) {
    fs.unlinkSync(path.join(RAW_VIDEO_DIR, f));
  }

  const liveMode = process.env.TRAILER_LIVE === "1";
  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(PORT),
    DEFAULT_THEME: "v1-medieval",
    DISABLE_LIVE_GEMINI: liveMode ? "false" : "true",
    GOOGLE_GENAI_USE_ENTERPRISE: "true",
    GOOGLE_CLOUD_PROJECT: "gdp-event-kcojul",
    GOOGLE_CLOUD_LOCATION: "global",
  };
  // Use live Cloud Run URL if provided via TRAILER_URL so zero local auth mismatch happens
  const externalUrl = process.env.TRAILER_URL?.replace(/\/+$/, "");
  let serverProc: ReturnType<typeof spawn> | null = null;
  const targetUrl = externalUrl || BASE_URL;

  if (!externalUrl) {
    // Verify ADC only when running local live
    if (liveMode) {
      const tok = getAccessToken();
      if (tok) serverEnv.CLOUDSDK_AUTH_ACCESS_TOKEN = tok;
    }
    serverProc = spawn("node", ["apps/server/dist/index.js"], {
      cwd: REPO_ROOT,
      env: serverEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForServer(targetUrl);
  }

  const cues: CueEvent[] = [];
  const t0 = Date.now();
  const mark = (kind: CueEvent["kind"], label?: string) => {
    cues.push({ atMs: Date.now() - t0, kind, label });
    console.log(`[cue ${((Date.now() - t0) / 1000).toFixed(2)}s] ${kind}${label ? ` (${label})` : ""}`);
  };

  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    browser = await chromium.launch({
      channel: "chrome",
      headless: true,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
      ],
    });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    const framesDir = path.join(OUT_DIR, "frames");
    fs.mkdirSync(framesDir, { recursive: true });
    for (const f of fs.readdirSync(framesDir)) fs.unlinkSync(path.join(framesDir, f));

    // Capture crisp real-time 1280x720 frames via Chrome DevTools Protocol screencast
    const cdp = await context.newCDPSession(page);
    const frameEntries: Array<{ file: string; atMs: number }> = [];
    let frameIdx = 0;
    cdp.on("Page.screencastFrame", async (ev) => {
      const fName = `frame_${String(frameIdx++).padStart(5, "0")}.jpg`;
      const fPath = path.join(framesDir, fName);
      fs.writeFileSync(fPath, Buffer.from(ev.data, "base64"));
      frameEntries.push({ file: fPath, atMs: Date.now() - t0 });
      try {
        await cdp.send("Page.screencastFrameAck", { sessionId: ev.sessionId });
      } catch {
        // page closing
      }
    });
    await cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 90,
      maxWidth: 1280,
      maxHeight: 720,
      everyNthFrame: 1,
    });

    await page.goto(`${targetUrl}/?theme=v1-medieval`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("play-button").waitFor({ state: "visible", timeout: 20_000 });
    mark("start", "WANTED: Become the Rumour");
    await page.waitForTimeout(3200);

    // Quick peek at On-Demand Field Guide
    await page.getByTestId("title-guide-btn").click();
    mark("guide_open", "On-Demand Field Guide");
    await page.waitForTimeout(2600);
    await page.getByTestId("close-guide-btn").click();
    mark("guide_close");
    await page.waitForTimeout(700);

    // Select Storybook so the showcase stays smooth and un-interrupted while showing full Hunter Pack action
    await page.getByRole("button", { name: /Storybook/i }).click();
    await page.waitForTimeout(500);
    await page.getByTestId("play-button").click();
    mark("play", "Ward I: Whispering Bakery");
    await page.waitForTimeout(2600);

    // Sweep mouse aim reticle across cobblestones
    for (const [mx, my] of [
      [820, 390],
      [920, 330],
      [740, 290],
      [880, 420],
    ]) {
      await page.mouse.move(mx, my, { steps: 10 });
      await page.waitForTimeout(220);
    }

    // Topple Bakery Lantern
    let coords = await page.evaluate(() => {
      const dbg = (window as unknown as { __WANTED_DEBUG__: { getCoords: () => DebugCoords } }).__WANTED_DEBUG__;
      return dbg.getCoords();
    });
    const lantern = coords.props.find((p) => p.socketId === "courtyard_lantern_socket") ?? coords.props[0];
    await moveToward(page, lantern.x, lantern.y + 20, 56, 26);
    await page.keyboard.press("KeyE");
    mark("prop_lantern", "Topple Lantern -> Live Gemini Witness");
    await page.waitForTimeout(1600);
    mark("voice_baker");

    // Squeak lure so villagers huddle & gossip
    await page.keyboard.press("Space");
    mark("squeak", "Squeak Lure");
    await page.waitForTimeout(1500);

    // Topple Flour Sacks
    coords = await page.evaluate(() => {
      const dbg = (window as unknown as { __WANTED_DEBUG__: { getCoords: () => DebugCoords } }).__WANTED_DEBUG__;
      return dbg.getCoords();
    });
    const flour = coords.props.find((p) => p.socketId === "courtyard_flour_socket") ?? coords.props[1];
    await moveToward(page, flour.x, flour.y + 20, 56, 28);
    await page.keyboard.press("KeyE");
    mark("prop_flour", "Flour Stack Chaos");
    await page.waitForTimeout(1600);

    // Hold Shift to Eavesdrop & show whisper threads
    await page.keyboard.down("ShiftLeft");
    mark("eavesdrop", "Eavesdrop Rumour Threads");
    await page.waitForTimeout(2400);
    mark("voice_merchant");
    await page.keyboard.up("ShiftLeft");

    // Spread rumours until poster transformation triggers (up to ~28s)
    const spreadStart = Date.now();
    let posterHit = false;
    while (Date.now() - spreadStart < 28_000) {
      const vis = await page.getByTestId("poster-cinematic-card").isVisible().catch(() => false);
      if (vis) {
        mark("poster_slam", "3/3 Believers -> Wanted Poster Transformation");
        posterHit = true;
        await page.waitForTimeout(3400);
        break;
      }
      const snap = await page.evaluate(() => {
        const dbg = (window as unknown as { __WANTED_DEBUG__: { getCoords: () => DebugCoords; getState: () => DebugState } }).__WANTED_DEBUG__;
        return { coords: dbg.getCoords(), state: dbg.getState() };
      });
      if (snap.state.belief.activeTransformation && !posterHit) {
        mark("poster_slam", "Transformation Manifested");
        posterHit = true;
        await page.waitForTimeout(2200);
        break;
      }
      const ready = snap.coords.props.filter((p) => !p.toppled && (p.socketId.startsWith("courtyard_") || p.socketId.startsWith("square_")));
      const target = ready[0];
      if (target) {
        await moveToward(page, target.x, target.y + 18, 56, 14);
        await page.keyboard.press("KeyE");
        await page.keyboard.press("Space");
      }
      await page.waitForTimeout(900);
    }

    // Open [Tab] Village Mind Live AI Ledger
    await page.keyboard.press("Tab");
    mark("ledger_open", "[Tab] Village Mind Live AI Ledger");
    await page.waitForTimeout(3600);
    await page.keyboard.press("Tab");
    mark("ledger_close");
    await page.waitForTimeout(600);

    // Mouse-aimed power burst & Dodge-Roll showcase
    await page.mouse.move(980, 360, { steps: 10 });
    await page.waitForTimeout(250);
    await page.mouse.click(980, 360);
    mark("seal_blast", "Mouse-Aimed Power Burst");
    await page.waitForTimeout(1600);

    await page.keyboard.press("KeyC");
    mark("dodge_roll", "Stamina Dodge-Roll");
    await page.waitForTimeout(1300);

    // Advance into Ward II: Forge Canal (shimmering canal + bridges + 3 Hunters)
    await page.evaluate(() => {
      const dbg = (window as unknown as { __WANTED_DEBUG__?: { advanceSceneForTest?: (s: 1 | 2 | 3) => void } }).__WANTED_DEBUG__;
      dbg?.advanceSceneForTest?.(2);
    });
    mark("ward_2", "Ward II: Forge Canal · 3 Hunters");
    await page.waitForTimeout(2600);
    await page.mouse.move(780, 440, { steps: 12 });
    await page.keyboard.down("KeyS");
    await page.waitForTimeout(1100);
    await page.keyboard.up("KeyS");
    await page.keyboard.press("KeyQ");
    mark("hunter_horn", "Multi-Hunter Chase");
    await page.waitForTimeout(2200);

    // Advance into Ward III: Citadel Bailey (blood moon sky + watchtower beam)
    await page.evaluate(() => {
      const dbg = (window as unknown as { __WANTED_DEBUG__?: { advanceSceneForTest?: (s: 1 | 2 | 3) => void } }).__WANTED_DEBUG__;
      dbg?.advanceSceneForTest?.(3);
    });
    mark("ward_3", "Ward III: Citadel Bailey · Watchtower Beam");
    await page.waitForTimeout(2800);
    await page.keyboard.press("KeyC");
    await page.waitForTimeout(900);
    await page.keyboard.press("KeyQ");
    await page.waitForTimeout(2200);

    // Final shatter & title hold
    await page.evaluate(() => {
      const dbg = (window as unknown as { __WANTED_DEBUG__?: { forceBreakSealsForTest?: () => void } }).__WANTED_DEBUG__;
      dbg?.forceBreakSealsForTest?.();
    });
    mark("escape", "Breach the Gate Before Sunrise");
    await page.waitForTimeout(2600);
    mark("end");

    await cdp.send("Page.stopScreencast").catch(() => {});
    await new Promise((r) => setTimeout(r, 250));
    await context.close();
    await browser.close();
    browser = null;

    // Build exact real-time ffmpeg concat manifest from captured frames
    const concatPath = path.join(OUT_DIR, "frames.txt");
    const lines: string[] = [];
    for (let i = 0; i < frameEntries.length; i++) {
      const durMs =
        i + 1 < frameEntries.length
          ? Math.max(25, frameEntries[i + 1].atMs - frameEntries[i].atMs)
          : 200;
      lines.push(`file '${frameEntries[i].file.replace(/'/g, "'\\''")}'`);
      lines.push(`duration ${(durMs / 1000).toFixed(4)}`);
    }
    if (frameEntries.length > 0) {
      lines.push(`file '${frameEntries[frameEntries.length - 1].file.replace(/'/g, "'\\''")}'`);
    }
    fs.writeFileSync(concatPath, lines.join("\n"));

    const videoPath = path.join(OUT_DIR, "raw-gameplay.mp4");
    const totalSec = Math.max(5, (Date.now() - t0) / 1000);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        concatPath,
        "-vf",
        "scale=1280:720:flags=lanczos,format=yuv420p",
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "20",
        "-t",
        totalSec.toFixed(2),
        videoPath,
      ],
      { stdio: "inherit" },
    );

    fs.writeFileSync(CUES_PATH, JSON.stringify({ videoPath, durationSec: totalSec, frameCount: frameEntries.length, cues }, null, 2));
    console.log(`[trailer] Recorded raw video: ${videoPath} (${frameEntries.length} frames, ${totalSec.toFixed(1)}s)`);
    console.log(`[trailer] Cues saved: ${CUES_PATH} (${cues.length} cues)`);
  } finally {
    if (browser) await browser.close();
    if (serverProc) serverProc.kill("SIGTERM");
  }
}

void main();
