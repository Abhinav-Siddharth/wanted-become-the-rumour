import { Hono } from "hono";
import {
  GossipRequestSchema,
  applyGossipExchange,
  flushPendingTransformation,
  getThemePack,
  type RunState,
} from "@wanted/shared";
import type { WantedAiClient } from "../ai/client.js";
import { signRunState, verifyEnvelope } from "../security/hmac.js";
import type { RateLimiter } from "../security/rateLimit.js";

export interface GossipRouteDeps {
  aiClient: WantedAiClient;
  rateLimiter: RateLimiter;
  hmacSecret: string;
  now: () => number;
  readJsonBody: (raw: Request) => Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; error: string }>;
}

export function createGossipRoute(deps: GossipRouteDeps): Hono {
  const router = new Hono();

  router.post("/api/gossip", async (c) => {
    const nowMs = deps.now();
    const bodyRes = await deps.readJsonBody(c.req.raw);
    if (!bodyRes.ok) {
      return c.json({ error: bodyRes.error }, bodyRes.status);
    }

    const parsed = GossipRequestSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return c.json({ error: "invalid_request", details: parsed.error.issues }, 400);
    }

    if (parsed.data.speakerId === parsed.data.listenerId) {
      return c.json({ error: "speaker_equals_listener" }, 400);
    }

    const verified = verifyEnvelope(parsed.data.envelope, deps.hmacSecret, nowMs);
    if (!verified.ok) {
      return c.json({ error: verified.reason }, 403);
    }

    const state = verified.state;
    const quota = deps.rateLimiter.consumeTextCall(
      state.sessionId,
      state.textCallsUsed,
      state.expiresAtMs,
      nowMs,
    );
    if (!quota.allowed) {
      c.header("Retry-After", String(quota.retryAfterSec));
      return c.json(
        { error: "session_text_quota_exceeded", retryAfterSec: quota.retryAfterSec },
        429,
      );
    }

    const theme = getThemePack(state.themeId);
    const flushedBelief = flushPendingTransformation(
      state.belief,
      nowMs,
      parsed.data.playerActionInFlight ?? false,
    );

    const { exchange, meta } = await deps.aiClient.exchangeGossip(
      theme,
      state.seed,
      flushedBelief,
      parsed.data.speakerId,
      parsed.data.listenerId,
      parsed.data.districtId ?? "courtyard",
    );

    const nextBelief = applyGossipExchange({
      state: flushedBelief,
      seed: state.seed,
      exchange,
      nowMs,
      model: meta.model,
      latencyMs: meta.latencyMs,
      source: meta.source,
      playerActionInFlight: parsed.data.playerActionInFlight,
    });

    const nextClockRemainingMs =
      parsed.data.clockRemainingMs !== undefined
        ? Math.min(state.clockRemainingMs, parsed.data.clockRemainingMs)
        : state.clockRemainingMs;
    const nextState: RunState = {
      ...state,
      textCallsUsed: quota.nextCount,
      belief: nextBelief,
      clockRemainingMs: nextClockRemainingMs,
    };
    const envelope = signRunState(nextState, deps.hmacSecret);

    return c.json(
      {
        exchange,
        beliefState: nextBelief,
        envelope,
        meta,
      },
      200,
    );
  });

  return router;
}
