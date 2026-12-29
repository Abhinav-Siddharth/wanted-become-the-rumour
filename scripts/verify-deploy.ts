import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { ThemeIdSchema, getThemePack, type ThemeId } from "@wanted/shared";

const DEFAULT_SERVICE = "wanted-game";
const DEFAULT_REGION = "us-central1";
const DEFAULT_PROJECT = process.env.GOOGLE_CLOUD_PROJECT || "gdp-event-jj74cq";
const DEFAULT_OUT_DIR = "test-results/deploy";
const DEFAULT_SAMPLES = 3;
const BURST_TOTAL = 65;
const BURST_WAVE_SIZE = 4; // Low concurrency so Cloud Run keeps traffic on one instance

const TAG_TO_THEME: Record<string, ThemeId> = {
  "v1-medieval": "v1-medieval",
  "v2-edo-yokai": "v2-edo-yokai",
  "v3-gaslight": "v3-gaslight",
  "v4-atomic-57": "v4-atomic-57",
  "v5-masquerade": "v5-masquerade",
  // Optional short aliases for --urls overrides
  v1: "v1-medieval",
  v2: "v2-edo-yokai",
  v3: "v3-gaslight",
  v4: "v4-atomic-57",
  v5: "v5-masquerade",
};

interface TargetVariant {
  tag: string;
  url: string;
  expectedTheme: ThemeId | null;
}

interface HealthPayload {
  ok?: boolean;
  defaultTheme?: string;
  nodeVersion?: string;
  geminiConfigured?: boolean;
}

interface ConfigPayload {
  defaultTheme?: string;
  availableThemes?: string[];
  geminiConfigured?: boolean;
}

interface ApiMeta {
  model?: string;
  latencyMs?: number;
  source?: string;
  errorCode?: string;
}

interface VariantReport {
  tag: string;
  theme: string;
  url: string;
  health: string;
  consoleErrors: number;
  corsErrors: number;
  titleRendered: boolean;
  drawerRendered: boolean;
  seedSource: string;
  seedMs: number;
  seedModel: string;
  witnessSource: string;
  witnessP50: number;
  witnessP95: number;
  gossipSource: string;
  gossipP50: number;
  gossipP95: number;
  latencyTargetMet: boolean;
  burst429At: number | null;
  retryAfter: string | null;
  burstStatuses: Record<string, number>;
  screenshots: string[];
  failures: string[];
  passed: boolean;
}

interface CliOptions {
  service: string;
  region: string;
  project: string;
  account: string | null;
  outDir: string;
  samples: number;
  urlsOverride: string | null;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    service: DEFAULT_SERVICE,
    region: DEFAULT_REGION,
    project: DEFAULT_PROJECT,
    account: null,
    outDir: DEFAULT_OUT_DIR,
    samples: DEFAULT_SAMPLES,
    urlsOverride: null,
  };
  for (const arg of argv) {
    if (arg.startsWith("--urls=")) {
      opts.urlsOverride = arg.slice("--urls=".length).trim();
    } else if (arg.startsWith("--service=")) {
      opts.service = arg.slice("--service=".length).trim();
    } else if (arg.startsWith("--region=")) {
      opts.region = arg.slice("--region=".length).trim();
    } else if (arg.startsWith("--project=")) {
      opts.project = arg.slice("--project=".length).trim();
    } else if (arg.startsWith("--account=")) {
      opts.account = arg.slice("--account=".length).trim();
    } else if (arg.startsWith("--out-dir=")) {
      opts.outDir = arg.slice("--out-dir=".length).trim();
    } else if (arg.startsWith("--samples=")) {
      const n = Number(arg.slice("--samples=".length));
      if (Number.isFinite(n) && n >= 1 && n <= 10) {
        opts.samples = Math.floor(n);
      }
    }
  }
  return opts;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return -1;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return Math.round(sorted[idx]);
}

function normalizeUrl(raw: string): string {
  return raw.replace(/\/+$/, "");
}

function discoverTargets(opts: CliOptions): TargetVariant[] {
  if (opts.urlsOverride) {
    return opts.urlsOverride
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const eqIdx = entry.indexOf("=");
        if (eqIdx <= 0) {
          throw new Error(`Invalid --urls entry "${entry}". Expected tag=https://...`);
        }
        const tag = entry.slice(0, eqIdx).trim();
        const url = normalizeUrl(entry.slice(eqIdx + 1).trim());
        return {
          tag,
          url,
          expectedTheme: TAG_TO_THEME[tag] ?? null,
        };
      });
  }

  const homeBin = process.env.HOME ? join(process.env.HOME, ".local", "bin") : "";
  const envPath = homeBin ? `${homeBin}:${process.env.PATH ?? ""}` : process.env.PATH ?? "";
  const gcloudArgs = [
    "run",
    "services",
    "describe",
    opts.service,
    `--region=${opts.region}`,
    `--project=${opts.project}`,
    "--format=json(status.traffic)",
    "--quiet",
  ];
  if (opts.account) {
    gcloudArgs.push(`--account=${opts.account}`);
  }
  const stdout = execFileSync("gcloud", gcloudArgs, {
    encoding: "utf8",
    env: { ...process.env, PATH: envPath },
    timeout: 30_000,
  });

  const parsed = JSON.parse(stdout) as {
    status?: { traffic?: Array<{ tag?: string; url?: string }> };
  };
  const traffic = parsed.status?.traffic ?? [];
  const targets = traffic
    .filter((entry): entry is { tag: string; url: string } =>
      Boolean(entry.tag && entry.url),
    )
    .map((entry) => ({
      tag: entry.tag,
      url: normalizeUrl(entry.url),
      expectedTheme: TAG_TO_THEME[entry.tag] ?? null,
    }))
    .sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true }));

  return targets;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<{ status: number; headers: Headers; body: T | null; rawText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const rawText = await res.text();
    let body: T | null = null;
    try {
      body = JSON.parse(rawText) as T;
    } catch {
      body = null;
    }
    return { status: res.status, headers: res.headers, body, rawText };
  } finally {
    clearTimeout(timer);
  }
}

async function runBurstTest(baseUrl: string): Promise<{
  first429At: number | null;
  retryAfter: string | null;
  statuses: Record<string, number>;
}> {
  const statuses: Record<string, number> = {};
  let first429At: number | null = null;
  let retryAfter: string | null = null;

  // Minimal valid WitnessRequest shape so requests pass body parsing and fail HMAC (403)
  // before hitting the IP burst limiter (429). Zero Gemini API calls occur.
  const dummyPayload = JSON.stringify({
    envelope: {
      payload: "{}",
      signature: "0".repeat(64),
      keyVersion: 1,
    },
    npcId: "baker",
    incident: {
      propSocketId: "courtyard_lantern_socket",
      sensoryTags: ["orange_sparks"],
      playerVelocity: { vx: 0, vy: 0, vz: 0, speed: 0 },
      witnessClarity: 0.5,
      districtId: "courtyard",
      noiseRadius: 2,
      elapsedMs: 1000,
    },
  });

  let sent = 0;
  while (sent < BURST_TOTAL) {
    const waveCount = Math.min(BURST_WAVE_SIZE, BURST_TOTAL - sent);
    const waveIndices = Array.from({ length: waveCount }, (_, i) => sent + i + 1);
    const results = await Promise.all(
      waveIndices.map(async (reqIndex) => {
        const res = await fetchJsonWithTimeout<Record<string, unknown>>(
          `${baseUrl}/api/witness`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: dummyPayload,
          },
          10_000,
        );
        return {
          reqIndex,
          status: res.status,
          retryAfter: res.headers.get("retry-after"),
        };
      }),
    );

    for (const r of results.sort((a, b) => a.reqIndex - b.reqIndex)) {
      const key = String(r.status);
      statuses[key] = (statuses[key] ?? 0) + 1;
      if (r.status === 429 && first429At === null) {
        first429At = r.reqIndex;
        retryAfter = r.retryAfter;
      }
    }
    sent += waveCount;
  }

  return { first429At, retryAfter, statuses };
}

function formatSummaryMarkdown(reports: VariantReport[]): string {
  const header = [
    "| tag | theme | url | health | consoleErrors | seedSource | seedMs | witnessSource | witnessP50 | witnessP95 | gossipSource | gossipP50 | gossipP95 | burst429At | retryAfter | passed |",
    "| :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: |",
  ];
  const rows = reports.map((r) =>
    [
      r.tag,
      r.theme,
      r.url,
      r.health,
      String(r.consoleErrors),
      r.seedSource,
      r.seedMs >= 0 ? `${r.seedMs}ms` : "n/a",
      r.witnessSource,
      r.witnessP50 >= 0 ? `${r.witnessP50}ms` : "n/a",
      r.witnessP95 >= 0 ? `${r.witnessP95}ms` : "n/a",
      r.gossipSource,
      r.gossipP50 >= 0 ? `${r.gossipP50}ms` : "n/a",
      r.gossipP95 >= 0 ? `${r.gossipP95}ms` : "n/a",
      r.burst429At !== null ? `#${r.burst429At}` : "NONE",
      r.retryAfter ?? "none",
      r.passed ? "PASS" : "FAIL",
    ]
      .map((cell) => ` ${cell} `)
      .join("|")
      .replace(/^/, "|")
      .replace(/$/, "|"),
  );
  return [...header, ...rows].join("\n");
}

async function verifyVariant(
  target: TargetVariant,
  opts: CliOptions,
  browser: Awaited<ReturnType<typeof chromium.launch>>,
): Promise<VariantReport> {
  const report: VariantReport = {
    tag: target.tag,
    theme: target.expectedTheme ?? "unknown",
    url: target.url,
    health: "FAIL",
    consoleErrors: 0,
    corsErrors: 0,
    titleRendered: false,
    drawerRendered: false,
    seedSource: "NONE",
    seedMs: -1,
    seedModel: "",
    witnessSource: "NONE",
    witnessP50: -1,
    witnessP95: -1,
    gossipSource: "NONE",
    gossipP50: -1,
    gossipP95: -1,
    latencyTargetMet: false,
    burst429At: null,
    retryAfter: null,
    burstStatuses: {},
    screenshots: [],
    failures: [],
    passed: false,
  };

  // 1. Warm up + verify /api/healthz & /api/config (GFE intercepts /healthz with 404 on Cloud Run)
  try {
    await fetchJsonWithTimeout<HealthPayload>(`${target.url}/api/healthz`, {}, 25_000);
    const health = await fetchJsonWithTimeout<HealthPayload>(
      `${target.url}/api/healthz`,
      {},
      15_000,
    );
    const config = await fetchJsonWithTimeout<ConfigPayload>(
      `${target.url}/api/config`,
      {},
      15_000,
    );

    const detectedTheme = health.body?.defaultTheme ?? config.body?.defaultTheme ?? "";
    if (ThemeIdSchema.safeParse(detectedTheme).success) {
      report.theme = detectedTheme;
    }

    const healthOk =
      health.status === 200 &&
      health.body?.ok === true &&
      health.body?.geminiConfigured === true;
    const configOk =
      config.status === 200 && config.body?.geminiConfigured === true;
    const themeOk =
      !target.expectedTheme ||
      (health.body?.defaultTheme === target.expectedTheme &&
        config.body?.defaultTheme === target.expectedTheme);

    if (!healthOk) {
      report.failures.push(
        `/api/healthz failed (status=${health.status}, geminiConfigured=${health.body?.geminiConfigured})`,
      );
    }
    if (!configOk) {
      report.failures.push(
        `/api/config failed (status=${config.status}, geminiConfigured=${config.body?.geminiConfigured})`,
      );
    }
    if (!themeOk) {
      report.failures.push(
        `defaultTheme mismatch (expected=${target.expectedTheme}, health=${health.body?.defaultTheme}, config=${config.body?.defaultTheme})`,
      );
    }
    if (healthOk && configOk && themeOk) {
      report.health = "200 OK";
    }
  } catch (err) {
    report.failures.push(
      `health/config request error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // 2. Incognito Playwright verification (zero cookies, zero auth headers)
  const witnessSources: string[] = [];
  const witnessLatencies: number[] = [];
  const gossipSources: string[] = [];
  const gossipLatencies: number[] = [];

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: {},
  });

  try {
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        report.consoleErrors += 1;
        const text = msg.text();
        if (/cors|access-control-allow-origin/i.test(text)) {
          report.corsErrors += 1;
        }
      }
    });
    page.on("pageerror", () => {
      report.consoleErrors += 1;
    });

    const seedRespPromise = page
      .waitForResponse(
        (res) =>
          res.url().includes("/api/seed-run") &&
          res.request().method() === "POST",
        { timeout: 15_000 },
      )
      .catch(() => null);

    await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 25_000 });

    const expectedThemeId = ThemeIdSchema.safeParse(report.theme).success
      ? (report.theme as ThemeId)
      : "v1-medieval";
    const themePack = getThemePack(expectedThemeId);

    const docTitle = await page.title();
    const bodyText = (await page.locator("body").innerText().catch(() => "")) ?? "";
    report.titleRendered =
      docTitle.includes(themePack.title) || bodyText.includes(themePack.title);
    if (!report.titleRendered) {
      report.failures.push(
        `theme title "${themePack.title}" not rendered (document.title="${docTitle}")`,
      );
    }

    let seedEnvelope: unknown = null;
    const autoSeedResp = await seedRespPromise;
    if (autoSeedResp && autoSeedResp.ok()) {
      const seedJson = (await autoSeedResp.json()) as {
        envelope?: unknown;
        meta?: ApiMeta;
      };
      seedEnvelope = seedJson.envelope ?? null;
      report.seedSource = seedJson.meta?.source ?? "UNKNOWN";
      report.seedMs = seedJson.meta?.latencyMs ?? -1;
      report.seedModel = seedJson.meta?.model ?? "";
    }

    // Fallback explicit in-browser /api/seed-run if auto-seed did not complete
    if (!seedEnvelope) {
      const manualSeed = await page.evaluate(async (themeId) => {
        const t0 = performance.now();
        const res = await fetch("/api/seed-run", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ themeId, nonce: `verify-${Date.now()}` }),
        });
        const data = (await res.json()) as {
          envelope?: unknown;
          meta?: { source?: string; latencyMs?: number; model?: string; errorCode?: string };
        };
        return {
          ok: res.ok,
          status: res.status,
          wallMs: Math.round(performance.now() - t0),
          envelope: data.envelope ?? null,
          meta: data.meta ?? null,
        };
      }, expectedThemeId);

      if (manualSeed.ok && manualSeed.envelope) {
        seedEnvelope = manualSeed.envelope;
        report.seedSource = manualSeed.meta?.source ?? "UNKNOWN";
        report.seedMs = manualSeed.meta?.latencyMs ?? manualSeed.wallMs;
        report.seedModel = manualSeed.meta?.model ?? "";
      } else {
        report.failures.push(`/api/seed-run failed (status=${manualSeed.status})`);
      }
    }

    if (report.seedSource !== "LIVE_GEMINI") {
      report.failures.push(
        `/api/seed-run source was ${report.seedSource} (expected LIVE_GEMINI, ${report.seedMs}ms)`,
      );
    }
    if (report.seedMs >= 10_000) {
      report.failures.push(`/api/seed-run exceeded 10s (${report.seedMs}ms)`);
    }

    const titleShot = join(opts.outDir, `${target.tag}-title.png`);
    await page.screenshot({ path: titleShot, fullPage: false });
    report.screenshots.push(titleShot);

    // Click Play if title button is visible
    const playBtn = page.getByTestId("play-button");
    if (await playBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await playBtn.click();
      await page.waitForTimeout(300);
    }

    // Drive serialized witness + gossip roundtrips via in-browser fetch (same-origin)
    if (seedEnvelope) {
      const roundtrip = await page.evaluate(
        async ({ initialEnvelope, sampleCount }) => {
          let envelope: unknown = initialEnvelope;
          const witness: Array<{
            status: number;
            source: string;
            latencyMs: number;
            errorCode?: string;
          }> = [];
          const gossip: Array<{
            status: number;
            source: string;
            latencyMs: number;
            errorCode?: string;
          }> = [];

          const incidents = [
            {
              npcId: "baker",
              incident: {
                propSocketId: "courtyard_lantern_socket",
                sensoryTags: ["orange_sparks", "tallow_smell", "cracking_glass"],
                playerVelocity: { vx: 1.8, vy: 0.4, vz: 0, speed: 1.84 },
                witnessClarity: 0.85,
                districtId: "courtyard",
                noiseRadius: 5.5,
                elapsedMs: 11_000,
              },
            },
            {
              npcId: "child",
              incident: {
                propSocketId: "courtyard_flour_socket",
                sensoryTags: ["white_flour_cloud", "empty_footprints", "muffled_thump"],
                playerVelocity: { vx: 2.2, vy: 0.8, vz: 0.5, speed: 2.39 },
                witnessClarity: 0.78,
                districtId: "courtyard",
                noiseRadius: 4.8,
                elapsedMs: 19_000,
              },
            },
            {
              npcId: "merchant",
              incident: {
                propSocketId: "courtyard_awning_socket",
                sensoryTags: ["snapping_canvas", "upward_shadow", "loose_feathers"],
                playerVelocity: { vx: 3.1, vy: 0.2, vz: 1.4, speed: 3.41 },
                witnessClarity: 0.82,
                districtId: "market",
                noiseRadius: 5.2,
                elapsedMs: 26_000,
              },
            },
          ];

          const pairs = [
            { speakerId: "baker", listenerId: "innkeeper", districtId: "courtyard" },
            { speakerId: "child", listenerId: "merchant", districtId: "market" },
            { speakerId: "merchant", listenerId: "blacksmith", districtId: "forge" },
          ];

          for (let i = 0; i < sampleCount; i += 1) {
            const wInput = incidents[i % incidents.length];
            const tw = performance.now();
            const wRes = await fetch("/api/witness", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                envelope,
                npcId: wInput.npcId,
                incident: wInput.incident,
              }),
            });
            const wJson = (await wRes.json()) as {
              envelope?: unknown;
              meta?: { source?: string; latencyMs?: number; errorCode?: string };
            };
            if (wRes.ok && wJson.envelope) {
              envelope = wJson.envelope;
            }
            witness.push({
              status: wRes.status,
              source: wJson.meta?.source ?? "UNKNOWN",
              latencyMs: wJson.meta?.latencyMs ?? Math.round(performance.now() - tw),
              errorCode: wJson.meta?.errorCode,
            });

            const gInput = pairs[i % pairs.length];
            const tg = performance.now();
            const gRes = await fetch("/api/gossip", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                envelope,
                speakerId: gInput.speakerId,
                listenerId: gInput.listenerId,
                districtId: gInput.districtId,
              }),
            });
            const gJson = (await gRes.json()) as {
              envelope?: unknown;
              meta?: { source?: string; latencyMs?: number; errorCode?: string };
            };
            if (gRes.ok && gJson.envelope) {
              envelope = gJson.envelope;
            }
            gossip.push({
              status: gRes.status,
              source: gJson.meta?.source ?? "UNKNOWN",
              latencyMs: gJson.meta?.latencyMs ?? Math.round(performance.now() - tg),
              errorCode: gJson.meta?.errorCode,
            });
          }

          return { witness, gossip };
        },
        { initialEnvelope: seedEnvelope, sampleCount: opts.samples },
      );

      for (const w of roundtrip.witness) {
        witnessSources.push(w.source);
        witnessLatencies.push(w.latencyMs);
        if (w.status !== 200 || w.source !== "LIVE_GEMINI") {
          report.failures.push(
            `/api/witness sample failed (status=${w.status}, source=${w.source}, latencyMs=${w.latencyMs}, err=${w.errorCode ?? "none"})`,
          );
        }
      }
      for (const g of roundtrip.gossip) {
        gossipSources.push(g.source);
        gossipLatencies.push(g.latencyMs);
        if (g.status !== 200 || g.source !== "LIVE_GEMINI") {
          report.failures.push(
            `/api/gossip sample failed (status=${g.status}, source=${g.source}, latencyMs=${g.latencyMs}, err=${g.errorCode ?? "none"})`,
          );
        }
      }
    }

    report.witnessSource =
      witnessSources.length === 0
        ? "NONE"
        : witnessSources.every((s) => s === "LIVE_GEMINI")
          ? "LIVE_GEMINI"
          : witnessSources.join("/");
    report.gossipSource =
      gossipSources.length === 0
        ? "NONE"
        : gossipSources.every((s) => s === "LIVE_GEMINI")
          ? "LIVE_GEMINI"
          : gossipSources.join("/");
    report.witnessP50 = percentile(witnessLatencies, 50);
    report.witnessP95 = percentile(witnessLatencies, 95);
    report.gossipP50 = percentile(gossipLatencies, 50);
    report.gossipP95 = percentile(gossipLatencies, 95);
    report.latencyTargetMet =
      report.witnessP95 > 0 &&
      report.witnessP95 < 1200 &&
      report.gossipP95 > 0 &&
      report.gossipP95 < 1200;
    if (!report.latencyTargetMet) {
      console.warn(
        `[verify-deploy] WARNING (${target.tag}): p95 latency target (<1200ms) missed (witnessP95=${report.witnessP95}ms, gossipP95=${report.gossipP95}ms)`,
      );
    }

    // Open [Tab] Village Mind Drawer and capture screenshot
    await page.keyboard.press("Tab");
    const drawer = page.getByTestId("village-mind-drawer");
    report.drawerRendered = await drawer
      .isVisible({ timeout: 5_000 })
      .catch(() => false);
    if (!report.drawerRendered) {
      report.failures.push("Village Mind drawer did not open on [Tab]");
    }
    await page.waitForTimeout(250);
    const drawerShot = join(opts.outDir, `${target.tag}-village-mind.png`);
    await page.screenshot({ path: drawerShot, fullPage: false });
    report.screenshots.push(drawerShot);

    if (report.consoleErrors > 0) {
      report.failures.push(
        `browser reported ${report.consoleErrors} console/page error(s) (${report.corsErrors} CORS)`,
      );
    }
  } catch (err) {
    report.failures.push(
      `playwright error: ${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    await context.close();
  }

  // 3. Burst rate-limit test (waves <= 10 concurrent so Cloud Run does not autoscale mid-burst)
  try {
    const burst = await runBurstTest(target.url);
    report.burst429At = burst.first429At;
    report.retryAfter = burst.retryAfter;
    report.burstStatuses = burst.statuses;
    if (burst.first429At === null) {
      report.failures.push(
        `burst test did not return HTTP 429 within ${BURST_TOTAL} requests (statuses=${JSON.stringify(burst.statuses)})`,
      );
    } else if (!burst.retryAfter) {
      report.failures.push(
        `HTTP 429 at request #${burst.first429At} was missing Retry-After header`,
      );
    }
  } catch (err) {
    report.failures.push(
      `burst test error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  report.passed = report.failures.length === 0;
  return report;
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  mkdirSync(opts.outDir, { recursive: true });

  const targets = discoverTargets(opts);
  if (targets.length === 0) {
    console.error("No tagged Cloud Run URLs discovered.");
    process.exitCode = 1;
    return;
  }

  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
  });

  const reports: VariantReport[] = [];
  try {
    for (const target of targets) {
      const report = await verifyVariant(target, opts, browser);
      reports.push(report);
    }
  } finally {
    await browser.close();
  }

  const summaryPath = join(opts.outDir, "summary.json");
  writeFileSync(summaryPath, JSON.stringify({ generatedAt: new Date().toISOString(), reports }, null, 2));

  console.log("\n### Cloud Run Verification Summary\n");
  console.log(formatSummaryMarkdown(reports));
  console.log("\n### JSON Summary\n");
  console.log(JSON.stringify(reports, null, 2));

  const failedCount = reports.filter((r) => !r.passed).length;
  if (failedCount > 0) {
    console.error(`\nVerification FAILED for ${failedCount}/${reports.length} variant(s).`);
    process.exitCode = 1;
  } else {
    console.log(`\nVerification PASSED for all ${reports.length} variant(s).`);
  }
}

void main();
