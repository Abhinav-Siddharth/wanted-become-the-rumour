import type { Context } from "hono";

export const MAX_REQUEST_BODY_BYTES = 32 * 1024;
export const DEFAULT_BURST_LIMIT_PER_MIN = 60;
export const BURST_WINDOW_MS = 60_000;
export const SESSION_CREATE_LIMIT_PER_HOUR = 12;
export const SESSION_CREATE_WINDOW_MS = 3_600_000;
export const SESSION_TTL_MS = 5 * 60_000;
export const MAX_TEXT_CALLS_PER_SESSION = 35;
export const MAX_POSTER_CALLS_PER_SESSION = 3;
export const MAX_TRACKED_KEYS = 10_000;

interface CounterWindow {
  count: number;
  windowStartMs: number;
  expiresAtMs: number;
}

interface SessionQuotaEntry {
  textCallsUsed: number;
  posterCallsUsed: number;
  expiresAtMs: number;
  lastSeenMs: number;
}

export interface RateCheckResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface SessionQuotaCheckResult {
  allowed: boolean;
  nextCount: number;
  retryAfterSec: number;
}

/**
 * Extracts client IP from the rightmost proxy-appended entry in x-forwarded-for.
 * Cloud Run appends the connecting client IP on the right; leftmost entries are client-spoofable.
 */
export function extractClientIp(c: Context): string {
  const xff = c.req.header("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  const env = c.env as
    | { incoming?: { socket?: { remoteAddress?: string } } }
    | undefined;
  return env?.incoming?.socket?.remoteAddress || "127.0.0.1";
}

function pruneExpired<V extends { expiresAtMs: number }>(
  map: Map<string, V>,
  nowMs: number,
  maxKeys = MAX_TRACKED_KEYS,
): void {
  if (map.size < maxKeys / 2) {
    return;
  }
  for (const [key, entry] of map) {
    if (nowMs >= entry.expiresAtMs) {
      map.delete(key);
    }
  }
}

function evictOverflow<V>(map: Map<string, V>, maxKeys: number): void {
  while (map.size >= maxKeys) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export interface RateLimiterOptions {
  burstPerMin?: number;
  sessionsPerHour?: number;
  maxTextCalls?: number;
  maxPosterCalls?: number;
  maxKeys?: number;
}

export class RateLimiter {
  readonly burstPerMin: number;
  readonly sessionsPerHour: number;
  readonly maxTextCalls: number;
  readonly maxPosterCalls: number;
  private readonly maxKeys: number;

  private readonly burstMap = new Map<string, CounterWindow>();
  private readonly sessionCreateMap = new Map<string, CounterWindow>();
  private readonly sessionQuotas = new Map<string, SessionQuotaEntry>();

  constructor(options: RateLimiterOptions = {}) {
    this.burstPerMin = options.burstPerMin ?? resolveBurstLimitFromEnv();
    this.sessionsPerHour = options.sessionsPerHour ?? SESSION_CREATE_LIMIT_PER_HOUR;
    this.maxTextCalls = options.maxTextCalls ?? MAX_TEXT_CALLS_PER_SESSION;
    this.maxPosterCalls = options.maxPosterCalls ?? MAX_POSTER_CALLS_PER_SESSION;
    this.maxKeys = options.maxKeys ?? MAX_TRACKED_KEYS;
  }

  private setLru<V>(map: Map<string, V>, key: string, value: V): void {
    if (map.has(key)) {
      map.delete(key);
    } else {
      evictOverflow(map, this.maxKeys);
    }
    map.set(key, value);
  }

  checkBurst(ip: string, nowMs: number): RateCheckResult {
    pruneExpired(this.burstMap, nowMs, this.maxKeys);
    const existing = this.burstMap.get(ip);
    if (!existing || nowMs >= existing.expiresAtMs) {
      this.setLru(this.burstMap, ip, {
        count: 1,
        windowStartMs: nowMs,
        expiresAtMs: nowMs + BURST_WINDOW_MS,
      });
      return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= this.burstPerMin) {
      this.setLru(this.burstMap, ip, existing);
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.expiresAtMs - nowMs) / 1000),
      );
      return { allowed: false, retryAfterSec };
    }

    existing.count += 1;
    this.setLru(this.burstMap, ip, existing);
    return { allowed: true, retryAfterSec: 0 };
  }

  checkSessionCreate(ip: string, nowMs: number): RateCheckResult {
    pruneExpired(this.sessionCreateMap, nowMs, this.maxKeys);
    const existing = this.sessionCreateMap.get(ip);
    if (!existing || nowMs >= existing.expiresAtMs) {
      this.setLru(this.sessionCreateMap, ip, {
        count: 1,
        windowStartMs: nowMs,
        expiresAtMs: nowMs + SESSION_CREATE_WINDOW_MS,
      });
      return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= this.sessionsPerHour) {
      this.setLru(this.sessionCreateMap, ip, existing);
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.expiresAtMs - nowMs) / 1000),
      );
      return { allowed: false, retryAfterSec };
    }

    existing.count += 1;
    this.setLru(this.sessionCreateMap, ip, existing);
    return { allowed: true, retryAfterSec: 0 };
  }

  registerSession(sessionId: string, expiresAtMs: number, nowMs: number): void {
    pruneExpired(this.sessionQuotas, nowMs, this.maxKeys);
    this.setLru(this.sessionQuotas, sessionId, {
      textCallsUsed: 0,
      posterCallsUsed: 0,
      expiresAtMs: expiresAtMs + 60_000,
      lastSeenMs: nowMs,
    });
  }

  consumeTextCall(
    sessionId: string,
    stateTextCallsUsed: number,
    stateExpiresAtMs: number,
    nowMs: number,
  ): SessionQuotaCheckResult {
    pruneExpired(this.sessionQuotas, nowMs, this.maxKeys);
    const existing = this.sessionQuotas.get(sessionId);
    const effectiveUsed = Math.max(
      existing?.textCallsUsed ?? 0,
      stateTextCallsUsed,
    );
    const expiresAtMs = Math.max(
      existing?.expiresAtMs ?? 0,
      stateExpiresAtMs + 60_000,
    );

    if (effectiveUsed >= this.maxTextCalls) {
      this.setLru(this.sessionQuotas, sessionId, {
        textCallsUsed: effectiveUsed,
        posterCallsUsed: existing?.posterCallsUsed ?? 0,
        expiresAtMs,
        lastSeenMs: nowMs,
      });
      const retryAfterSec = Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000));
      return { allowed: false, nextCount: effectiveUsed, retryAfterSec };
    }

    const nextCount = effectiveUsed + 1;
    this.setLru(this.sessionQuotas, sessionId, {
      textCallsUsed: nextCount,
      posterCallsUsed: existing?.posterCallsUsed ?? 0,
      expiresAtMs,
      lastSeenMs: nowMs,
    });
    return { allowed: true, nextCount, retryAfterSec: 0 };
  }

  consumePosterCall(
    sessionId: string,
    statePosterCallsUsed: number,
    stateExpiresAtMs: number,
    nowMs: number,
  ): SessionQuotaCheckResult {
    pruneExpired(this.sessionQuotas, nowMs, this.maxKeys);
    const existing = this.sessionQuotas.get(sessionId);
    const effectiveUsed = Math.max(
      existing?.posterCallsUsed ?? 0,
      statePosterCallsUsed,
    );
    const expiresAtMs = Math.max(
      existing?.expiresAtMs ?? 0,
      stateExpiresAtMs + 60_000,
    );

    if (effectiveUsed >= this.maxPosterCalls) {
      this.setLru(this.sessionQuotas, sessionId, {
        textCallsUsed: existing?.textCallsUsed ?? 0,
        posterCallsUsed: effectiveUsed,
        expiresAtMs,
        lastSeenMs: nowMs,
      });
      const retryAfterSec = Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000));
      return { allowed: false, nextCount: effectiveUsed, retryAfterSec };
    }

    const nextCount = effectiveUsed + 1;
    this.setLru(this.sessionQuotas, sessionId, {
      textCallsUsed: existing?.textCallsUsed ?? 0,
      posterCallsUsed: nextCount,
      expiresAtMs,
      lastSeenMs: nowMs,
    });
    return { allowed: true, nextCount, retryAfterSec: 0 };
  }
}

export function resolveBurstLimitFromEnv(): number {
  const parsed = Number(process.env.RATE_LIMIT_BURST_PER_MIN);
  if (Number.isFinite(parsed) && parsed >= 1) {
    return Math.floor(parsed);
  }
  return DEFAULT_BURST_LIMIT_PER_MIN;
}
