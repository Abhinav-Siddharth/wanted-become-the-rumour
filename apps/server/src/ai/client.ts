import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  GossipExchangeSchema,
  ProceduralVillageSeedSchema,
  WitnessInterpretationSchema,
  buildFallbackGossip,
  buildFallbackSeed,
  buildFallbackWitness,
  sanitizeOrFallbackBark,
  zodToGeminiJsonSchema,
  type BeliefState,
  type GossipExchange,
  type InferenceMeta,
  type NpcId,
  type PowerType,
  type ProceduralVillageSeed,
  type SensoryIncident,
  type ThemePack,
  type WitnessInterpretation,
} from "@wanted/shared";
import {
  buildGossipSystemPrompt,
  buildGossipUserPrompt,
  buildPosterArtPrompt,
  buildSeedSystemPrompt,
  buildSeedUserPrompt,
  buildWitnessSystemPrompt,
  buildWitnessUserPrompt,
} from "./prompts.js";

export const MODEL_SEED = "gemini-helium";
export const MODEL_WITNESS = "gemini-3.5-flash-lite";
export const MODEL_GOSSIP = "gemini-3.5-flash-lite";
export const MODEL_POSTER_PRIMARY = "gemini-3.1-flash-lite-image";
export const MODEL_POSTER_FALLBACK = "gemini-nano-banana-3";

export const TIMEOUT_SEED_MS = 8_000;
export const TIMEOUT_WITNESS_MS = 1_800;
export const TIMEOUT_GOSSIP_MS = 1_800;
export const TIMEOUT_POSTER_MS = 6_000;

const SEED_JSON_SCHEMA = zodToGeminiJsonSchema(ProceduralVillageSeedSchema);
const WITNESS_JSON_SCHEMA = zodToGeminiJsonSchema(WitnessInterpretationSchema);
const GOSSIP_JSON_SCHEMA = zodToGeminiJsonSchema(GossipExchangeSchema);

export interface GenAiLike {
  models: {
    generateContent(params: {
      model: string;
      contents: string;
      config?: Record<string, unknown>;
    }): Promise<{
      text?: string;
      candidates?: Array<{
        content?: {
          parts?: Array<{
            thought?: boolean;
            inlineData?: { data?: string; mimeType?: string };
          }>;
        };
      }>;
    }>;
  };
}

export interface WantedAiClient {
  isGeminiConfigured(): boolean;
  seedRun(
    theme: ThemePack,
    entropy: string,
  ): Promise<{ seed: ProceduralVillageSeed; meta: InferenceMeta }>;
  interpretWitness(
    theme: ThemePack,
    belief: BeliefState,
    npcId: NpcId,
    incident: SensoryIncident,
    villageName?: string,
  ): Promise<{ interpretation: WitnessInterpretation; meta: InferenceMeta }>;
  exchangeGossip(
    theme: ThemePack,
    seed: ProceduralVillageSeed,
    belief: BeliefState,
    speakerId: NpcId,
    listenerId: NpcId,
    districtId: string,
  ): Promise<{ exchange: GossipExchange; meta: InferenceMeta }>;
  generatePosterArt(
    theme: ThemePack,
    power: PowerType,
    epithet: string,
  ): Promise<{ imageDataUrl: string | null; meta: InferenceMeta }>;
}

export interface CreateAiClientOptions {
  genAi?: GenAiLike;
  disableLiveGemini?: boolean;
  project?: string;
  location?: string;
  timeouts?: {
    seedMs?: number;
    witnessMs?: number;
    gossipMs?: number;
    posterMs?: number;
  };
}

function classifyErrorCode(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { name?: string; status?: number; code?: string | number; message?: string };
    if (e.name === "AbortError" || /abort|timeout/i.test(e.message ?? "")) {
      return "TIMEOUT";
    }
    if (typeof e.status === "number") {
      return `HTTP_${e.status}`;
    }
    if (e.code !== undefined) {
      return String(e.code).slice(0, 32);
    }
    if (e.name) {
      return e.name.slice(0, 32);
    }
  }
  return "AI_ERROR";
}

async function withAbortTimeout<T>(
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException(`Timed out after ${timeoutMs}ms`, "AbortError"));
  }, timeoutMs);

  let abortListener: (() => void) | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    abortListener = () => {
      reject(
        controller.signal.reason instanceof Error
          ? controller.signal.reason
          : new Error(`TIMEOUT_${timeoutMs}`),
      );
    };
    controller.signal.addEventListener("abort", abortListener, { once: true });
  });

  try {
    return await Promise.race([fn(controller.signal), timeoutPromise]);
  } finally {
    clearTimeout(timer);
    if (abortListener) {
      controller.signal.removeEventListener("abort", abortListener);
    }
  }
}

function extractImageDataUrl(res: {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        thought?: boolean;
        inlineData?: { data?: string; mimeType?: string };
      }>;
    };
  }>;
}): string | null {
  for (const candidate of res.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if (!part.thought && part.inlineData?.data) {
        const mime = part.inlineData.mimeType || "image/png";
        return `data:${mime};base64,${part.inlineData.data}`;
      }
    }
  }
  return null;
}

function truncateStringToLimit(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) {
    return trimmed;
  }
  const sliced = trimmed.slice(0, max);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > Math.floor(max * 0.6)) {
    return sliced.slice(0, lastSpace).trim();
  }
  return sliced.trim();
}

/**
 * Caps overly long string properties to Zod max lengths before strict parsing.
 * Never alters enums, numeric values, required keys, or unknown keys.
 */
function clampStringFields(
  raw: unknown,
  limits: Record<string, number>,
  label: string,
): unknown {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }
  const obj = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...obj };
  const truncated: string[] = [];
  for (const [key, max] of Object.entries(limits)) {
    const val = out[key];
    if (typeof val === "string" && val.length > max) {
      out[key] = truncateStringToLimit(val, max);
      truncated.push(`${key}(${val.length}->${max})`);
    }
  }
  if (label === "seed" && Array.isArray(out.relationships)) {
    out.relationships = out.relationships.map((entry, idx) => {
      if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
        return entry;
      }
      const rel = entry as Record<string, unknown>;
      if (typeof rel.reason === "string" && rel.reason.length > 60) {
        truncated.push(`relationships[${idx}].reason(${rel.reason.length}->60)`);
        return { ...rel, reason: truncateStringToLimit(rel.reason, 60) };
      }
      return entry;
    });
  }
  if (truncated.length > 0) {
    console.warn(`[ai] Truncated ${label} string field(s): ${truncated.join(", ")}`);
  }
  return out;
}

const SEED_STRING_LIMITS: Record<string, number> = {
  villageName: 32,
  openingLoreLine: 110,
};

const WITNESS_STRING_LIMITS: Record<string, number> = {
  perceivedNarrative: 180,
  spokenBark: 70,
  exaggerationHook: 90,
  scepticDoubtHint: 80,
};

const GOSSIP_STRING_LIMITS: Record<string, number> = {
  speakerLine: 75,
  listenerReply: 75,
  mutatedRumourSummary: 120,
  wantedPosterEpithet: 42,
};

function parseJsonResponse(text: string | undefined): unknown {
  if (!text || !text.trim()) {
    throw new Error("EMPTY_RESPONSE");
  }
  const trimmed = text.trim();
  const unfenced = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    : trimmed;
  return JSON.parse(unfenced);
}

export function createWantedAiClient(
  options: CreateAiClientOptions = {},
): WantedAiClient {
  const disabled =
    options.disableLiveGemini ??
    process.env.DISABLE_LIVE_GEMINI === "true";
  const project = options.project ?? process.env.GOOGLE_CLOUD_PROJECT;
  const location = options.location ?? process.env.GOOGLE_CLOUD_LOCATION ?? "global";
  const enterpriseEnv = process.env.GOOGLE_GENAI_USE_ENTERPRISE;

  let client: GenAiLike | null = options.genAi ?? null;
  if (!client && !disabled) {
    if (project && project.trim().length > 0) {
      client = new GoogleGenAI({
        enterprise: enterpriseEnv === undefined ? true : enterpriseEnv === "true",
        project,
        location,
      }) as unknown as GenAiLike;
    } else {
      console.warn(
        "[ai] GOOGLE_CLOUD_PROJECT unset; degrading to FALLBACK_DETERMINISTIC.",
      );
    }
  }

  const seedTimeoutMs = options.timeouts?.seedMs ?? TIMEOUT_SEED_MS;
  const witnessTimeoutMs = options.timeouts?.witnessMs ?? TIMEOUT_WITNESS_MS;
  const gossipTimeoutMs = options.timeouts?.gossipMs ?? TIMEOUT_GOSSIP_MS;
  const posterTimeoutMs = options.timeouts?.posterMs ?? TIMEOUT_POSTER_MS;

  const isGeminiConfigured = (): boolean => client !== null && !disabled;

  return {
    isGeminiConfigured,

    async seedRun(theme, entropy) {
      const startedAt = Date.now();
      if (!client) {
        return {
          seed: buildFallbackSeed(theme, entropy),
          meta: {
            model: MODEL_SEED,
            latencyMs: Date.now() - startedAt,
            source: "FALLBACK_DETERMINISTIC",
            errorCode: disabled ? "DISABLED" : "UNCONFIGURED",
          },
        };
      }

      try {
        const res = await withAbortTimeout(seedTimeoutMs, (signal) =>
          client.models.generateContent({
            model: MODEL_SEED,
            contents: buildSeedUserPrompt(theme, entropy),
            config: {
              abortSignal: signal,
              systemInstruction: buildSeedSystemPrompt(theme),
              responseMimeType: "application/json",
              responseJsonSchema: SEED_JSON_SCHEMA,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          }),
        );
        const parsed = ProceduralVillageSeedSchema.parse(
          clampStringFields(parseJsonResponse(res.text), SEED_STRING_LIMITS, "seed"),
        );
        return {
          seed: parsed,
          meta: {
            model: MODEL_SEED,
            latencyMs: Math.max(1, Date.now() - startedAt),
            source: "LIVE_GEMINI",
          },
        };
      } catch (err) {
        return {
          seed: buildFallbackSeed(theme, entropy),
          meta: {
            model: MODEL_SEED,
            latencyMs: Math.max(1, Date.now() - startedAt),
            source: "FALLBACK_DETERMINISTIC",
            errorCode: classifyErrorCode(err),
          },
        };
      }
    },

    async interpretWitness(theme, belief, npcId, incident, villageName) {
      const startedAt = Date.now();
      if (!client) {
        return {
          interpretation: buildFallbackWitness(theme, npcId, incident),
          meta: {
            model: MODEL_WITNESS,
            latencyMs: Date.now() - startedAt,
            source: "FALLBACK_DETERMINISTIC",
            errorCode: disabled ? "DISABLED" : "UNCONFIGURED",
          },
        };
      }

      try {
        const res = await withAbortTimeout(witnessTimeoutMs, (signal) =>
          client.models.generateContent({
            model: MODEL_WITNESS,
            contents: buildWitnessUserPrompt(theme, belief, npcId, incident, villageName),
            config: {
              abortSignal: signal,
              systemInstruction: buildWitnessSystemPrompt(theme, villageName),
              responseMimeType: "application/json",
              responseJsonSchema: WITNESS_JSON_SCHEMA,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          }),
        );
        const raw = WitnessInterpretationSchema.parse(
          clampStringFields(parseJsonResponse(res.text), WITNESS_STRING_LIMITS, "witness"),
        );
        const barkCheck = sanitizeOrFallbackBark(
          raw.spokenBark,
          npcId,
          raw.dominantHypothesis,
          70,
        );
        const interpretation: WitnessInterpretation = {
          ...raw,
          npcId,
          spokenBark: barkCheck.bark,
        };
        return {
          interpretation,
          meta: {
            model: MODEL_WITNESS,
            latencyMs: Math.max(1, Date.now() - startedAt),
            source: "LIVE_GEMINI",
            ...(barkCheck.sanitized ? { barkSanitized: true } : {}),
          },
        };
      } catch (err) {
        return {
          interpretation: buildFallbackWitness(theme, npcId, incident),
          meta: {
            model: MODEL_WITNESS,
            latencyMs: Math.max(1, Date.now() - startedAt),
            source: "FALLBACK_DETERMINISTIC",
            errorCode: classifyErrorCode(err),
          },
        };
      }
    },

    async exchangeGossip(theme, seed, belief, speakerId, listenerId, districtId) {
      const startedAt = Date.now();
      const activeVillage = seed.villageName || theme.settingName;
      if (!client) {
        return {
          exchange: buildFallbackGossip(
            theme,
            belief,
            seed,
            speakerId,
            listenerId,
            activeVillage,
          ),
          meta: {
            model: MODEL_GOSSIP,
            latencyMs: Date.now() - startedAt,
            source: "FALLBACK_DETERMINISTIC",
            errorCode: disabled ? "DISABLED" : "UNCONFIGURED",
          },
        };
      }

      try {
        const res = await withAbortTimeout(gossipTimeoutMs, (signal) =>
          client.models.generateContent({
            model: MODEL_GOSSIP,
            contents: buildGossipUserPrompt(
              theme,
              seed,
              belief,
              speakerId,
              listenerId,
              districtId,
              activeVillage,
            ),
            config: {
              abortSignal: signal,
              systemInstruction: buildGossipSystemPrompt(theme, activeVillage),
              responseMimeType: "application/json",
              responseJsonSchema: GOSSIP_JSON_SCHEMA,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          }),
        );
        const raw = GossipExchangeSchema.parse(
          clampStringFields(parseJsonResponse(res.text), GOSSIP_STRING_LIMITS, "gossip"),
        );
        const speakerBark = sanitizeOrFallbackBark(
          raw.speakerLine,
          speakerId,
          belief.npcBeliefs[speakerId].hypothesis,
          75,
        );
        const listenerBark = sanitizeOrFallbackBark(
          raw.listenerReply,
          listenerId,
          raw.listenerUpdatedHypothesis,
          75,
        );
        const sanitized = speakerBark.sanitized || listenerBark.sanitized;
        const exchange: GossipExchange = {
          ...raw,
          speakerId,
          listenerId,
          speakerLine: speakerBark.bark,
          listenerReply: listenerBark.bark,
        };
        return {
          exchange,
          meta: {
            model: MODEL_GOSSIP,
            latencyMs: Math.max(1, Date.now() - startedAt),
            source: "LIVE_GEMINI",
            ...(sanitized ? { barkSanitized: true } : {}),
          },
        };
      } catch (err) {
        return {
          exchange: buildFallbackGossip(
            theme,
            belief,
            seed,
            speakerId,
            listenerId,
            activeVillage,
          ),
          meta: {
            model: MODEL_GOSSIP,
            latencyMs: Math.max(1, Date.now() - startedAt),
            source: "FALLBACK_DETERMINISTIC",
            errorCode: classifyErrorCode(err),
          },
        };
      }
    },

    async generatePosterArt(theme, power, epithet) {
      const startedAt = Date.now();
      if (!client) {
        return {
          imageDataUrl: null,
          meta: {
            model: MODEL_POSTER_PRIMARY,
            latencyMs: Date.now() - startedAt,
            source: "FALLBACK_DETERMINISTIC",
            errorCode: disabled ? "DISABLED" : "UNCONFIGURED",
          },
        };
      }

      const prompt = buildPosterArtPrompt(theme, power, epithet);
      const tryModel = async (model: string, remainingMs: number) => {
        const res = await withAbortTimeout(remainingMs, (signal) =>
          client.models.generateContent({
            model,
            contents: prompt,
            config: {
              abortSignal: signal,
              responseModalities: ["IMAGE"],
              imageConfig: {
                aspectRatio: "3:4",
                imageSize: "1K",
              },
            },
          }),
        );
        const imageDataUrl = extractImageDataUrl(res);
        if (!imageDataUrl) {
          throw new Error("EMPTY_IMAGE");
        }
        return imageDataUrl;
      };

      try {
        const imageDataUrl = await tryModel(MODEL_POSTER_PRIMARY, posterTimeoutMs);
        return {
          imageDataUrl,
          meta: {
            model: MODEL_POSTER_PRIMARY,
            latencyMs: Math.max(1, Date.now() - startedAt),
            source: "LIVE_GEMINI",
          },
        };
      } catch (primaryErr) {
        const elapsed = Date.now() - startedAt;
        const remaining = posterTimeoutMs - elapsed;
        if (remaining > 800) {
          try {
            const imageDataUrl = await tryModel(MODEL_POSTER_FALLBACK, remaining);
            return {
              imageDataUrl,
              meta: {
                model: MODEL_POSTER_FALLBACK,
                latencyMs: Math.max(1, Date.now() - startedAt),
                source: "LIVE_GEMINI",
              },
            };
          } catch (fallbackErr) {
            return {
              imageDataUrl: null,
              meta: {
                model: MODEL_POSTER_FALLBACK,
                latencyMs: Math.max(1, Date.now() - startedAt),
                source: "FALLBACK_DETERMINISTIC",
                errorCode: classifyErrorCode(fallbackErr),
              },
            };
          }
        }
        return {
          imageDataUrl: null,
          meta: {
            model: MODEL_POSTER_PRIMARY,
            latencyMs: Math.max(1, Date.now() - startedAt),
            source: "FALLBACK_DETERMINISTIC",
            errorCode: classifyErrorCode(primaryErr),
          },
        };
      }
    },
  };
}
