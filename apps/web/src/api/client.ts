import {
  DEFAULT_DISTRICT_PROP_SOCKETS,
  type BeliefState,
  type GossipExchange,
  type InferenceMeta,
  type NpcId,
  type PowerType,
  type ProceduralVillageSeed,
  type SensoryIncident,
  type SignedEnvelope,
  type ThemeId,
  type WitnessInterpretation,
} from "@wanted/shared";

export interface ServerConfigResponse {
  defaultTheme: ThemeId;
  availableThemes: ThemeId[];
  limits: {
    textCalls: number;
    posterCalls: number;
    burstPerMin: number;
  };
  geminiConfigured: boolean;
}

export interface SeedRunResponse {
  seed: ProceduralVillageSeed;
  beliefState: BeliefState;
  envelope: SignedEnvelope;
  meta: InferenceMeta;
}

export interface WitnessResponse {
  interpretation: WitnessInterpretation;
  beliefState: BeliefState;
  envelope: SignedEnvelope;
  meta: InferenceMeta;
}

export interface GossipResponse {
  exchange: GossipExchange;
  beliefState: BeliefState;
  envelope: SignedEnvelope;
  meta: InferenceMeta;
}

export interface PosterArtResponse {
  imageDataUrl: string | null;
  epithet: string;
  meta: InferenceMeta;
}

export interface TelemetryRecord {
  endpoint: "/api/seed-run" | "/api/witness" | "/api/gossip" | "/api/poster-art";
  atMs: number;
  meta: InferenceMeta;
  sensoryTags: string[];
  payloadSummary: Record<string, unknown>;
}

export interface ApiClientCallbacks {
  onBeliefUpdate?: (belief: BeliefState, meta: InferenceMeta, telemetry: TelemetryRecord) => void;
  onGossipFlight?: (pair: { speakerId: NpcId; listenerId: NpcId } | null) => void;
  onTelemetry?: (record: TelemetryRecord) => void;
  onError?: (endpoint: string, message: string) => void;
}

/**
 * Serializes mutating calls (/api/witness, /api/gossip) through a single FIFO
 * promise queue so signed HMAC envelopes never overwrite each other.
 * Non-mutating calls (/api/poster-art, /api/config) run independently.
 */
export class WantedApiClient {
  private envelope: SignedEnvelope | null = null;
  private seedPromise: Promise<void> = Promise.resolve();
  private mutationQueue: Promise<void> = Promise.resolve();
  private generation = 0;
  private pendingCount = 0;
  private callbacks: ApiClientCallbacks;

  constructor(callbacks: ApiClientCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: ApiClientCallbacks): void {
    this.callbacks = callbacks;
  }

  public getEnvelope(): SignedEnvelope | null {
    return this.envelope;
  }

  public getQueueDepth(): number {
    return this.pendingCount;
  }

  public resetSession(): void {
    this.generation += 1;
    this.envelope = null;
    this.pendingCount = 0;
    this.seedPromise = Promise.resolve();
    this.mutationQueue = Promise.resolve();
    this.callbacks.onGossipFlight?.(null);
  }

  public async fetchConfig(): Promise<ServerConfigResponse | null> {
    try {
      const res = await fetch("/api/config", { method: "GET" });
      if (!res.ok) return null;
      return (await res.json()) as ServerConfigResponse;
    } catch {
      return null;
    }
  }

  public async seedRun(themeId: ThemeId): Promise<SeedRunResponse> {
    this.resetSession();
    const gen = this.generation;
    let resolveSeedReady!: () => void;
    this.seedPromise = new Promise<void>((resolve) => {
      resolveSeedReady = resolve;
    });
    this.mutationQueue = this.seedPromise;
    const nonce =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().slice(0, 18)
        : `run-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    try {
      const res = await fetch("/api/seed-run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ themeId, nonce }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "seed_failed");
        this.callbacks.onError?.("/api/seed-run", `HTTP ${res.status}: ${errText}`);
        throw new Error(`seed-run failed: HTTP ${res.status}`);
      }
      const data = (await res.json()) as SeedRunResponse;
      if (gen === this.generation) {
        this.envelope = data.envelope;
        const telemetry: TelemetryRecord = {
          endpoint: "/api/seed-run",
          atMs: Date.now(),
          meta: data.meta,
          sensoryTags: [...data.seed.districtPropLoadout.slice(0, 2).map((p) => p.propId.toLowerCase())],
          payloadSummary: {
            villageName: data.seed.villageName,
            omen: data.seed.omenAtmosphericModifier,
            patrol: data.seed.hunterPatrolPreset,
            sockets: data.seed.districtPropLoadout.length || DEFAULT_DISTRICT_PROP_SOCKETS.length,
          },
        };
        this.callbacks.onTelemetry?.(telemetry);
      }
      return data;
    } finally {
      resolveSeedReady();
    }
  }

  public enqueueWitness(params: {
    npcId: NpcId;
    incident: SensoryIncident;
    clockRemainingMs: number;
    playerActionInFlight: boolean;
  }): Promise<WitnessResponse | null> {
    const gen = this.generation;
    this.pendingCount += 1;

    const resultPromise = new Promise<WitnessResponse | null>((resolve) => {
      this.mutationQueue = this.mutationQueue.then(async () => {
        try {
          if (gen !== this.generation || !this.envelope) {
            resolve(null);
            return;
          }
          const res = await fetch("/api/witness", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              envelope: this.envelope,
              npcId: params.npcId,
              incident: params.incident,
              clockRemainingMs: Math.max(0, Math.min(600_000, Math.round(params.clockRemainingMs))),
              playerActionInFlight: params.playerActionInFlight,
            }),
          });
          if (!res.ok) {
            this.callbacks.onError?.("/api/witness", `HTTP ${res.status}`);
            resolve(null);
            return;
          }
          const data = (await res.json()) as WitnessResponse;
          if (gen !== this.generation) {
            resolve(null);
            return;
          }
          this.envelope = data.envelope;
          const telemetry: TelemetryRecord = {
            endpoint: "/api/witness",
            atMs: Date.now(),
            meta: data.meta,
            sensoryTags: params.incident.sensoryTags,
            payloadSummary: data.interpretation as unknown as Record<string, unknown>,
          };
          this.callbacks.onBeliefUpdate?.(data.beliefState, data.meta, telemetry);
          this.callbacks.onTelemetry?.(telemetry);
          resolve(data);
        } catch (err) {
          this.callbacks.onError?.(
            "/api/witness",
            err instanceof Error ? err.message : "network_error",
          );
          resolve(null);
        } finally {
          if (gen === this.generation) {
            this.pendingCount = Math.max(0, this.pendingCount - 1);
          }
        }
      });
    });

    return resultPromise;
  }

  public enqueueGossip(params: {
    speakerId: NpcId;
    listenerId: NpcId;
    districtId: string;
    clockRemainingMs: number;
    playerActionInFlight: boolean;
  }): Promise<GossipResponse | null> {
    if (params.speakerId === params.listenerId) {
      return Promise.resolve(null);
    }
    const gen = this.generation;
    this.pendingCount += 1;

    const resultPromise = new Promise<GossipResponse | null>((resolve) => {
      this.mutationQueue = this.mutationQueue.then(async () => {
        try {
          if (gen !== this.generation || !this.envelope) {
            resolve(null);
            return;
          }
          this.callbacks.onGossipFlight?.({
            speakerId: params.speakerId,
            listenerId: params.listenerId,
          });
          const res = await fetch("/api/gossip", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              envelope: this.envelope,
              speakerId: params.speakerId,
              listenerId: params.listenerId,
              districtId: params.districtId,
              clockRemainingMs: Math.max(0, Math.min(600_000, Math.round(params.clockRemainingMs))),
              playerActionInFlight: params.playerActionInFlight,
            }),
          });
          if (!res.ok) {
            this.callbacks.onError?.("/api/gossip", `HTTP ${res.status}`);
            resolve(null);
            return;
          }
          const data = (await res.json()) as GossipResponse;
          if (gen !== this.generation) {
            resolve(null);
            return;
          }
          this.envelope = data.envelope;
          const telemetry: TelemetryRecord = {
            endpoint: "/api/gossip",
            atMs: Date.now(),
            meta: data.meta,
            sensoryTags: [],
            payloadSummary: data.exchange as unknown as Record<string, unknown>,
          };
          this.callbacks.onBeliefUpdate?.(data.beliefState, data.meta, telemetry);
          this.callbacks.onTelemetry?.(telemetry);
          resolve(data);
        } catch (err) {
          this.callbacks.onError?.(
            "/api/gossip",
            err instanceof Error ? err.message : "network_error",
          );
          resolve(null);
        } finally {
          if (gen === this.generation) {
            this.pendingCount = Math.max(0, this.pendingCount - 1);
            this.callbacks.onGossipFlight?.(null);
          }
        }
      });
    });

    return resultPromise;
  }

  /**
   * Non-mutating async portrait call: uses current envelope without replacing it.
   */
  public async requestPosterArt(params: {
    power: PowerType;
    epithet: string;
  }): Promise<PosterArtResponse | null> {
    if (!this.envelope) return null;
    const gen = this.generation;
    try {
      const res = await fetch("/api/poster-art", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          envelope: this.envelope,
          power: params.power,
          epithet: params.epithet.slice(0, 42),
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as PosterArtResponse;
      if (gen !== this.generation) return null;
      this.callbacks.onTelemetry?.({
        endpoint: "/api/poster-art",
        atMs: Date.now(),
        meta: data.meta,
        sensoryTags: [],
        payloadSummary: {
          power: params.power,
          epithet: params.epithet,
          hasImage: Boolean(data.imageDataUrl),
        },
      });
      return data;
    } catch {
      return null;
    }
  }
}
