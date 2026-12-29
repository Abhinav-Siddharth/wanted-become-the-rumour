import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context } from "hono";
import { THEME_IDS, resolveThemeId, type ThemeId } from "@wanted/shared";
import { createWantedAiClient, type WantedAiClient } from "./ai/client.js";
import { createGossipRoute } from "./routes/gossip.js";
import { createHealthRoutes } from "./routes/health.js";
import { createPosterRoute } from "./routes/poster.js";
import { createSeedRoute } from "./routes/seed.js";
import { createWitnessRoute } from "./routes/witness.js";
import { resolveHmacSecret } from "./security/hmac.js";
import {
  MAX_REQUEST_BODY_BYTES,
  RateLimiter,
  extractClientIp,
} from "./security/rateLimit.js";

const DEFAULT_WEB_DIST_DIR = fileURLToPath(
  new URL("../../web/dist", import.meta.url),
);

function escapeJsonForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function injectConfigIntoHtml(
  template: string,
  config: {
    defaultTheme: ThemeId;
    availableThemes: readonly ThemeId[];
    geminiConfigured: boolean;
  },
): string {
  const metaTag = `<meta name="wanted-default-theme" content="${escapeHtmlAttr(config.defaultTheme)}" />`;
  let html = template;
  if (/<meta\s+name="wanted-default-theme"[^>]*>/i.test(html)) {
    html = html.replace(/<meta\s+name="wanted-default-theme"[^>]*>/i, metaTag);
  } else {
    html = html.replace("</head>", `  ${metaTag}\n</head>`);
  }
  const scriptTag = `<script>window.__WANTED_CONFIG__=${escapeJsonForInlineScript(config)};</script>`;
  if (html.includes("</head>")) {
    return html.replace("</head>", `  ${scriptTag}\n</head>`);
  }
  return `${html}\n${scriptTag}`;
}

async function readBoundedJsonBody(
  raw: Request,
): Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; error: string }> {
  const contentLengthHeader = raw.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_REQUEST_BODY_BYTES) {
      return { ok: false, status: 413, error: "payload_too_large" };
    }
  }

  let bytesRead = 0;
  const chunks: Uint8Array[] = [];
  if (raw.body) {
    const reader = raw.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          bytesRead += value.byteLength;
          if (bytesRead > MAX_REQUEST_BODY_BYTES) {
            await reader.cancel();
            return { ok: false, status: 413, error: "payload_too_large" };
          }
          chunks.push(value);
        }
      }
    } catch {
      return { ok: false, status: 400, error: "invalid_body_stream" };
    }
  }

  if (bytesRead === 0) {
    return { ok: true, data: {} };
  }

  const combined = new Uint8Array(bytesRead);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(combined);
    if (!text.trim()) {
      return { ok: true, data: {} };
    }
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: "invalid_json" };
  }
}

export interface CreateAppDeps {
  defaultTheme?: ThemeId;
  aiClient?: WantedAiClient;
  rateLimiter?: RateLimiter;
  hmacSecret?: string;
  now?: () => number;
  webDistDir?: string;
}

const MUTATION_PATHS = new Set([
  "/api/seed-run",
  "/api/witness",
  "/api/gossip",
  "/api/poster-art",
]);

export function createApp(deps: CreateAppDeps = {}): Hono {
  const defaultTheme = resolveThemeId(
    deps.defaultTheme ?? process.env.DEFAULT_THEME,
    "v1-medieval",
  );
  const hmacSecret = resolveHmacSecret(deps.hmacSecret);
  const aiClient = deps.aiClient ?? createWantedAiClient();
  const rateLimiter = deps.rateLimiter ?? new RateLimiter();
  const now = deps.now ?? (() => Date.now());
  const webDistDir = deps.webDistDir ?? DEFAULT_WEB_DIST_DIR;

  const app = new Hono();

  // Basic security headers on every response
  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
  });

  // Burst rate limiter runs FIRST on mutation routes (before HMAC verification)
  app.use("/api/*", async (c, next) => {
    if (c.req.method === "POST" && MUTATION_PATHS.has(c.req.path)) {
      const ip = extractClientIp(c);
      const check = rateLimiter.checkBurst(ip, now());
      if (!check.allowed) {
        c.header("Retry-After", String(check.retryAfterSec));
        return c.json(
          { error: "rate_limit_exceeded", retryAfterSec: check.retryAfterSec },
          429,
        );
      }
    }
    return next();
  });

  // Exempt health/config endpoints and mutation routes
  app.route("/", createHealthRoutes({ defaultTheme, aiClient, rateLimiter }));
  app.route(
    "/",
    createSeedRoute({
      defaultTheme,
      aiClient,
      rateLimiter,
      hmacSecret,
      now,
      readJsonBody: readBoundedJsonBody,
    }),
  );
  app.route(
    "/",
    createWitnessRoute({
      aiClient,
      rateLimiter,
      hmacSecret,
      now,
      readJsonBody: readBoundedJsonBody,
    }),
  );
  app.route(
    "/",
    createGossipRoute({
      aiClient,
      rateLimiter,
      hmacSecret,
      now,
      readJsonBody: readBoundedJsonBody,
    }),
  );
  app.route(
    "/",
    createPosterRoute({
      aiClient,
      rateLimiter,
      hmacSecret,
      now,
      readJsonBody: readBoundedJsonBody,
    }),
  );

  // Unknown API routes return JSON 404 (never HTML fallback)
  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

  const indexHtmlPath = join(webDistDir, "index.html");
  const loadInjectedIndexHtml = (): string | null => {
    if (!existsSync(indexHtmlPath)) {
      return null;
    }
    const rawHtml = readFileSync(indexHtmlPath, "utf8");
    return injectConfigIntoHtml(rawHtml, {
      defaultTheme,
      availableThemes: THEME_IDS,
      geminiConfigured: aiClient.isGeminiConfigured(),
    });
  };

  const serveInjectedHtml = (c: Context) => {
    const html = loadInjectedIndexHtml();
    if (!html) {
      return c.text("Web build not found. Run npm run build.", 503);
    }
    c.header("Cache-Control", "no-store");
    return c.html(html, 200);
  };

  // Intercept /, /index.html BEFORE serveStatic so config injection is never bypassed
  app.get("/", serveInjectedHtml);
  app.get("/index.html", serveInjectedHtml);

  // Disable directory index serving in serveStatic so directories never bypass injection
  if (existsSync(webDistDir)) {
    const staticMiddleware = serveStatic({
      root: webDistDir,
      index: "__disabled_index__",
    });
    app.use("*", async (c, next) => {
      if (c.req.method !== "GET" && c.req.method !== "HEAD") {
        return next();
      }
      if (c.req.path === "/" || c.req.path === "/index.html") {
        return next();
      }
      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(c.req.path);
      } catch {
        return c.text("Bad Request", 400);
      }
      if (decodedPath.includes("\0")) {
        return c.text("Bad Request", 400);
      }
      const resolvedWebDist = resolve(webDistDir);
      const candidate = resolve(resolvedWebDist, `.${decodedPath}`);
      if (candidate !== resolvedWebDist && !candidate.startsWith(`${resolvedWebDist}/`)) {
        return c.text("Forbidden", 403);
      }
      try {
        if (statSync(candidate).isDirectory()) {
          return next();
        }
      } catch {
        // File does not exist; let SPA fallback handle extensionless routes
      }
      return staticMiddleware(c, next);
    });
  }

  // SPA fallback for extensionless client routes; 404 for missing static assets
  app.get("*", (c) => {
    const ext = extname(c.req.path);
    if (ext && ext !== ".html") {
      return c.text("Not Found", 404);
    }
    return serveInjectedHtml(c);
  });

  return app;
}
