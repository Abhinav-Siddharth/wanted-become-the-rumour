import { describe, expect, it } from "vitest";
import {
  buildFallbackSeed,
  buildFallbackWitness,
  THEME_IDS,
  THEMES,
  type BeliefState,
  type GossipExchange,
  type NpcId,
  type ProceduralVillageSeed,
  type SensoryIncident,
  type SignedEnvelope,
  type WitnessInterpretation,
} from "../../packages/shared/src/index.js";
import { createWantedAiClient, type GenAiLike } from "../../apps/server/src/ai/client.js";
import { createApp } from "../../apps/server/src/app.js";
import { RateLimiter } from "../../apps/server/src/security/rateLimit.js";

const TEST_SECRET = "test-fallback-hmac-secret-0123456789abcdef";

function makeSlowWitnessGossipGenAi(delayMs: number, ignoreAbort = false): GenAiLike {
  return {
    models: {
      generateContent: async ({ model }) => {
        if (model === "gemini-helium") {
          return { text: JSON.stringify(buildFallbackSeed(THEMES["v1-medieval"], "fast-seed")) };
        }
        return new Promise((resolve) => {
          const timer = setTimeout(() => {
            resolve({ text: "{}" });
          }, delayMs);
          if (ignoreAbort) {
            timer.unref?.();
          }
        });
      },
    },
  };
}

function makeSeedGenAi(seeds: ProceduralVillageSeed[]): GenAiLike {
  let idx = 0;
  return {
    models: {
      generateContent: async () => {
        const seed = seeds[idx % seeds.length];
        idx += 1;
        return { text: JSON.stringify(seed) };
      },
    },
  };
}

async function seedSession(app: ReturnType<typeof createApp>, themeId = "v1-medieval") {
  const res = await app.request("/api/seed-run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ themeId }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as {
    seed: ProceduralVillageSeed;
    beliefState: BeliefState;
    envelope: SignedEnvelope;
    meta: { model: string; latencyMs: number; source: string };
  };
}

const SHARED_INCIDENT: SensoryIncident = {
  propSocketId: "courtyard_lantern_socket",
  sensoryTags: ["orange_sparks", "white_flour_cloud", "upward_shadow"],
  playerVelocity: { vx: 2.0, vy: 1.0, vz: 0.5, speed: 2.3 },
  witnessClarity: 0.85,
  districtId: "courtyard",
  noiseRadius: 5.0,
  elapsedMs: 14_000,
  fulfilledDoubtHint: null,
};

describe("AI timeout fallback, emergent divergence & procedural variation", () => {
  it("falls back cleanly to FALLBACK_DETERMINISTIC when /api/witness exceeds 1,800ms timeout", async () => {
    const aiClient = createWantedAiClient({
      genAi: makeSlowWitnessGossipGenAi(4_500, true),
      disableLiveGemini: false,
    });
    const app = createApp({
      aiClient,
      hmacSecret: TEST_SECRET,
      rateLimiter: new RateLimiter(),
    });
    const seeded = await seedSession(app);

    const startedAt = Date.now();
    const res = await app.request("/api/witness", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: seeded.envelope,
        npcId: "baker",
        incident: SHARED_INCIDENT,
      }),
    });
    const elapsedMs = Date.now() - startedAt;

    expect(res.status).toBe(200);
    expect(elapsedMs).toBeGreaterThanOrEqual(1_750);
    expect(elapsedMs).toBeLessThan(3_200);

    const body = (await res.json()) as {
      interpretation: WitnessInterpretation;
      beliefState: BeliefState;
      envelope: SignedEnvelope;
      meta: { source: string; errorCode?: string; model: string };
    };
    expect(body.meta.source).toBe("FALLBACK_DETERMINISTIC");
    expect(body.meta.errorCode).toBe("TIMEOUT");
    expect(body.interpretation.npcId).toBe("baker");
    expect(body.interpretation.spokenBark.length).toBeGreaterThan(0);
    expect(body.beliefState.causalityChain.at(-1)?.source).toBe("FALLBACK_DETERMINISTIC");
  });

  it("falls back cleanly to FALLBACK_DETERMINISTIC when /api/gossip exceeds 1,800ms timeout", async () => {
    const aiClient = createWantedAiClient({
      genAi: makeSlowWitnessGossipGenAi(4_500, true),
      disableLiveGemini: false,
    });
    const app = createApp({
      aiClient,
      hmacSecret: TEST_SECRET,
      rateLimiter: new RateLimiter(),
    });
    const seeded = await seedSession(app);

    const startedAt = Date.now();
    const res = await app.request("/api/gossip", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: seeded.envelope,
        speakerId: "baker",
        listenerId: "child",
        districtId: "courtyard",
      }),
    });
    const elapsedMs = Date.now() - startedAt;

    expect(res.status).toBe(200);
    expect(elapsedMs).toBeGreaterThanOrEqual(1_750);
    expect(elapsedMs).toBeLessThan(3_200);

    const body = (await res.json()) as {
      exchange: GossipExchange;
      beliefState: BeliefState;
      envelope: SignedEnvelope;
      meta: { source: string; errorCode?: string; model: string };
    };
    expect(body.meta.source).toBe("FALLBACK_DETERMINISTIC");
    expect(body.meta.errorCode).toBe("TIMEOUT");
    expect(body.exchange.speakerId).toBe("baker");
    expect(body.exchange.listenerId).toBe("child");
    expect(body.beliefState.causalityChain.at(-1)?.source).toBe("FALLBACK_DETERMINISTIC");
  });

  it("produces >= 2 distinct dominantHypothesis values for the exact same incident across baker, child, merchant, guard", async () => {
    const observers: NpcId[] = ["baker", "child", "merchant", "guard"];

    // Direct fallback matrix check across all 5 theme packs
    for (const themeId of THEME_IDS) {
      const theme = THEMES[themeId];
      const hypotheses = new Set(
        observers.map((npcId) => buildFallbackWitness(theme, npcId, SHARED_INCIDENT).dominantHypothesis),
      );
      expect(
        hypotheses.size,
        `Theme ${themeId} returned identical hypothesis for all 4 NPCs: ${[...hypotheses].join(",")}`,
      ).toBeGreaterThanOrEqual(2);
    }

    // End-to-end HTTP check through /api/witness using the same incident payload
    const app = createApp({
      aiClient: createWantedAiClient({ disableLiveGemini: true }),
      hmacSecret: TEST_SECRET,
      rateLimiter: new RateLimiter(),
    });
    const seeded = await seedSession(app, "v1-medieval");
    const routeHypotheses = new Set<string>();
    for (const npcId of observers) {
      const res = await app.request("/api/witness", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          envelope: seeded.envelope,
          npcId,
          incident: SHARED_INCIDENT,
        }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { interpretation: WitnessInterpretation };
      routeHypotheses.add(body.interpretation.dominantHypothesis);
    }
    expect(routeHypotheses.size).toBeGreaterThanOrEqual(2);
  });

  it("produces distinct procedural seeds across consecutive POST /api/seed-run calls (fallback & live mock)", async () => {
    // 1. Direct fallback variation across distinct entropies
    const theme = THEMES["v1-medieval"];
    const fallbackA = buildFallbackSeed(theme, "run-alpha-1000");
    const fallbackB = buildFallbackSeed(theme, "run-beta-2000");
    expect(JSON.stringify(fallbackA)).not.toBe(JSON.stringify(fallbackB));

    // 2. Real POST /api/seed-run route with disableLiveGemini=true (no nonce passed)
    let fakeNow = 1_700_000_000_000;
    const fallbackApp = createApp({
      aiClient: createWantedAiClient({ disableLiveGemini: true }),
      hmacSecret: TEST_SECRET,
      rateLimiter: new RateLimiter(),
      now: () => fakeNow,
    });
    const run1 = await seedSession(fallbackApp);
    fakeNow += 5_000;
    const run2 = await seedSession(fallbackApp);

    const fingerprint = (s: ProceduralVillageSeed) =>
      JSON.stringify({
        villageName: s.villageName,
        omen: s.omenAtmosphericModifier,
        patrol: s.hunterPatrolPreset,
        relationships: s.relationships,
        props: s.districtPropLoadout,
      });
    expect(fingerprint(run1.seed)).not.toBe(fingerprint(run2.seed));

    // 3. Deterministic mock AI client returning two distinct valid seeds
    const seedA: ProceduralVillageSeed = {
      ...fallbackA,
      villageName: "Ashwick",
      omenAtmosphericModifier: "ASH_DRIZZLE",
      hunterPatrolPreset: "GATE_HEAVY",
    };
    const seedB: ProceduralVillageSeed = {
      ...fallbackB,
      villageName: "Brambleford",
      omenAtmosphericModifier: "LANTERN_FESTIVAL",
      hunterPatrolPreset: "MARKET_PINCER",
    };
    const liveMockApp = createApp({
      aiClient: createWantedAiClient({
        genAi: makeSeedGenAi([seedA, seedB]),
        disableLiveGemini: false,
      }),
      hmacSecret: TEST_SECRET,
      rateLimiter: new RateLimiter(),
    });
    const liveRun1 = await seedSession(liveMockApp);
    const liveRun2 = await seedSession(liveMockApp);
    expect(liveRun1.meta.source).toBe("LIVE_GEMINI");
    expect(liveRun2.meta.source).toBe("LIVE_GEMINI");
    expect(liveRun1.seed.villageName).toBe("Ashwick");
    expect(liveRun2.seed.villageName).toBe("Brambleford");
    expect(fingerprint(liveRun1.seed)).not.toBe(fingerprint(liveRun2.seed));
  });
});
