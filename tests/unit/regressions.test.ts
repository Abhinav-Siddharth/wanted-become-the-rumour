import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GUARD_FIRST_WITNESS_MAX_DELTA,
  createInitialBeliefState,
  doubtHintMatches,
  findUnslopViolations,
  sanitizeOrFallbackBark,
  stripStageDirectionsAndMarkdown,
  type RunState,
  type SensoryIncident,
  type SignedEnvelope,
  type WitnessInterpretation,
} from "../../packages/shared/src/index.js";
import { createWantedAiClient, type GenAiLike } from "../../apps/server/src/ai/client.js";
import { createApp } from "../../apps/server/src/app.js";
import { signRunState } from "../../apps/server/src/security/hmac.js";
import { RateLimiter } from "../../apps/server/src/security/rateLimit.js";

const TEST_SECRET = "test-regressions-hmac-secret-0123456789abcdef";

const BASE_INCIDENT: SensoryIncident = {
  propSocketId: "courtyard_lantern_socket",
  sensoryTags: ["orange_sparks", "tallow_smell"],
  playerVelocity: { vx: 1, vy: 0, vz: 0, speed: 1 },
  witnessClarity: 0.8,
  districtId: "courtyard",
  noiseRadius: 4,
  elapsedMs: 6_000,
  fulfilledDoubtHint: null,
};

let tempRoot = "";
let tempWebDist = "";

beforeAll(() => {
  tempRoot = mkdtempSync(join(tmpdir(), "wanted-regressions-"));
  tempWebDist = join(tempRoot, "dist");
  mkdirSync(tempWebDist, { recursive: true });
  writeFileSync(
    join(tempRoot, "package.json"),
    JSON.stringify({ name: "traversal-canary-package", private: true }),
    "utf8",
  );
  writeFileSync(
    join(tempWebDist, "index.html"),
    `<!doctype html><html><head><meta name="wanted-default-theme" content="placeholder" /></head><body>SPA</body></html>`,
    "utf8",
  );
});

afterAll(() => {
  if (tempRoot) {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

describe("Gate-2 regression suite", () => {
  it("doubtHintMatches rejects blank, single-char, and <4-char strings and prevents Guard clamp bypass on /api/witness", async () => {
    const stored = "show sparks charring tallow wood";
    for (const invalid of ["", " ", "   ", "a", "s", "ab", "spa", "the"]) {
      expect(
        doubtHintMatches(stored, invalid),
        `should reject doubt hint ${JSON.stringify(invalid)}`,
      ).toBe(false);
    }
    expect(doubtHintMatches(stored, "sparks")).toBe(true);

    const mockGuardAi: GenAiLike = {
      models: {
        generateContent: async () => {
          const reply: WitnessInterpretation = {
            npcId: "guard",
            perceivedNarrative: "Guard spotted tallow sparks near the gate.",
            spokenBark: "Tallow sparks popped by the gate! Bring buckets!",
            dominantHypothesis: "FIRE_BREATH",
            conviction: 0.92,
            mythAffinities: {
              FIRE_BREATH: 0.92,
              FLIGHT: 0.1,
              ARMOUR: 0.1,
              INVISIBILITY: 0.1,
            },
            exaggerationHook: "Blue sparks near gate",
            urgencyToGossip: 0.8,
            scepticDoubtHint: stored,
          };
          return { text: JSON.stringify(reply) };
        },
      },
    };

    const fakeNow = 1_700_000_000_000;
    const app = createApp({
      aiClient: createWantedAiClient({ genAi: mockGuardAi, disableLiveGemini: false }),
      hmacSecret: TEST_SECRET,
      rateLimiter: new RateLimiter(),
      now: () => fakeNow,
      webDistDir: tempWebDist,
    });

    const seedRes = await app.request("/api/seed-run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ themeId: "v1-medieval" }),
    });
    expect(seedRes.status).toBe(200);
    const seeded = (await seedRes.json()) as { envelope: SignedEnvelope };
    const baseState = JSON.parse(seeded.envelope.payload) as RunState;

    // Craft a valid signed envelope where guard already has stored doubt hint but priorRumours === 0
    const primedBelief = createInitialBeliefState();
    primedBelief.npcBeliefs.guard.scepticDoubtHint = stored;
    const primedEnv = signRunState(
      { ...baseState, belief: primedBelief },
      TEST_SECRET,
    );

    for (const bypassAttempt of ["", " ", "a", "abc"]) {
      const res = await app.request("/api/witness", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          envelope: primedEnv,
          npcId: "guard",
          incident: {
            ...BASE_INCIDENT,
            witnessClarity: 0.8,
            fulfilledDoubtHint: bypassAttempt,
          },
        }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { beliefState: RunState["belief"] };
      expect(
        body.beliefState.npcBeliefs.guard.conviction,
        `hint ${JSON.stringify(bypassAttempt)} must not bypass guard +0.55 clamp`,
      ).toBeLessThanOrEqual(GUARD_FIRST_WITNESS_MAX_DELTA);
      expect(body.beliefState.npcBeliefs.guard.isBeliever).toBe(false);
      expect(
        body.beliefState.causalityChain.some((ev) => ev.type === "DOUBT_SPIKE"),
        `hint ${JSON.stringify(bypassAttempt)} must not emit DOUBT_SPIKE`,
      ).toBe(false);
    }
  });

  it("unslop catches zero-width obfuscated banned words and strips regional indicator flag emojis", () => {
    const obfuscated = "Do not d\u200Belve into the soot!";
    expect(findUnslopViolations(obfuscated).some((v) => v.startsWith("banned_word:"))).toBe(true);

    const sanitizedWord = sanitizeOrFallbackBark(obfuscated, "baker", "FIRE_BREATH");
    expect(sanitizedWord.sanitized).toBe(true);
    expect(findUnslopViolations(sanitizedWord.bark)).toEqual([]);
    expect(sanitizedWord.bark).not.toMatch(/[\u200B-\u200D\uFEFF]/);

    const withFlag = "Sparks flew past the gate! \u{1F1FA}\u{1F1F8}";
    expect(stripStageDirectionsAndMarkdown(withFlag)).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u);

    const sanitizedFlag = sanitizeOrFallbackBark(withFlag, "guard", "FIRE_BREATH");
    expect(sanitizedFlag.sanitized).toBe(true);
    expect(sanitizedFlag.bark).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u);
    expect(sanitizedFlag.bark.length).toBeGreaterThan(0);

    const onlyFlag = sanitizeOrFallbackBark("\u{1F1FA}\u{1F1F8}", "child", "FIRE_BREATH");
    expect(onlyFlag.sanitized).toBe(true);
    expect(onlyFlag.bark).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u);
    expect(onlyFlag.bark.length).toBeGreaterThan(0);
  });

  it("RateLimiter keeps exhausted active sessions refreshed via LRU instead of FIFO pushout under maxKeys: 10", () => {
    const nowMs = 1_700_000_000_000;
    const expiresAtMs = nowMs + 300_000;
    const limiter = new RateLimiter({ maxKeys: 10 });

    // Register & exhaust session A (35 allowed text calls, #36 rejected)
    limiter.registerSession("session-A", expiresAtMs, nowMs);
    for (let i = 1; i <= limiter.maxTextCalls; i += 1) {
      const check = limiter.consumeTextCall("session-A", 0, expiresAtMs, nowMs);
      expect(check.allowed).toBe(true);
    }
    expect(limiter.consumeTextCall("session-A", 0, expiresAtMs, nowMs).allowed).toBe(false);

    // Fill remaining capacity with 9 other sessions (total 10 keys: oldest=session-A)
    for (let i = 1; i <= 9; i += 1) {
      limiter.registerSession(`session-fill-${i}`, expiresAtMs, nowMs + i);
    }

    // Touch exhausted session-A at cap to refresh its LRU recency
    const refreshed = limiter.consumeTextCall("session-A", 0, expiresAtMs, nowMs + 20);
    expect(refreshed.allowed).toBe(false);

    // Register 9 new sessions; LRU must evict session-fill-1..9 before active session-A
    for (let i = 1; i <= 9; i += 1) {
      limiter.registerSession(`session-new-${i}`, expiresAtMs, nowMs + 100 + i);
    }

    const replayAfterChurn = limiter.consumeTextCall("session-A", 0, expiresAtMs, nowMs + 200);
    expect(replayAfterChurn.allowed).toBe(false);
    expect(replayAfterChurn.nextCount).toBe(limiter.maxTextCalls);

    // Same LRU protection for exhausted poster quota
    const posterLimiter = new RateLimiter({ maxKeys: 10 });
    posterLimiter.registerSession("poster-A", expiresAtMs, nowMs);
    for (let i = 1; i <= posterLimiter.maxPosterCalls; i += 1) {
      expect(posterLimiter.consumePosterCall("poster-A", 0, expiresAtMs, nowMs).allowed).toBe(true);
    }
    expect(posterLimiter.consumePosterCall("poster-A", 0, expiresAtMs, nowMs).allowed).toBe(false);
    for (let i = 1; i <= 9; i += 1) {
      posterLimiter.registerSession(`poster-fill-${i}`, expiresAtMs, nowMs + i);
    }
    expect(posterLimiter.consumePosterCall("poster-A", 0, expiresAtMs, nowMs + 20).allowed).toBe(false);
    for (let i = 1; i <= 9; i += 1) {
      posterLimiter.registerSession(`poster-new-${i}`, expiresAtMs, nowMs + 100 + i);
    }
    const posterReplay = posterLimiter.consumePosterCall("poster-A", 0, expiresAtMs, nowMs + 200);
    expect(posterReplay.allowed).toBe(false);
    expect(posterReplay.nextCount).toBe(posterLimiter.maxPosterCalls);
  });

  it("POST /api/witness clamps client-inflated clockRemainingMs monotonically (<= state.clockRemainingMs)", async () => {
    const app = createApp({
      aiClient: createWantedAiClient({ disableLiveGemini: true }),
      hmacSecret: TEST_SECRET,
      rateLimiter: new RateLimiter(),
      webDistDir: tempWebDist,
    });

    const seedRes = await app.request("/api/seed-run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(seedRes.status).toBe(200);
    const seeded = (await seedRes.json()) as { envelope: SignedEnvelope };

    // First drop clock from 300_000 -> 210_000
    const r1 = await app.request("/api/witness", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: seeded.envelope,
        npcId: "baker",
        incident: BASE_INCIDENT,
        clockRemainingMs: 210_000,
      }),
    });
    expect(r1.status).toBe(200);
    const b1 = (await r1.json()) as { envelope: SignedEnvelope };
    expect((JSON.parse(b1.envelope.payload) as RunState).clockRemainingMs).toBe(210_000);

    // Attempt to inflate clockRemainingMs back up to 599_000
    const r2 = await app.request("/api/witness", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: b1.envelope,
        npcId: "child",
        incident: BASE_INCIDENT,
        clockRemainingMs: 599_000,
      }),
    });
    expect(r2.status).toBe(200);
    const b2 = (await r2.json()) as { envelope: SignedEnvelope };
    expect((JSON.parse(b2.envelope.payload) as RunState).clockRemainingMs).toBeLessThanOrEqual(210_000);
  });

  it("blocks encoded path-traversal variants without leaking repository or parent files", async () => {
    const app = createApp({
      aiClient: createWantedAiClient({ disableLiveGemini: true }),
      hmacSecret: TEST_SECRET,
      rateLimiter: new RateLimiter(),
      webDistDir: tempWebDist,
    });

    const traversalPaths = [
      "/%2e%2e%2fpackage.json",
      "/%252e%252e%2fpackage.json",
      "/..%2fpackage.json",
      "/%2e%2e/package.json",
    ];

    for (const path of traversalPaths) {
      const res = await app.request(path);
      const text = await res.text();
      expect(text, `path ${path} leaked canary package.json`).not.toContain("traversal-canary-package");
      expect(text, `path ${path} leaked repo package.json`).not.toContain("wanted-monorepo");
      if (res.status === 200) {
        expect(
          res.headers.get("content-type") ?? "",
          `path ${path} returned 200 with non-HTML content`,
        ).toContain("text/html");
      } else {
        expect([400, 403, 404], `unexpected status ${res.status} for ${path}`).toContain(res.status);
      }
    }
  });
});
