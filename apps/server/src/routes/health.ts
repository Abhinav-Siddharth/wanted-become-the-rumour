import { Hono } from "hono";
import { THEME_IDS, type ThemeId } from "@wanted/shared";
import type { WantedAiClient } from "../ai/client.js";
import type { RateLimiter } from "../security/rateLimit.js";

export interface HealthRouteDeps {
  defaultTheme: ThemeId;
  aiClient: WantedAiClient;
  rateLimiter: RateLimiter;
}

export function createHealthRoutes(deps: HealthRouteDeps): Hono {
  const router = new Hono();

  const healthPayload = () => ({
    ok: true,
    defaultTheme: deps.defaultTheme,
    nodeVersion: process.version,
    geminiConfigured: deps.aiClient.isGeminiConfigured(),
  });

  router.get("/healthz", (c) => c.json(healthPayload(), 200));
  router.get("/api/healthz", (c) => c.json(healthPayload(), 200));

  router.get("/api/config", (c) =>
    c.json(
      {
        defaultTheme: deps.defaultTheme,
        availableThemes: THEME_IDS,
        limits: {
          textCalls: deps.rateLimiter.maxTextCalls,
          posterCalls: deps.rateLimiter.maxPosterCalls,
          burstPerMin: deps.rateLimiter.burstPerMin,
        },
        geminiConfigured: deps.aiClient.isGeminiConfigured(),
      },
      200,
    ),
  );

  return router;
}
