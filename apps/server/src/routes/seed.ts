import crypto from "node:crypto";
import { Hono } from "hono";
import {
  SeedRunRequestSchema,
  createInitialBeliefState,
  getThemePack,
  resolveThemeId,
  sanitizeSeedOpeningProps,
  type RunState,
  type ThemeId,
} from "@wanted/shared";
import type { WantedAiClient } from "../ai/client.js";
import { signRunState } from "../security/hmac.js";
import {
  SESSION_TTL_MS,
  extractClientIp,
  type RateLimiter,
} from "../security/rateLimit.js";

export interface SeedRouteDeps {
  defaultTheme: ThemeId;
  aiClient: WantedAiClient;
  rateLimiter: RateLimiter;
  hmacSecret: string;
  now: () => number;
  readJsonBody: (raw: Request) => Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; error: string }>;
}

export function createSeedRoute(deps: SeedRouteDeps): Hono {
  const router = new Hono();

  router.post("/api/seed-run", async (c) => {
    const nowMs = deps.now();
    const ip = extractClientIp(c);
    const sessionCheck = deps.rateLimiter.checkSessionCreate(ip, nowMs);
    if (!sessionCheck.allowed) {
      c.header("Retry-After", String(sessionCheck.retryAfterSec));
      return c.json(
        { error: "session_rate_limit_exceeded", retryAfterSec: sessionCheck.retryAfterSec },
        429,
      );
    }

    const bodyRes = await deps.readJsonBody(c.req.raw);
    if (!bodyRes.ok) {
      return c.json({ error: bodyRes.error }, bodyRes.status);
    }

    const parsed = SeedRunRequestSchema.safeParse(bodyRes.data ?? {});
    if (!parsed.success) {
      return c.json({ error: "invalid_request", details: parsed.error.issues }, 400);
    }

    const themeId = resolveThemeId(parsed.data.themeId, deps.defaultTheme);
    const theme = getThemePack(themeId);
    const entropy = `${parsed.data.nonce ?? crypto.randomBytes(6).toString("hex")}-${nowMs}`;

    const { seed: rawSeed, meta } = await deps.aiClient.seedRun(theme, entropy);
    const seed = sanitizeSeedOpeningProps(rawSeed, theme);
    const belief = createInitialBeliefState();
    const sessionId = crypto.randomUUID();
    const expiresAtMs = nowMs + SESSION_TTL_MS;

    const runState: RunState = {
      sessionId,
      themeId,
      createdAtMs: nowMs,
      expiresAtMs,
      textCallsUsed: 0,
      posterCallsUsed: 0,
      seed,
      belief,
      clockRemainingMs: 300_000,
    };

    deps.rateLimiter.registerSession(sessionId, expiresAtMs, nowMs);
    const envelope = signRunState(runState, deps.hmacSecret);

    return c.json(
      {
        seed,
        beliefState: belief,
        envelope,
        meta,
      },
      200,
    );
  });

  return router;
}
