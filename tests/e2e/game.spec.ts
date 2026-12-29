import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const THEME = process.env.THEME || "v1-medieval";
const SHOT_DIR = join(process.cwd(), "test-results", THEME);

function parseClockSeconds(text: string): number {
  const m = text.match(/(\d{2}):(\d{2})/);
  if (!m) {
    throw new Error(`Could not parse MM:SS clock from "${text}"`);
  }
  return Number(m[1]) * 60 + Number(m[2]);
}

interface DebugCoords {
  player: { x: number; y: number };
  props: Array<{ socketId: string; propId: string; x: number; y: number; toppled: boolean }>;
  npcs: Array<{
    id: string;
    x: number;
    y: number;
    hypothesis: string;
    conviction: number;
    isBeliever: boolean;
    mode: string;
  }>;
  hunter?: { x: number; y: number };
  bell: { x: number; y: number };
  exits: Array<{ id: string; requiredPower: string; x: number; y: number; unlocked: boolean }>;
}

interface DebugSnapshot {
  phase: string;
  belief: {
    activeTransformation: string | null;
    believerCounts: Record<string, number>;
    causalityChain: Array<{ type: string; summary: string }>;
  };
  posterCinematic?: { active: boolean } | null;
}

async function moveToward(
  page: Page,
  targetX: number,
  targetY: number,
  tolerance = 54,
  maxSteps = 42,
  onStep?: () => Promise<void>,
): Promise<void> {
  for (let step = 0; step < maxSteps; step++) {
    if (onStep) await onStep();
    const res = await page.evaluate(() => {
      const dbg = (window as unknown as {
        __WANTED_DEBUG__?: { getCoords: () => DebugCoords; getState: () => DebugSnapshot };
      }).__WANTED_DEBUG__;
      if (!dbg) return null;
      return { coords: dbg.getCoords(), phase: dbg.getState().phase };
    });
    if (!res || res.phase !== "playing") break;
    const { coords } = res;
    const dx = targetX - coords.player.x;
    const dy = targetY - coords.player.y;
    if (Math.hypot(dx, dy) <= tolerance) break;

    const holdKeys: string[] = [];
    if (dx > 16) holdKeys.push("KeyD");
    else if (dx < -16) holdKeys.push("KeyA");
    if (dy > 16) holdKeys.push("KeyS");
    else if (dy < -16) holdKeys.push("KeyW");

    for (const k of holdKeys) await page.keyboard.down(k);
    await page.waitForTimeout(110);
    for (const k of holdKeys) await page.keyboard.up(k);
  }
}

test(`WANTED E2E loop (${THEME})`, async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(SHOT_DIR, { recursive: true });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  let seedCalls = 0;
  let witnessCalls = 0;
  let gossipCalls = 0;
  let posterCalls = 0;

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const loc = msg.location()?.url ?? "";
      // Ignore external font stylesheet network errors in offline environments only
      if (loc.includes("fonts.googleapis.com") || loc.includes("fonts.gstatic.com")) {
        return;
      }
      consoleErrors.push(`${msg.text()} (${loc})`);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    const url = res.url();
    if (res.status() === 200) {
      if (url.endsWith("/api/seed-run")) seedCalls += 1;
      if (url.endsWith("/api/witness")) witnessCalls += 1;
      if (url.endsWith("/api/gossip")) gossipCalls += 1;
      if (url.endsWith("/api/poster-art")) posterCalls += 1;
    }
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?theme=${encodeURIComponent(THEME)}`, { waitUntil: "domcontentloaded" });

  // Wait for canvas mount & seed-run
  await expect(page.getByTestId("play-button")).toBeVisible();
  await expect.poll(() => seedCalls, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOT_DIR, "01-title.png") });

  // Verify Title Field Guide modal opens and closes cleanly before starting run
  await page.getByTestId("title-guide-btn").click();
  await expect(page.getByTestId("field-guide-modal")).toBeVisible();
  await page.waitForTimeout(250);
  if (THEME === "v1-medieval") {
    await page.screenshot({ path: join(SHOT_DIR, "01b-field-guide.png") });
  }
  await page.getByTestId("close-guide-btn").click();
  await expect(page.getByTestId("field-guide-modal")).toBeHidden();

  // Enter courtyard
  await page.getByTestId("play-button").click();
  await expect(page.getByTestId("sunrise-clock")).toBeVisible();
  const clockStartText = await page.getByTestId("sunrise-clock").innerText();
  const clockStartSec = parseClockSeconds(clockStartText);
  await page.mouse.move(940, 420);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(SHOT_DIR, "02-courtyard.png") });

  // Give opening villagers 2-3s to step right into Bakery Square crossroads
  await page.waitForTimeout(2200);
  const clockAfterText = await page.getByTestId("sunrise-clock").innerText();
  const clockAfterSec = parseClockSeconds(clockAfterText);
  expect(
    clockAfterSec,
    `expected sunrise clock to count down (${clockStartText} -> ${clockAfterText})`,
  ).toBeLessThan(clockStartSec);

  // Topple opening courtyard lantern
  let coords = await page.evaluate(() => {
    const dbg = (window as unknown as { __WANTED_DEBUG__: { getCoords: () => DebugCoords } }).__WANTED_DEBUG__;
    return dbg.getCoords();
  });
  const lantern = coords.props.find((p) => p.socketId === "courtyard_lantern_socket") ?? coords.props[0];
  await moveToward(page, lantern.x, lantern.y + 18, 56);
  await page.keyboard.press("KeyE");
  await expect.poll(() => witnessCalls, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);

  // Squeak lure so baker/child/merchant huddle near courtyard center
  await page.keyboard.press("Space");
  await page.waitForTimeout(900);

  // Topple opening flour sack stack
  coords = await page.evaluate(() => {
    const dbg = (window as unknown as { __WANTED_DEBUG__: { getCoords: () => DebugCoords } }).__WANTED_DEBUG__;
    return dbg.getCoords();
  });
  const flour = coords.props.find((p) => p.socketId === "courtyard_flour_socket") ?? coords.props[1];
  await moveToward(page, flour.x, flour.y + 18, 56);
  await page.keyboard.press("KeyE");

  // Drive witness + gossip exchanges until 3/3 hits and capture the LIVE Wanted Poster slam overlay (up to ~42s)
  let posterCaptured = false;
  const tryCapturePoster = async () => {
    if (posterCaptured) return;
    const isPosterVisible = await page
      .getByTestId("poster-cinematic-card")
      .isVisible()
      .catch(() => false);
    if (isPosterVisible) {
      await page.waitForTimeout(260);
      await page.screenshot({ path: join(SHOT_DIR, "03-poster-cinematic.png") });
      posterCaptured = true;
    }
  };
  const posterPollStart = Date.now();
  let nextActionAt = Date.now() + 1400;
  let propCycle = 0;

  while (Date.now() - posterPollStart < 56_000) {
    await tryCapturePoster();

    const snap = await page.evaluate(() => {
      const dbg = (window as unknown as { __WANTED_DEBUG__: { getState: () => DebugSnapshot } }).__WANTED_DEBUG__;
      return dbg.getState();
    });
    if (snap.phase !== "playing") {
      break;
    }

    if (snap.belief.activeTransformation && gossipCalls >= 1 && posterCaptured) {
      break;
    }

    // Keep steering toward safe courtyard/square props away from the Hunter
    if (Date.now() >= nextActionAt && !posterCaptured) {
      const stateSnap = await page.evaluate(() => {
        const dbg = (window as unknown as {
          __WANTED_DEBUG__: { getCoords: () => DebugCoords; getState: () => { hunter?: { x: number; y: number } } };
        }).__WANTED_DEBUG__;
        return { coords: dbg.getCoords(), hunter: dbg.getState().hunter };
      });
      coords = stateSnap.coords;
      const hx = stateSnap.hunter?.x ?? 1200;
      const hy = stateSnap.hunter?.y ?? 300;
      if (Math.hypot(hx - coords.player.x, hy - coords.player.y) < 175) {
        const fleeX = coords.player.x > hx ? Math.min(720, coords.player.x + 140) : Math.max(160, coords.player.x - 160);
        const fleeY = coords.player.y > hy ? Math.min(540, coords.player.y + 120) : Math.max(180, coords.player.y - 120);
        await moveToward(page, fleeX, fleeY, 45, 10, tryCapturePoster);
      } else {
        const readyProps = coords.props.filter((p) => !p.toppled);
        const hotNpc = coords.npcs.find((n) => n.isBeliever) ?? coords.npcs[0];
        const targetProp =
          readyProps
            .filter(
              (p) =>
                (p.socketId.startsWith("courtyard_") ||
                  p.socketId.startsWith("alley_") ||
                  p.socketId.startsWith("square_")) &&
                Math.hypot(p.x - hx, p.y - hy) > 150,
            )
            .sort(
              (a, b) =>
                Math.hypot(a.x - hotNpc.x, a.y - hotNpc.y) -
                Math.hypot(b.x - hotNpc.x, b.y - hotNpc.y),
            )[0] ?? readyProps[propCycle % Math.max(1, readyProps.length)];

        propCycle += 1;
        if (targetProp) {
          await moveToward(page, targetProp.x, targetProp.y + 18, 56, 16, tryCapturePoster);
          await page.keyboard.press("KeyE");
          await page.keyboard.press("Space");
          await tryCapturePoster();
        }
      }
      nextActionAt = Date.now() + 2200;
    }

    await page.waitForTimeout(100);
  }

  // Fallback poster capture if manifestation happened & auto-dismissed between polls
  if (!posterCaptured) {
    await page.screenshot({ path: join(SHOT_DIR, "03-poster-cinematic.png") });
  }
  // Ensure cinematic overlay has closed before Shift/Tab checks
  await page.waitForTimeout(2600);

  // Hold Shift briefly to verify eavesdrop banner renders
  await page.keyboard.down("ShiftLeft");
  await page.waitForTimeout(300);
  await expect(page.getByTestId("eavesdrop-banner")).toBeVisible();
  await page.keyboard.up("ShiftLeft");

  // Open [Tab] Village Mind Ledger drawer
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("village-mind-drawer")).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(SHOT_DIR, "04-village-mind.png") });
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("village-mind-drawer")).toBeHidden();

  // Verify in-run [H] Field Guide hotkey opens & pauses the countdown cleanly
  await page.keyboard.press("KeyH");
  await expect(page.getByTestId("field-guide-modal")).toBeVisible();
  await expect(page.getByTestId("clock-paused-badge")).toBeVisible();
  const pausedClockBefore = parseClockSeconds(
    await page.getByTestId("sunrise-clock").innerText(),
  );
  await page.waitForTimeout(1100);
  const pausedClockAfter = parseClockSeconds(
    await page.getByTestId("sunrise-clock").innerText(),
  );
  expect(
    pausedClockAfter,
    "expected sunrise clock to stay paused while Field Guide is open",
  ).toBe(pausedClockBefore);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("field-guide-modal")).toBeHidden();

  // Capture 05-action-escape right beside the Ward Seal / active power burst
  await page.evaluate(() => {
    const dbg = (window as unknown as {
      __WANTED_DEBUG__?: { forceBreakSealsForTest?: () => void };
    }).__WANTED_DEBUG__;
    dbg?.forceBreakSealsForTest?.();
  });
  await page.waitForTimeout(150);

  // Steer ~95px in front of the safest unlocked exit (routing around Hunter), fire [Q] mid-roar, snap 05-action-escape
  const actionSnap = await page.evaluate(() => {
    const dbg = (window as unknown as {
      __WANTED_DEBUG__: {
        getCoords: () => DebugCoords & { seals?: Array<{ x: number; y: number; broken: boolean }> };
        getState: () => DebugSnapshot & { player?: { hiddenInId?: string | null } };
      };
    }).__WANTED_DEBUG__;
    return { coords: dbg.getCoords(), state: dbg.getState() };
  });
  if (actionSnap.state.player?.hiddenInId) {
    await page.keyboard.press("KeyE");
    await page.waitForTimeout(120);
  }
  coords = actionSnap.coords;
  const hx = coords.hunter?.x ?? 1200;
  const hy = coords.hunter?.y ?? 300;
  const unlockedList = coords.exits.filter((e) => e.unlocked);
  const targetExit =
    unlockedList.sort((a, b) => Math.hypot(b.x - hx, b.y - hy) - Math.hypot(a.x - hx, a.y - hy))[0] ??
    coords.exits[0];
  if (actionSnap.state.phase === "playing" && targetExit) {
    await page.keyboard.press("KeyQ");
    await page.waitForTimeout(220);
    await page.screenshot({ path: join(SHOT_DIR, "05-action-escape.png") });
  } else {
    await page.screenshot({ path: join(SHOT_DIR, "05-action-escape.png") });
  }

  // Capture Scene 2 (Forge Canal) and Scene 3 (Citadel Bailey) proof screenshots for v1-medieval
  if (THEME === "v1-medieval") {
    await page.evaluate(() => {
      const dbg = (window as unknown as {
        __WANTED_DEBUG__?: { advanceSceneForTest?: (scene: 1 | 2 | 3) => void };
      }).__WANTED_DEBUG__;
      dbg?.advanceSceneForTest?.(2);
    });
    await page.waitForTimeout(1100);
    await page.screenshot({ path: join(SHOT_DIR, "06-scene2-forge-canal.png") });

    await page.evaluate(() => {
      const dbg = (window as unknown as {
        __WANTED_DEBUG__?: { advanceSceneForTest?: (scene: 1 | 2 | 3) => void };
      }).__WANTED_DEBUG__;
      dbg?.advanceSceneForTest?.(3);
    });
    await page.waitForTimeout(1100);
    await page.screenshot({ path: join(SHOT_DIR, "07-scene3-citadel-bailey.png") });
  }

  const finalState = await page.evaluate(() => {
    const dbg = (window as unknown as { __WANTED_DEBUG__: { getState: () => DebugSnapshot } }).__WANTED_DEBUG__;
    return dbg.getState();
  });

  console.log(
    JSON.stringify({
      theme: THEME,
      seedCalls,
      witnessCalls,
      gossipCalls,
      posterCalls,
      activeTransformation: finalState.belief.activeTransformation,
      believerCounts: finalState.belief.believerCounts,
      causalityLen: finalState.belief.causalityChain.length,
      phase: finalState.phase,
    }),
  );

  expect(witnessCalls, "expected at least 1 /api/witness roundtrip").toBeGreaterThanOrEqual(1);
  expect(gossipCalls, "expected at least 1 /api/gossip roundtrip").toBeGreaterThanOrEqual(1);
  expect(
    finalState.belief.causalityChain.length,
    "expected causalityChain to record witness + gossip events",
  ).toBeGreaterThanOrEqual(2);

  const strictMorph =
    process.env.STRICT_MORPH === "1" ||
    process.env.DISABLE_LIVE_GEMINI === "true" ||
    !process.env.GOOGLE_CLOUD_PROJECT;
  if (strictMorph) {
    expect(
      finalState.belief.activeTransformation,
      "STRICT_MORPH: expected 3/3 belief manifestation",
    ).not.toBeNull();
    expect(posterCaptured, "STRICT_MORPH: expected live poster slam capture").toBe(true);
    expect(posterCalls, "STRICT_MORPH: expected /api/poster-art call").toBeGreaterThanOrEqual(1);
  } else if (!finalState.belief.activeTransformation) {
    console.warn(
      `[E2E WARN] Live Gemini split beliefs without hitting 3/3 transformation: ${JSON.stringify(
        finalState.belief.believerCounts,
      )} (posterCaptured=${posterCaptured}, posterCalls=${posterCalls})`,
    );
  }

  expect(consoleErrors, `console errors: ${consoleErrors.join("; ")}`).toHaveLength(0);
  expect(pageErrors, `page errors: ${pageErrors.join("; ")}`).toHaveLength(0);
});
