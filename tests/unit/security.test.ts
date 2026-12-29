import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SensoryIncident, SignedEnvelope } from "../../packages/shared/src/index.js";
import { createWantedAiClient } from "../../apps/server/src/ai/client.js";
import { createApp } from "../../apps/server/src/app.js";
import { resolveHmacSecret, signRunState } from "../../apps/server/src/security/hmac.js";
import {
  BURST_WINDOW_MS,
  MAX_POSTER_CALLS_PER_SESSION,
  MAX_REQUEST_BODY_BYTES,
  MAX_TEXT_CALLS_PER_SESSION,
  RateLimiter,
} from "../../apps/server/src/security/rateLimit.js";

const TEST_SECRET = "test-security-hmac-secret-abcdef0123456789";

const SAMPLE_INCIDENT: SensoryIncident = {
  propSocketId: "courtyard_lantern_socket",
  sensoryTags: ["orange_sparks", "tallow_smell"],
  playerVelocity: { vx: 1, vy: 0, vz: 0, speed: 1 },
  witnessClarity: 0.75,
  districtId: "courtyard",
  noiseRadius: 4,
  elapsedMs: 5_000,
  fulfilledDoubtHint: null,
};

let tempWebDir = "";

beforeAll(() => {
  tempWebDir = mkdtempSync(join(tmpdir(), "wanted-security-test-"));
  writeFileSync(
    join(tempWebDir, "index.html"),
    `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="wanted-default-theme" content="placeholder" />
  <title>WANTED Test</title>
</head>
<body><div id="root"></div></body>
</html>`,
    "utf8",
  );
});

afterAll(() => {
  if (tempWebDir) {
    rmSync(tempWebDir, { recursive: true, force: true });
  }
});

function makeTestApp(options: {
  now?: () => number;
  rateLimiter?: RateLimiter;
  defaultTheme?: "v1-medieval" | "v2-edo-yokai";
} = {}) {
  return createApp({
    defaultTheme: options.defaultTheme ?? "v2-edo-yokai",
    aiClient: createWantedAiClient({ disableLiveGemini: true }),
    hmacSecret: TEST_SECRET,
    rateLimiter: options.rateLimiter ?? new RateLimiter(),
    now: options.now,
    webDistDir: tempWebDir,
  });
}

async function seedEnvelope(
  app: ReturnType<typeof createApp>,
  ip = "203.0.113.1",
): Promise<SignedEnvelope> {
  const res = await app.request("/api/seed-run", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify({}),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { envelope: SignedEnvelope };
  return body.envelope;
}

describe("HTTP security, HMAC, rate limiting & config injection", () => {
  it("rejects tampered HMAC payload, tampered signature, and wrong keyVersion with HTTP 403", async () => {
    const app = makeTestApp();
    const env = await seedEnvelope(app);

    // 1. Tampered payload with original signature
    const parsedPayload = JSON.parse(env.payload) as Record<string, unknown>;
    parsedPayload.textCallsUsed = 0;
    parsedPayload.clockRemainingMs = 300_000;
    const tamperedPayloadEnv: SignedEnvelope = {
      ...env,
      payload: JSON.stringify({ ...parsedPayload, clockRemainingMs: 299_000 }),
    };
    const r1 = await app.request("/api/witness", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: tamperedPayloadEnv,
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(r1.status).toBe(403);

    // 2. Tampered signature (flip last hex nibble)
    const flipped = env.signature.endsWith("0") ? "1" : "0";
    const tamperedSigEnv: SignedEnvelope = {
      ...env,
      signature: env.signature.slice(0, -1) + flipped,
    };
    const r2 = await app.request("/api/witness", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: tamperedSigEnv,
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(r2.status).toBe(403);

    // 3. Wrong keyVersion
    const r3 = await app.request("/api/witness", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: { ...env, keyVersion: 2 },
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(r3.status).toBe(403);
  });

  it("rejects expired envelopes (nowMs > expiresAtMs + 60_000) with HTTP 403 while accepting within grace window", async () => {
    let fakeNow = 1_700_000_000_000;
    const app = makeTestApp({ now: () => fakeNow });
    const env = await seedEnvelope(app);
    const state = JSON.parse(env.payload) as { expiresAtMs: number };

    // Exactly at expiresAtMs + 60_000 is allowed
    fakeNow = state.expiresAtMs + 60_000;
    const okRes = await app.request("/api/witness", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: env,
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(okRes.status).toBe(200);

    // 1ms past grace period is rejected with 403
    fakeNow = state.expiresAtMs + 60_001;
    const expiredRes = await app.request("/api/witness", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        envelope: env,
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(expiredRes.status).toBe(403);
  });

  it("fails closed in NODE_ENV=production when RUN_HMAC_SECRET is unset", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.RUN_HMAC_SECRET;
    try {
      process.env.NODE_ENV = "production";
      delete process.env.RUN_HMAC_SECRET;
      expect(() => resolveHmacSecret()).toThrow(/RUN_HMAC_SECRET/);
    } finally {
      if (prevNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevNodeEnv;
      }
      if (prevSecret === undefined) {
        delete process.env.RUN_HMAC_SECRET;
      } else {
        process.env.RUN_HMAC_SECRET = prevSecret;
      }
    }
  });

  it("rejects request bodies > 32 KB with HTTP 413 (declared and streamed)", async () => {
    const app = makeTestApp();
    const oversized = JSON.stringify({ nonce: "x".repeat(MAX_REQUEST_BODY_BYTES + 128) });

    // Declared Content-Length
    const rDeclared = await app.request("/api/seed-run", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(Buffer.byteLength(oversized, "utf8")),
      },
      body: oversized,
    });
    expect(rDeclared.status).toBe(413);

    // Without Content-Length header
    const rStreamed = await app.request("/api/seed-run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: oversized,
    });
    expect(rStreamed.status).toBe(413);
  });

  it("runs burst limiter BEFORE HMAC check, uses rightmost x-forwarded-for IP, returns 429 + Retry-After on #61, and exempts health/config", async () => {
    const fakeNow = 1_700_000_000_000;
    const app = makeTestApp({ now: () => fakeNow });
    const badEnvelope: SignedEnvelope = {
      payload: "{}",
      signature: "0".repeat(64),
      keyVersion: 1,
    };

    // Requests #1..#60 with varying spoofed leftmost IPs but same rightmost IP hit HMAC check (403)
    for (let i = 1; i <= 60; i += 1) {
      const res = await app.request("/api/witness", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `10.0.0.${i}, 203.0.113.99`,
        },
        body: JSON.stringify({
          envelope: badEnvelope,
          npcId: "baker",
          incident: SAMPLE_INCIDENT,
        }),
      });
      expect(res.status, `request #${i} should pass burst and fail HMAC`).toBe(403);
    }

    // Request #61 with another spoofed leftmost IP is blocked by burst limiter BEFORE HMAC (429 + Retry-After)
    const r61 = await app.request("/api/witness", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "192.0.2.77, 203.0.113.99",
      },
      body: JSON.stringify({
        envelope: badEnvelope,
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(r61.status).toBe(429);
    const retryAfter = Number(r61.headers.get("retry-after"));
    expect(Number.isFinite(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);

    // Push past 65 mutation requests from same IP
    for (let i = 62; i <= 65; i += 1) {
      const r = await app.request("/api/witness", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.99",
        },
        body: JSON.stringify({
          envelope: badEnvelope,
          npcId: "baker",
          incident: SAMPLE_INCIDENT,
        }),
      });
      expect(r.status).toBe(429);
    }

    // Distinct rightmost IP is unaffected
    const otherIp = await app.request("/api/witness", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "10.0.0.1, 203.0.113.100",
      },
      body: JSON.stringify({
        envelope: badEnvelope,
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(otherIp.status).toBe(403);

    // /healthz, /api/healthz, and /api/config remain exempt even after 65 mutation requests
    for (const path of ["/healthz", "/api/healthz", "/api/config"]) {
      const exemptRes = await app.request(path, {
        headers: { "x-forwarded-for": "203.0.113.99" },
      });
      expect(exemptRes.status, `${path} must remain exempt from burst limiter`).toBe(200);
    }
  });

  it("enforces authoritative server-side session quotas (35 text, 3 poster) even when replaying textCallsUsed=0 envelopes", async () => {
    let fakeNow = 1_700_000_000_000;
    const app = makeTestApp({ now: () => fakeNow });
    const initialEnvelope = await seedEnvelope(app, "203.0.113.50");

    // Verify replayed envelope genuinely carries textCallsUsed: 0 and posterCallsUsed: 0
    const decoded = JSON.parse(initialEnvelope.payload) as {
      textCallsUsed: number;
      posterCallsUsed: number;
    };
    expect(decoded.textCallsUsed).toBe(0);
    expect(decoded.posterCallsUsed).toBe(0);

    // Replay the ORIGINAL signed envelope for all 35 allowed text calls (mix witness & gossip)
    for (let i = 1; i <= MAX_TEXT_CALLS_PER_SESSION; i += 1) {
      const isGossip = i % 5 === 0;
      const res = await app.request(isGossip ? "/api/gossip" : "/api/witness", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.50",
        },
        body: JSON.stringify(
          isGossip
            ? {
                envelope: initialEnvelope,
                speakerId: "baker",
                listenerId: "child",
                districtId: "courtyard",
              }
            : {
                envelope: initialEnvelope,
                npcId: "baker",
                incident: SAMPLE_INCIDENT,
              },
        ),
      });
      expect(res.status, `text call #${i} should succeed`).toBe(200);
    }

    // Call #36 replaying the same textCallsUsed=0 envelope MUST fail with 429
    const r36 = await app.request("/api/witness", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.50",
      },
      body: JSON.stringify({
        envelope: initialEnvelope,
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(r36.status).toBe(429);
    expect(Number(r36.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);

    // Advance past burst window (still within 5m session TTL) and verify 3 poster calls cap
    fakeNow += BURST_WINDOW_MS + 1_000;
    for (let i = 1; i <= MAX_POSTER_CALLS_PER_SESSION; i += 1) {
      const res = await app.request("/api/poster-art", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.50",
        },
        body: JSON.stringify({
          envelope: initialEnvelope,
          power: "FIRE_BREATH",
          epithet: "The Cinder Snout",
        }),
      });
      expect(res.status, `poster call #${i} should succeed`).toBe(200);
      const body = (await res.json()) as Record<string, unknown>;
      // /api/poster-art is non-mutating: MUST return no envelope
      expect("envelope" in body).toBe(false);
      expect("beliefState" in body).toBe(false);
      expect(body.epithet).toBe("The Cinder Snout");
    }

    // Poster call #4 MUST fail with 429
    const p4 = await app.request("/api/poster-art", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.50",
      },
      body: JSON.stringify({
        envelope: initialEnvelope,
        power: "FIRE_BREATH",
        epithet: "The Cinder Snout",
      }),
    });
    expect(p4.status).toBe(429);
    expect(Number(p4.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);

    // Verify a brand new forged envelope signed with same secret still respects sessionId quota if textCallsUsed >= 35
    const freshState = JSON.parse(initialEnvelope.payload) as Record<string, unknown>;
    const reSigned = signRunState(
      { ...(freshState as Parameters<typeof signRunState>[0]), textCallsUsed: 35 },
      TEST_SECRET,
    );
    const overQuotaRes = await app.request("/api/witness", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.51",
      },
      body: JSON.stringify({
        envelope: reSigned,
        npcId: "baker",
        incident: SAMPLE_INCIDENT,
      }),
    });
    expect(overQuotaRes.status).toBe(429);
  });

  it("injects wanted-default-theme meta and window.__WANTED_CONFIG__ on GET / and /index.html with Cache-Control: no-store", async () => {
    const app = makeTestApp({ defaultTheme: "v2-edo-yokai" });
    for (const path of ["/", "/index.html"]) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const html = await res.text();
      expect(html).toContain('<meta name="wanted-default-theme" content="v2-edo-yokai" />');
      expect(html).not.toContain('content="placeholder"');
      expect(html).toContain("window.__WANTED_CONFIG__=");
      expect(html).toContain('"defaultTheme":"v2-edo-yokai"');
      expect(html).toContain('"availableThemes":[');
    }

    // Unknown API routes return JSON 404 (never injected HTML)
    const api404 = await app.request("/api/does-not-exist");
    expect(api404.status).toBe(404);
    expect(api404.headers.get("content-type")).toContain("application/json");
  });
});
