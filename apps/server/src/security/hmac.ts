import crypto from "node:crypto";
import {
  MAX_ENVELOPE_BYTES,
  RunStateSchema,
  SignedEnvelopeSchema,
  type RunState,
  type SignedEnvelope,
} from "@wanted/shared";

const DEFAULT_KEY_VERSION = 1;
const EXPIRY_GRACE_MS = 60_000;

let devSecretWarned = false;
let cachedDevSecret: string | null = null;

export function resolveHmacSecret(explicitSecret?: string): string {
  if (explicitSecret && explicitSecret.length > 0) {
    return explicitSecret;
  }
  const envSecret = process.env.RUN_HMAC_SECRET;
  if (envSecret && envSecret.length > 0) {
    return envSecret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "RUN_HMAC_SECRET is required when NODE_ENV=production. Refusing to start without HMAC signing secret.",
    );
  }
  if (!cachedDevSecret) {
    cachedDevSecret = crypto.randomBytes(32).toString("hex");
  }
  if (!devSecretWarned) {
    devSecretWarned = true;
    console.warn(
      "[security] RUN_HMAC_SECRET unset in non-production; using ephemeral in-memory secret.",
    );
  }
  return cachedDevSecret;
}

function computeDigestHex(
  payload: string,
  secret: string,
  keyVersion: number,
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${keyVersion}.${payload}`, "utf8")
    .digest("hex");
}

function trimRunStateToSize(state: RunState): RunState {
  let candidate: RunState = state;
  while (
    Buffer.byteLength(JSON.stringify(candidate), "utf8") > MAX_ENVELOPE_BYTES - 512 &&
    candidate.belief.causalityChain.length > 1
  ) {
    candidate = {
      ...candidate,
      belief: {
        ...candidate.belief,
        causalityChain: candidate.belief.causalityChain.slice(1),
      },
    };
  }
  return candidate;
}

export function signRunState(
  state: RunState,
  secret: string,
  keyVersion = DEFAULT_KEY_VERSION,
): SignedEnvelope {
  const boundedState = trimRunStateToSize(state);
  const validated = RunStateSchema.parse(boundedState);
  const payload = JSON.stringify(validated);
  const signature = computeDigestHex(payload, secret, keyVersion);
  return {
    payload,
    signature,
    keyVersion,
  };
}

export type VerifyEnvelopeResult =
  | { ok: true; state: RunState }
  | { ok: false; reason: string };

export function verifyEnvelope(
  rawEnvelope: unknown,
  secret: string,
  nowMs: number,
  expectedKeyVersion = DEFAULT_KEY_VERSION,
): VerifyEnvelopeResult {
  const envParsed = SignedEnvelopeSchema.safeParse(rawEnvelope);
  if (!envParsed.success) {
    return { ok: false, reason: "malformed_envelope" };
  }
  const envelope = envParsed.data;
  if (envelope.keyVersion !== expectedKeyVersion) {
    return { ok: false, reason: "key_version_mismatch" };
  }
  if (!/^[0-9a-fA-F]{64}$/.test(envelope.signature)) {
    return { ok: false, reason: "malformed_signature" };
  }

  const expectedHex = computeDigestHex(
    envelope.payload,
    secret,
    envelope.keyVersion,
  );
  const actualBuf = Buffer.from(envelope.signature.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "hex");
  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return { ok: false, reason: "invalid_signature" };
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(envelope.payload);
  } catch {
    return { ok: false, reason: "invalid_payload_json" };
  }

  const stateParsed = RunStateSchema.safeParse(decoded);
  if (!stateParsed.success) {
    return { ok: false, reason: "invalid_run_state" };
  }

  const state = stateParsed.data;
  if (nowMs > state.expiresAtMs + EXPIRY_GRACE_MS) {
    return { ok: false, reason: "envelope_expired" };
  }

  return { ok: true, state };
}
