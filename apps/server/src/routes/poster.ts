import { Hono } from "hono";
import {
  PosterArtRequestSchema,
  getThemePack,
  stripStageDirectionsAndMarkdown,
} from "@wanted/shared";
import type { WantedAiClient } from "../ai/client.js";
import { verifyEnvelope } from "../security/hmac.js";
import type { RateLimiter } from "../security/rateLimit.js";

export interface PosterRouteDeps {
  aiClient: WantedAiClient;
  rateLimiter: RateLimiter;
  hmacSecret: string;
  now: () => number;
  readJsonBody: (raw: Request) => Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; error: string }>;
}

/**
 * Non-mutating poster portrait route: increments server-side poster quota
 * without issuing a competing SignedEnvelope.
 */
export function createPosterRoute(deps: PosterRouteDeps): Hono {
  const router = new Hono();

  router.post("/api/poster-art", async (c) => {
    const nowMs = deps.now();
    const bodyRes = await deps.readJsonBody(c.req.raw);
    if (!bodyRes.ok) {
      return c.json({ error: bodyRes.error }, bodyRes.status);
    }

    const parsed = PosterArtRequestSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return c.json({ error: "invalid_request", details: parsed.error.issues }, 400);
    }

    const verified = verifyEnvelope(parsed.data.envelope, deps.hmacSecret, nowMs);
    if (!verified.ok) {
      return c.json({ error: verified.reason }, 403);
    }

    const state = verified.state;
    const quota = deps.rateLimiter.consumePosterCall(
      state.sessionId,
      state.posterCallsUsed,
      state.expiresAtMs,
      nowMs,
    );
    if (!quota.allowed) {
      c.header("Retry-After", String(quota.retryAfterSec));
      return c.json(
        { error: "session_poster_quota_exceeded", retryAfterSec: quota.retryAfterSec },
        429,
      );
    }

    const theme = getThemePack(state.themeId);
    const sanitizedEpithet =
      stripStageDirectionsAndMarkdown(parsed.data.epithet).slice(0, 42) ||
      theme.protagonist.forms[parsed.data.power].name;
    const { imageDataUrl, meta } = await deps.aiClient.generatePosterArt(
      theme,
      parsed.data.power,
      sanitizedEpithet,
    );

    return c.json(
      {
        imageDataUrl,
        epithet: sanitizedEpithet,
        meta,
      },
      200,
    );
  });

  return router;
}
