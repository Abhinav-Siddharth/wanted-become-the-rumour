import { create } from "zustand";
import {
  createInitialBeliefState,
  type BeliefState,
  type InferenceMeta,
  type NpcId,
  type PowerType,
  type ProceduralVillageSeed,
  type ThemePack,
} from "@wanted/shared";
import type { TelemetryRecord } from "../api/client.js";
import type { DifficultyId, NightLevel, SceneId, WorldSnapshot } from "../engine/types.js";

export interface PosterOverlayState {
  visible: boolean;
  power: PowerType;
  epithet: string;
  imageDataUrl: string | null;
  imageLoading: boolean;
  startedAtMs: number;
  cinematicActive: boolean;
}

export interface WantedGameStore {
  theme: ThemePack | null;
  seed: ProceduralVillageSeed | null;
  belief: BeliefState;
  phase: WorldSnapshot["phase"];
  difficulty: DifficultyId;
  level: NightLevel;
  startingScene: SceneId;
  totalSealsShattered: number;
  peakMischiefStreak: number;
  wardsBreached: number;
  seeding: boolean;
  muted: boolean;
  drawerOpen: boolean;
  guideOpen: boolean;
  aimGuideEnabled: boolean;
  eavesdropActive: boolean;
  clockRemainingMs: number;
  endReason: string;
  escapedExitLabel: string | null;
  lastTelemetry: TelemetryRecord | null;
  lastPosterTelemetry: TelemetryRecord | null;
  telemetryHistory: TelemetryRecord[];
  inFlightGossip: { speakerId: NpcId; listenerId: NpcId } | null;
  lastApiError: string | null;
  poster: PosterOverlayState;
  snapshot: WorldSnapshot | null;

  setTheme: (theme: ThemePack) => void;
  setDifficulty: (difficulty: DifficultyId) => void;
  setLevel: (level: NightLevel) => void;
  setStartingScene: (scene: SceneId) => void;
  advanceNextNight: () => NightLevel;
  setSeedResult: (seed: ProceduralVillageSeed, belief: BeliefState) => void;
  setSeeding: (seeding: boolean) => void;
  setBelief: (belief: BeliefState) => void;
  setPhase: (phase: WorldSnapshot["phase"], endReason?: string, exitLabel?: string | null) => void;
  setMuted: (muted: boolean) => void;
  toggleDrawer: () => void;
  setDrawerOpen: (open: boolean) => void;
  toggleGuide: () => void;
  setGuideOpen: (open: boolean) => void;
  toggleAimGuide: () => void;
  setEavesdropActive: (active: boolean) => void;
  setSnapshot: (snapshot: WorldSnapshot) => void;
  setInFlightGossip: (pair: { speakerId: NpcId; listenerId: NpcId } | null) => void;
  recordTelemetry: (record: TelemetryRecord) => void;
  setLastApiError: (error: string | null) => void;
  openPosterCinematic: (power: PowerType, epithet: string) => void;
  setPosterArtResult: (imageDataUrl: string | null, epithet: string) => void;
  dismissPosterCinematic: () => void;
  resetRunState: () => void;
}

export function computeClockForRun(difficulty: DifficultyId, startingScene: SceneId): number {
  const base =
    difficulty === "storybook"
      ? 240_000
      : difficulty === "witch_hunt"
        ? 150_000
        : difficulty === "nightmare"
          ? 120_000
          : 180_000;
  const levelPenalty = startingScene === 3 ? 25_000 : startingScene === 2 ? 15_000 : 0;
  return Math.max(90_000, base - levelPenalty);
}

export const useGameStore = create<WantedGameStore>((set) => ({
  theme: null,
  seed: null,
  belief: createInitialBeliefState(),
  phase: "title",
  difficulty: "hunted",
  level: 1,
  startingScene: 1,
  totalSealsShattered: 0,
  peakMischiefStreak: 0,
  wardsBreached: 0,
  seeding: false,
  muted: false,
  drawerOpen: false,
  guideOpen: false,
  aimGuideEnabled: true,
  eavesdropActive: false,
  clockRemainingMs: 180_000,
  endReason: "",
  escapedExitLabel: null,
  lastTelemetry: null,
  lastPosterTelemetry: null,
  telemetryHistory: [],
  inFlightGossip: null,
  lastApiError: null,
  poster: {
    visible: false,
    power: "FIRE_BREATH",
    epithet: "Unseen Pest",
    imageDataUrl: null,
    imageLoading: false,
    startedAtMs: 0,
    cinematicActive: false,
  },
  snapshot: null,

  setTheme: (theme) => set({ theme }),
  setDifficulty: (difficulty) =>
    set((s) => ({
      difficulty,
      clockRemainingMs:
        s.phase === "playing" ? s.clockRemainingMs : computeClockForRun(difficulty, s.startingScene),
    })),
  setLevel: (level) =>
    set((s) => ({
      level,
      startingScene: level,
      clockRemainingMs:
        s.phase === "playing" ? s.clockRemainingMs : computeClockForRun(s.difficulty, level),
    })),
  setStartingScene: (startingScene) =>
    set((s) => ({
      startingScene,
      level: startingScene,
      clockRemainingMs:
        s.phase === "playing"
          ? s.clockRemainingMs
          : computeClockForRun(s.difficulty, startingScene),
    })),
  advanceNextNight: () => {
    let next: NightLevel = 1;
    set((s) => {
      next = s.level === 1 ? 2 : s.level === 2 ? 3 : 1;
      return { level: next, startingScene: next };
    });
    return next;
  },
  setSeedResult: (seed, belief) => set({ seed, belief, seeding: false }),
  setSeeding: (seeding) => set({ seeding }),
  setBelief: (belief) => set({ belief }),
  setPhase: (phase, endReason = "", exitLabel = null) =>
    set({ phase, endReason, escapedExitLabel: exitLabel }),
  setMuted: (muted) => set({ muted }),
  toggleDrawer: () => set((s) => ({ drawerOpen: !s.drawerOpen, guideOpen: !s.drawerOpen ? false : s.guideOpen })),
  setDrawerOpen: (drawerOpen) => set((s) => ({ drawerOpen, guideOpen: drawerOpen ? false : s.guideOpen })),
  toggleGuide: () => set((s) => ({ guideOpen: !s.guideOpen, drawerOpen: !s.guideOpen ? false : s.drawerOpen })),
  setGuideOpen: (guideOpen) => set((s) => ({ guideOpen, drawerOpen: guideOpen ? false : s.drawerOpen })),
  toggleAimGuide: () => set((s) => ({ aimGuideEnabled: !s.aimGuideEnabled })),
  setEavesdropActive: (eavesdropActive) => set({ eavesdropActive }),
  setSnapshot: (snapshot) =>
    set({
      snapshot,
      belief: snapshot.belief,
      clockRemainingMs: snapshot.clockRemainingMs,
      phase: snapshot.phase,
      eavesdropActive: snapshot.eavesdropActive,
      totalSealsShattered: snapshot.objectives?.sealsBroken ?? 0,
      peakMischiefStreak: snapshot.objectives?.peakStreak ?? 0,
      wardsBreached: snapshot.objectives?.wardsBreached ?? 0,
    }),
  setInFlightGossip: (inFlightGossip) => set({ inFlightGossip }),
  recordTelemetry: (record) =>
    set((s) => {
      if (record.endpoint === "/api/poster-art") {
        // Keep /api/poster-art separate so it never overwrites live /api/witness or /api/gossip cards
        return {
          lastPosterTelemetry: record,
          telemetryHistory: [...s.telemetryHistory.slice(-15), record],
        };
      }
      if (
        record.endpoint === "/api/seed-run" &&
        s.lastTelemetry &&
        (s.lastTelemetry.endpoint === "/api/witness" || s.lastTelemetry.endpoint === "/api/gossip")
      ) {
        return {
          telemetryHistory: [...s.telemetryHistory.slice(-15), record],
        };
      }
      return {
        lastTelemetry: record,
        telemetryHistory: [...s.telemetryHistory.slice(-15), record],
      };
    }),
  setLastApiError: (lastApiError) => set({ lastApiError }),
  openPosterCinematic: (power, epithet) =>
    set({
      poster: {
        visible: true,
        power,
        epithet,
        imageDataUrl: null,
        imageLoading: true,
        startedAtMs: Date.now(),
        cinematicActive: true,
      },
    }),
  setPosterArtResult: (imageDataUrl, epithet) =>
    set((s) => ({
      poster: {
        ...s.poster,
        imageDataUrl: imageDataUrl ?? s.poster.imageDataUrl,
        epithet: epithet || s.poster.epithet,
        imageLoading: false,
      },
    })),
  dismissPosterCinematic: () =>
    set((s) => ({
      poster: {
        ...s.poster,
        cinematicActive: false,
      },
    })),
  resetRunState: () =>
    set((s) => ({
      belief: createInitialBeliefState(),
      phase: "playing",
      guideOpen: false,
      clockRemainingMs: computeClockForRun(s.difficulty, s.startingScene),
      endReason: "",
      escapedExitLabel: null,
      inFlightGossip: null,
      lastApiError: null,
      totalSealsShattered: 0,
      peakMischiefStreak: 0,
      wardsBreached: 0,
      telemetryHistory: [],
      lastTelemetry: null,
      lastPosterTelemetry: null,
      poster: {
        visible: false,
        power: "FIRE_BREATH",
        epithet: "Unseen Pest",
        imageDataUrl: null,
        imageLoading: false,
        startedAtMs: 0,
        cinematicActive: false,
      },
    })),
}));

export function getLatestMeta(store: WantedGameStore): InferenceMeta | null {
  return store.lastTelemetry?.meta ?? null;
}
