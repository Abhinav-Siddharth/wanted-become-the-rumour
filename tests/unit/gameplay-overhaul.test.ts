import { describe, expect, it, vi } from "vitest";
import { createInitialBeliefState } from "../../packages/shared/src/belief.js";
import { v1MedievalTheme } from "../../packages/shared/src/themes/v1-medieval.js";
import {
  buildVillageMap,
  collectStaticObstacles,
  getHunterSpawnList,
  resolveWorldCollision,
} from "../../apps/web/src/engine/map.js";
import { WantedSimulation } from "../../apps/web/src/engine/simulation.js";
import type { WantedApiClient } from "../../apps/web/src/api/client.js";
import type { WantedAudioEngine } from "../../apps/web/src/audio/audioEngine.js";

// Provide minimal window stub for WantedSimulation debug handle in node env
if (typeof globalThis.window === "undefined") {
  (globalThis as unknown as { window: Record<string, unknown> }).window = {};
}

function makeStubApi(): WantedApiClient {
  return {
    setCallbacks: () => {},
    seedRun: async () => ({
      seed: {
        villageName: "Oakhaven",
        omenAtmosphericModifier: "AUTUMN_GALE",
        openingLoreLine: "Sparks wake the cobbles.",
        relationships: [
          { from: "baker", to: "child", trustMultiplier: 1.3, reason: "Shares loaves" },
          { from: "child", to: "merchant", trustMultiplier: 1.1, reason: "Runs errands" },
          { from: "merchant", to: "guard", trustMultiplier: 0.9, reason: "Pays tolls" },
          { from: "guard", to: "blacksmith", trustMultiplier: 1.2, reason: "Mends iron" },
          { from: "blacksmith", to: "innkeeper", trustMultiplier: 0.6, reason: "Rival debts" },
          { from: "innkeeper", to: "baker", trustMultiplier: 1.15, reason: "Buys bread" },
        ],
        districtPropLoadout: [],
        hunterPatrolPreset: "CLOCKWISE_SWEEP",
      },
      beliefState: createInitialBeliefState(),
    }),
    enqueueWitness: async () => {},
    enqueueGossip: async () => {},
    requestPosterArt: async () => null,
    getQueueDepth: () => 0,
    resetSession: () => {},
  } as unknown as WantedApiClient;
}

function makeStubAudio(): WantedAudioEngine {
  return {
    unlock: () => {},
    setMuted: () => {},
    setEavesdrop: () => {},
    setMusicMood: () => {},
    playSqueak: () => {},
    playGasp: () => {},
    playBell: () => {},
    playPropTopple: () => {},
    playPowerBurst: () => {},
    playCrackWarning: () => {},
    playManifestCinematic: () => {},
    playHornBlast: () => {},
    playSealShatter: () => {},
    playDodgeRoll: () => {},
    playHeartHit: () => {},
    playHideoutPop: () => {},
    playNpcVoice: () => {},
    playHunterVoice: () => {},
    playCloseDodgeSting: () => {},
    playStreakSting: () => {},
    playKeyPickupSting: () => {},
    setUrgency: () => {},
    dispose: () => {},
  } as unknown as WantedAudioEngine;
}

describe("WANTED Three-Ward Gauntlet, Hunter Pack & Tactile Mechanics", () => {
  it("builds 3 distinct ward maps with escalating seals and landmarks", () => {
    const m1 = buildVillageMap(v1MedievalTheme, 1);
    const m2 = buildVillageMap(v1MedievalTheme, 2);
    const m3 = buildVillageMap(v1MedievalTheme, 3);

    expect(m1.sealSpecs).toHaveLength(1);
    expect(m1.hasCanal).toBe(false);
    expect(m1.hasWatchtower).toBe(false);

    expect(m2.sealSpecs).toHaveLength(2);
    expect(m2.hasCanal).toBe(true);
    expect(m2.walls.some((w) => w.id.startsWith("canal_"))).toBe(true);

    expect(m3.sealSpecs).toHaveLength(3);
    expect(m3.hasWatchtower).toBe(true);
    expect(m1.hideoutSpecs).toHaveLength(4);
    expect(m2.hideoutSpecs).toHaveLength(4);
    expect(m3.hideoutSpecs).toHaveLength(4);
  });

  it("scales Hunter Pack count and archetypes across scenes and difficulties", () => {
    const s1 = getHunterSpawnList("CLOCKWISE_SWEEP", 1, "hunted");
    const s2 = getHunterSpawnList("CLOCKWISE_SWEEP", 2, "hunted");
    const s3Hard = getHunterSpawnList("CLOCKWISE_SWEEP", 3, "witch_hunt");
    const s3Night = getHunterSpawnList("CLOCKWISE_SWEEP", 3, "nightmare");

    expect(s1).toHaveLength(2);
    expect(s1.map((h) => h.archetype)).toEqual(["captain", "trapper"]);

    expect(s2).toHaveLength(3);
    expect(s2.map((h) => h.archetype)).toEqual(["captain", "trapper", "sentinel"]);

    expect(s3Hard).toHaveLength(4);
    expect(s3Night).toHaveLength(4);
  });

  it("keeps power exits locked until all Ward Seals are shattered, then advances 1 -> 2 -> 3", () => {
    const onPhaseChange = vi.fn();
    const sim = new WantedSimulation(
      v1MedievalTheme,
      {},
      makeStubApi(),
      makeStubAudio(),
      createInitialBeliefState(),
      {
        onSnapshot: () => {},
        onManifest: () => {},
        onPosterArtReady: () => {},
        onPhaseChange,
        onCrackWarning: () => {},
      },
    );

    const belief = createInitialBeliefState();
    belief.activeTransformation = "FIRE_BREATH";
    belief.believerCounts.FIRE_BREATH = 3;
    sim.configureRun("hunted", 1);
    sim.applySeedAndStart(
      {
        villageName: "Oakhaven",
        omenAtmosphericModifier: "AUTUMN_GALE",
        openingLoreLine: "Sparks wake.",
        relationships: [
          { from: "baker", to: "child", trustMultiplier: 1.2, reason: "a" },
          { from: "child", to: "merchant", trustMultiplier: 1.2, reason: "b" },
          { from: "merchant", to: "guard", trustMultiplier: 1.2, reason: "c" },
          { from: "guard", to: "blacksmith", trustMultiplier: 1.2, reason: "d" },
          { from: "blacksmith", to: "innkeeper", trustMultiplier: 1.2, reason: "e" },
          { from: "innkeeper", to: "baker", trustMultiplier: 1.2, reason: "f" },
        ],
        districtPropLoadout: [],
        hunterPatrolPreset: "CLOCKWISE_SWEEP",
      },
      belief,
      true,
    );

    sim.step(0.05);
    const snapLocked = sim.buildSnapshot();
    const fireExitLocked = snapLocked.exits?.find((e) => e.requiredPower === "FIRE_BREATH");
    expect(fireExitLocked?.unlocked).toBe(false);
    expect(snapLocked.exits?.find((e) => e.requiredPower === "MUNDANE")?.unlocked).toBe(false);

    // Break seal directly via simulation state & confirm exit unlocks
    for (const s of sim.getSeals()) {
      s.hp = 0;
      s.broken = true;
    }
    sim.step(0.05);
    const snapUnlocked = sim.buildSnapshot();
    expect(snapUnlocked.exits?.find((e) => e.requiredPower === "FIRE_BREATH")?.unlocked).toBe(true);

    // Advance Scene 1 -> 2 -> 3
    sim.advanceToScene(2);
    const s2 = sim.buildSnapshot();
    expect(s2.scene).toBe(2);
    expect(s2.seals).toHaveLength(2);
    expect(s2.hunters).toHaveLength(3);
    expect(s2.belief.hunterAdaptation.alertProgress).toBeGreaterThanOrEqual(0.65);

    sim.advanceToScene(3);
    const s3 = sim.buildSnapshot();
    expect(s3.scene).toBe(3);
    expect(s3.seals).toHaveLength(3);
    expect(s3.watchtower).not.toBeNull();
  });

  it("supports dodge-roll stamina consumption and Scarf Heart count by difficulty", () => {
    const sim = new WantedSimulation(
      v1MedievalTheme,
      {},
      makeStubApi(),
      makeStubAudio(),
      createInitialBeliefState(),
      {
        onSnapshot: () => {},
        onManifest: () => {},
        onPosterArtReady: () => {},
        onPhaseChange: () => {},
        onCrackWarning: () => {},
      },
    );

    sim.configureRun("storybook", 1);
    sim.startPlaying();
    const easyHearts = sim.buildSnapshot().player.hearts;
    expect(easyHearts).toBe(4);

    sim.triggerDodge();
    const rollingSnap = sim.buildSnapshot();
    expect(rollingSnap.player.rolling).toBe(true);
    expect(rollingSnap.player.stamina).toBeLessThan(rollingSnap.player.maxStamina ?? 2);
  });

  it("enforces 3-minute default clock presets, +15s Ward Breach bonus, and Field Guide pause", () => {
    const sim = new WantedSimulation(
      v1MedievalTheme,
      {},
      makeStubApi(),
      makeStubAudio(),
      createInitialBeliefState(),
      {
        onSnapshot: () => {},
        onManifest: () => {},
        onPosterArtReady: () => {},
        onPhaseChange: () => {},
        onCrackWarning: () => {},
      },
    );

    sim.configureRun("storybook", 1);
    expect(sim.buildSnapshot().clockRemainingMs).toBe(240_000);
    sim.configureRun("hunted", 1);
    expect(sim.buildSnapshot().clockRemainingMs).toBe(180_000);
    sim.configureRun("witch_hunt", 1);
    expect(sim.buildSnapshot().clockRemainingMs).toBe(150_000);
    sim.configureRun("nightmare", 1);
    expect(sim.buildSnapshot().clockRemainingMs).toBe(120_000);

    sim.configureRun("hunted", 1);
    sim.startPlaying();
    const beforePause = sim.buildSnapshot().clockRemainingMs;
    sim.setPaused(true);
    sim.step(0.05);
    expect(sim.buildSnapshot().clockRemainingMs).toBe(beforePause);
    sim.setPaused(false);

    sim.advanceToScene(2);
    expect(sim.buildSnapshot().clockRemainingMs).toBeGreaterThanOrEqual(194_000);
  });

  it("decrements clock continuously when setPaused(false) is called every frame and keeps late seed safe", () => {
    const sim = new WantedSimulation(
      v1MedievalTheme,
      {},
      makeStubApi(),
      makeStubAudio(),
      createInitialBeliefState(),
      {
        onSnapshot: () => {},
        onManifest: () => {},
        onPosterArtReady: () => {},
        onPhaseChange: () => {},
        onCrackWarning: () => {},
      },
    );

    sim.configureRun("hunted", 1);
    sim.startPlaying();
    expect(sim.buildSnapshot().clockRemainingMs).toBe(180_000);

    for (let i = 0; i < 40; i++) {
      sim.setPaused(false);
      sim.step(0.05);
    }
    expect(sim.buildSnapshot().clockRemainingMs).toBe(178_000);

    const pausedClock = sim.buildSnapshot().clockRemainingMs;
    for (let i = 0; i < 20; i++) {
      sim.setPaused(true);
      sim.step(0.05);
    }
    expect(sim.buildSnapshot().clockRemainingMs).toBe(pausedClock);

    for (let i = 0; i < 20; i++) {
      sim.setPaused(false);
      sim.step(0.05);
    }
    expect(sim.buildSnapshot().clockRemainingMs).toBe(177_000);

    const posBefore = { x: sim.buildSnapshot().player.x, y: sim.buildSnapshot().player.y };
    const clockBeforeSeed = sim.buildSnapshot().clockRemainingMs;
    sim.adoptLateSeed({
      villageName: "Latehaven",
      omenAtmosphericModifier: "AUTUMN_GALE",
      openingLoreLine: "Sparks arrive late.",
      relationships: [
        { from: "baker", to: "child", trustMultiplier: 1.2, reason: "a" },
        { from: "child", to: "merchant", trustMultiplier: 1.2, reason: "b" },
        { from: "merchant", to: "guard", trustMultiplier: 1.2, reason: "c" },
        { from: "guard", to: "blacksmith", trustMultiplier: 1.2, reason: "d" },
        { from: "blacksmith", to: "innkeeper", trustMultiplier: 1.2, reason: "e" },
        { from: "innkeeper", to: "baker", trustMultiplier: 1.2, reason: "f" },
      ],
      districtPropLoadout: [],
      hunterPatrolPreset: "CLOCKWISE_SWEEP",
    });
    expect(sim.buildSnapshot().clockRemainingMs).toBe(clockBeforeSeed);
    expect(sim.buildSnapshot().player.x).toBe(posBefore.x);
    expect(sim.buildSnapshot().player.y).toBe(posBefore.y);
    expect(sim.buildSnapshot().seed?.villageName).toBe("Latehaven");
  });

  it("prevents walking through kiosks, bells, wells, racks, seals, hideouts, and props via MTV collision", () => {
    const map = buildVillageMap(v1MedievalTheme, 1);
    const staticObs = collectStaticObstacles(map);

    // Push straight into courtyard noticeboard kiosk center
    const kiosk = map.kiosks[0];
    const kRes = resolveWorldCollision(kiosk.x, kiosk.y, 14, staticObs, null, {
      flying: false,
      mapW: map.width,
      mapH: map.height,
    });
    expect(kRes.collided).toBe(true);
    const outsideKiosk =
      kRes.x <= kiosk.x - 26 - 13.5 ||
      kRes.x >= kiosk.x + 26 + 13.5 ||
      kRes.y <= kiosk.y - 8 - 13.5 ||
      kRes.y >= kiosk.y + 8 + 13.5;
    expect(outsideKiosk).toBe(true);

    // Push straight into stone well at (642, 146) r=26
    const wRes = resolveWorldCollision(642, 146, 14, staticObs, null, {
      flying: false,
      mapW: map.width,
      mapH: map.height,
    });
    expect(wRes.collided).toBe(true);
    expect(Math.hypot(wRes.x - 642, wRes.y - 146)).toBeGreaterThanOrEqual(39.5);

    // Dynamic obstacle: unbroken Ward Seal circle r=19
    const sRes = resolveWorldCollision(
      500,
      500,
      14,
      staticObs,
      { rects: [], circles: [{ x: 500, y: 500, r: 19, blocksFlight: false }] },
      { flying: false, mapW: map.width, mapH: map.height },
    );
    expect(sRes.collided).toBe(true);
    expect(Math.hypot(sRes.x - 500, sRes.y - 500)).toBeGreaterThanOrEqual(32.5);
  });

  it("steers ability burst vectors accurately toward mouse aim target", () => {
    const sim = new WantedSimulation(
      v1MedievalTheme,
      {},
      makeStubApi(),
      makeStubAudio(),
      createInitialBeliefState(),
      {
        onSnapshot: () => {},
        onManifest: () => {},
        onPosterArtReady: () => {},
        onPhaseChange: () => {},
        onCrackWarning: () => {},
      },
    );
    const belief = createInitialBeliefState();
    belief.activeTransformation = "FIRE_BREATH";
    belief.believerCounts.FIRE_BREATH = 3;
    sim.configureRun("hunted", 1);
    sim.applySeedAndStart(
      {
        villageName: "Oakhaven",
        omenAtmosphericModifier: "AUTUMN_GALE",
        openingLoreLine: "Sparks wake.",
        relationships: [
          { from: "baker", to: "child", trustMultiplier: 1.2, reason: "a" },
          { from: "child", to: "merchant", trustMultiplier: 1.2, reason: "b" },
          { from: "merchant", to: "guard", trustMultiplier: 1.2, reason: "c" },
          { from: "guard", to: "blacksmith", trustMultiplier: 1.2, reason: "d" },
          { from: "blacksmith", to: "innkeeper", trustMultiplier: 1.2, reason: "e" },
          { from: "innkeeper", to: "baker", trustMultiplier: 1.2, reason: "f" },
        ],
        districtPropLoadout: [],
        hunterPatrolPreset: "CLOCKWISE_SWEEP",
      },
      belief,
      true,
    );

    const p = sim.buildSnapshot().player;
    sim.setAimWorldTarget(p.x - 100, p.y + 100);
    sim.triggerAbility();
    const bursts = sim.buildSnapshot().powerBursts ?? [];
    expect(bursts.length).toBeGreaterThanOrEqual(1);
    expect(bursts[0].dirX).toBeCloseTo(-Math.SQRT1_2, 2);
    expect(bursts[0].dirY).toBeCloseTo(Math.SQRT1_2, 2);
  });
});
