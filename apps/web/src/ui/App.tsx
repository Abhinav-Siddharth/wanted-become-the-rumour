import { useCallback, useEffect, useMemo, useRef } from "react";
import { getThemePack, resolveThemeId, type ThemePack } from "@wanted/shared";
import { WantedApiClient } from "../api/client.js";
import { WantedAudioEngine } from "../audio/audioEngine.js";
import { PixiWorldRenderer } from "../engine/pixiRenderer.js";
import { WantedSimulation } from "../engine/simulation.js";
import type { WorldRenderer } from "../engine/types.js";
import { WantedPosterCanvas } from "../poster/WantedPosterCanvas.js";
import { useGameStore } from "../store/gameStore.js";
import { getVariantHooks } from "../variants/index.js";
import { FieldGuideModal } from "./FieldGuideModal.js";
import { Hud } from "./Hud.js";
import { SceneBanner } from "./SceneBanner.js";
import { TitleOverlay } from "./TitleOverlay.js";
import { VillageMindDrawer } from "./VillageMindDrawer.js";

function resolveStartupTheme(): ThemePack {
  const params = new URLSearchParams(window.location.search);
  const queryTheme = params.get("theme");
  const injected = (
    window as unknown as { __WANTED_CONFIG__?: { defaultTheme?: string } }
  ).__WANTED_CONFIG__?.defaultTheme;
  const metaTheme = document
    .querySelector('meta[name="wanted-default-theme"]')
    ?.getAttribute("content");
  return getThemePack(
    resolveThemeId(queryTheme ?? injected ?? metaTheme ?? "v1-medieval"),
  );
}

function applyThemeCssVars(theme: ThemePack): void {
  const root = document.documentElement;
  root.style.setProperty("--wanted-bg", theme.palette.bg);
  root.style.setProperty("--wanted-surface", theme.palette.surface);
  root.style.setProperty("--wanted-ink", theme.palette.ink);
  root.style.setProperty("--wanted-accent", theme.palette.accent);
  root.style.setProperty("--wanted-fire", theme.palette.fire);
  root.style.setProperty("--wanted-flight", theme.palette.flight);
  root.style.setProperty("--wanted-armour", theme.palette.armour);
  root.style.setProperty("--wanted-invisibility", theme.palette.invisibility);
  root.style.setProperty("--wanted-parchment", theme.palette.parchment);
  root.style.setProperty("--wanted-fog", theme.palette.fog);
  document.title = `WANTED · ${theme.title}`;
}

export function App() {
  const theme = useMemo(() => resolveStartupTheme(), []);
  const hooks = useMemo(() => getVariantHooks(theme.id), [theme.id]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<WantedApiClient | null>(null);
  const audioRef = useRef<WantedAudioEngine | null>(null);
  const simRef = useRef<WantedSimulation | null>(null);
  const rendererRef = useRef<WorldRenderer | null>(null);
  const cinematicDismissTimer = useRef<number | null>(null);

  const store = useGameStore();

  const requestNewSeed = useCallback(
    async (enterPlaying: boolean) => {
      const api = apiRef.current;
      const sim = simRef.current;
      if (!api || !sim) return;
      useGameStore.getState().setSeeding(true);
      try {
        const res = await api.seedRun(theme.id);
        useGameStore.getState().setSeedResult(res.seed, res.beliefState);
        if (!enterPlaying && useGameStore.getState().phase !== "title") {
          sim.adoptLateSeed(res.seed);
        } else {
          sim.applySeedAndStart(res.seed, res.beliefState, enterPlaying);
        }
      } catch (err) {
        useGameStore.getState().setSeeding(false);
        useGameStore
          .getState()
          .setLastApiError(err instanceof Error ? err.message : "seed_failed");
        if (enterPlaying) {
          sim.startPlaying();
        }
      }
    },
    [theme.id],
  );

  useEffect(() => {
    applyThemeCssVars(theme);
    useGameStore.getState().setTheme(theme);

    const api = new WantedApiClient();
    const audio = new WantedAudioEngine();
    apiRef.current = api;
    audioRef.current = audio;

    const sim = new WantedSimulation(
      theme,
      hooks,
      api,
      audio,
      useGameStore.getState().belief,
      {
        onSnapshot: (snap) => useGameStore.getState().setSnapshot(snap),
        onManifest: (power, epithet) => {
          rendererRef.current?.triggerPosterCinematic(power, epithet);
          useGameStore.getState().openPosterCinematic(power, epithet);
          if (cinematicDismissTimer.current) {
            window.clearTimeout(cinematicDismissTimer.current);
          }
          cinematicDismissTimer.current = window.setTimeout(() => {
            useGameStore.getState().dismissPosterCinematic();
          }, 3300);
        },
        onPosterArtReady: (imageDataUrl, epithet) => {
          useGameStore.getState().setPosterArtResult(imageDataUrl, epithet);
        },
        onPhaseChange: (phase, reason, exitLabel) => {
          useGameStore.getState().setPhase(phase, reason, exitLabel);
        },
        onCrackWarning: () => {},
      },
    );
    simRef.current = sim;

    api.setCallbacks({
      onBeliefUpdate: (belief, meta, telemetry) => {
        sim.handleBeliefUpdate(belief, meta, telemetry);
        useGameStore.getState().setBelief(belief);
      },
      onGossipFlight: (pair) => {
        sim.setInFlightGossip(pair);
        useGameStore.getState().setInFlightGossip(pair);
      },
      onTelemetry: (record) => {
        useGameStore.getState().recordTelemetry(record);
      },
      onError: (endpoint, msg) => {
        useGameStore.getState().setLastApiError(`${endpoint}: ${msg}`);
      },
    });

    const renderer: WorldRenderer = hooks.createRenderer
      ? hooks.createRenderer(theme)
      : new PixiWorldRenderer(theme, hooks);
    rendererRef.current = renderer;

    const mountEl = containerRef.current;
    if (mountEl) {
      void renderer.mount(mountEl);
    }

    // Seed village cleanly behind the 3s storybook title screen
    void requestNewSeed(false);

    // Decoupled 60fps loop
    let rafId = 0;
    let lastTs = performance.now();
    const frame = (ts: number) => {
      const rawDt = (ts - lastTs) / 1000;
      lastTs = ts;
      const wallDt = Math.min(Math.max(rawDt, 0), 0.25);
      const clampedDt = Math.min(Math.max(rawDt, 0), 0.05);

      const st = useGameStore.getState();
      sim.setPaused(st.guideOpen);
      sim.setAimGuideEnabled(st.aimGuideEnabled);
      sim.step(wallDt);
      const snap = sim.buildSnapshot();
      snap.drawerOpen = st.drawerOpen;
      const simDt = st.guideOpen ? 0 : clampedDt * (snap.posterCinematic?.active ? 0.15 : 1);
      renderer.setEavesdrop(snap.eavesdropActive);
      renderer.update(snap, simDt);

      rafId = window.requestAnimationFrame(frame);
    };
    rafId = window.requestAnimationFrame(frame);

    const handleResize = () => {
      if (containerRef.current) {
        renderer.resize(
          containerRef.current.clientWidth || window.innerWidth,
          containerRef.current.clientHeight || window.innerHeight,
        );
      }
    };

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.code === "Tab") {
        ev.preventDefault();
        useGameStore.getState().toggleDrawer();
        return;
      }
      if (ev.code === "KeyH" || (ev.code === "Slash" && ev.shiftKey)) {
        ev.preventDefault();
        useGameStore.getState().toggleGuide();
        return;
      }
      if (ev.code === "KeyV") {
        ev.preventDefault();
        useGameStore.getState().toggleAimGuide();
        return;
      }
      if (ev.code === "Escape") {
        const st = useGameStore.getState();
        if (st.guideOpen) {
          ev.preventDefault();
          st.setGuideOpen(false);
          return;
        }
        if (st.drawerOpen) {
          ev.preventDefault();
          st.setDrawerOpen(false);
          return;
        }
      }
      if (useGameStore.getState().guideOpen) {
        return;
      }
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
          ev.code,
        )
      ) {
        ev.preventDefault();
      }
      audio.unlock();
      sim.onKeyDown(ev.code);
    };

    const handleKeyUp = (ev: KeyboardEvent) => {
      sim.onKeyUp(ev.code);
    };

    const handleBlur = () => {
      sim.clearKeys();
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (cinematicDismissTimer.current) {
        window.clearTimeout(cinematicDismissTimer.current);
      }
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      renderer.dispose();
      audio.dispose();
      api.resetSession();
    };
  }, [theme, hooks, requestNewSeed]);

  const handlePlay = () => {
    audioRef.current?.unlock();
    const sim = simRef.current;
    if (!sim) return;
    const { difficulty, level, seed, seeding } = useGameStore.getState();
    sim.configureRun(difficulty, level);
    if (!seed && !seeding) {
      void requestNewSeed(true);
    } else {
      sim.startPlaying();
    }
  };

  const handleRestart = () => {
    audioRef.current?.unlock();
    const { difficulty, level } = useGameStore.getState();
    simRef.current?.configureRun(difficulty, level);
    useGameStore.getState().resetRunState();
    void requestNewSeed(true);
  };

  const handleNextNight = () => {
    audioRef.current?.unlock();
    const nextLevel = useGameStore.getState().advanceNextNight();
    const { difficulty } = useGameStore.getState();
    simRef.current?.configureRun(difficulty, nextLevel);
    useGameStore.getState().resetRunState();
    void requestNewSeed(true);
  };

  const handleToggleMute = () => {
    const next = !useGameStore.getState().muted;
    useGameStore.getState().setMuted(next);
    audioRef.current?.setMuted(next);
  };

  const activeTheme = store.theme ?? theme;
  const objectives = store.snapshot?.objectives;
  const damageFlashActive = (store.snapshot?.player.invulnMs ?? 0) > 1050;
  const wardsBreachedCount = objectives?.wardsBreached ?? store.wardsBreached;
  const sealsShatteredCount = objectives?.sealsBroken ?? store.totalSealsShattered;
  const peakStreakCount = objectives?.peakStreak ?? store.peakMischiefStreak;
  const mythsManifestedCount =
    objectives?.transformationsCount ?? (store.belief.activeTransformation ? 1 : 0);
  const legendRank = objectives?.rank ?? null;

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={{ backgroundColor: activeTheme.palette.bg }}
    >
      {/* 2.5D Canvas Viewport */}
      <div
        ref={containerRef}
        className="absolute inset-0 w-full h-full cursor-crosshair"
        data-testid="game-viewport"
        onPointerMove={(ev) => {
          const hit = rendererRef.current?.screenToWorld?.(ev.clientX, ev.clientY);
          if (hit) {
            simRef.current?.setAimWorldTarget(hit.x, hit.y);
          }
        }}
        onPointerDown={(ev) => {
          if (ev.button !== 0) return;
          const st = useGameStore.getState();
          if (st.phase !== "playing" || st.guideOpen || st.drawerOpen) return;
          audioRef.current?.unlock();
          const hit = rendererRef.current?.screenToWorld?.(ev.clientX, ev.clientY);
          if (hit) {
            simRef.current?.setAimWorldTarget(hit.x, hit.y);
          }
          simRef.current?.triggerAbility();
        }}
        onContextMenu={(ev) => {
          ev.preventDefault();
          if (useGameStore.getState().guideOpen) return;
          simRef.current?.onKeyDown("KeyC");
          window.setTimeout(() => simRef.current?.onKeyUp("KeyC"), 90);
        }}
      />

      {/* Crimson Screen-Edge Damage Vignette */}
      {damageFlashActive && store.phase === "playing" && (
        <div
          className="damage-vignette pointer-events-none absolute inset-0 z-10"
          aria-hidden="true"
        />
      )}

      {/* Storybook Ward Transition Banner */}
      {store.phase === "playing" && (
        <SceneBanner transition={store.snapshot?.sceneTransition} />
      )}

      {/* Gameplay HUD */}
      {store.phase !== "title" && (
        <Hud
          theme={activeTheme}
          seed={store.seed}
          belief={store.belief}
          snapshot={store.snapshot}
          clockRemainingMs={store.clockRemainingMs}
          muted={store.muted}
          drawerOpen={store.drawerOpen}
          guideOpen={store.guideOpen}
          aimGuideEnabled={store.aimGuideEnabled}
          posterImageUrl={store.poster.imageDataUrl}
          onToggleDrawer={() => useGameStore.getState().toggleDrawer()}
          onToggleGuide={() => useGameStore.getState().toggleGuide()}
          onToggleAimGuide={() => useGameStore.getState().toggleAimGuide()}
          onToggleMute={handleToggleMute}
          onRestart={handleRestart}
          onTriggerAbility={() => {
            audioRef.current?.unlock();
            simRef.current?.triggerAbility();
          }}
        />
      )}

      {/* Stage 1 + Stage 2 Wanted Poster Cinematic Overlay */}
      {store.poster.cinematicActive && store.phase === "playing" && (
        <div
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
          style={{
            background:
              "radial-gradient(circle, rgba(22,28,40,0.12) 0%, rgba(10,14,22,0.52) 100%)",
          }}
        >
          <WantedPosterCanvas
            theme={activeTheme}
            belief={store.belief}
            villageName={store.seed?.villageName}
            powerOverride={store.poster.power}
            epithetOverride={store.poster.epithet}
            imageDataUrl={store.poster.imageDataUrl}
            imageLoading={store.poster.imageLoading}
          />
        </div>
      )}

      {/* Title Overlay */}
      {store.phase === "title" && (
        <TitleOverlay
          theme={activeTheme}
          seed={store.seed}
          seeding={store.seeding}
          difficulty={store.difficulty}
          level={store.level}
          onSelectDifficulty={(d) => {
            useGameStore.getState().setDifficulty(d);
            simRef.current?.configureRun(d, useGameStore.getState().level);
          }}
          onSelectLevel={(l) => {
            useGameStore.getState().setLevel(l);
            simRef.current?.configureRun(useGameStore.getState().difficulty, l);
          }}
          onOpenGuide={() => useGameStore.getState().setGuideOpen(true)}
          onPlay={handlePlay}
        />
      )}

      {/* End-of-Run Screen */}
      {(store.phase === "escaped" ||
        store.phase === "caught" ||
        store.phase === "sunrise") && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center p-6"
          style={{ backgroundColor: "rgba(12, 9, 8, 0.72)" }}
          data-testid="end-screen"
        >
          <div className="parchment-panel max-w-md w-full p-7 rounded-sm text-center space-y-4">
            <div className="font-display text-xs tracking-[0.26em] uppercase font-bold text-[#614222]">
              {store.phase === "escaped" ? "Dawn Escaped" : "Run Ended"}
            </div>
            <h2 className="font-display text-4xl font-black text-[#1f1812] leading-tight">
              {store.phase === "escaped"
                ? "Vanished!"
                : store.phase === "caught"
                  ? "Captured"
                  : "Sunrise"}
            </h2>
            <p className="font-story text-base text-[#3b2919]">
              {store.endReason}
            </p>
            <div className="border-y border-[#2b2016]/35 py-3 space-y-2.5 text-left">
              <div className="grid grid-cols-2 gap-2 text-xs font-body text-[#3b2919]">
                <div className="bg-[#e8d5ae]/60 border border-[#6b4c2e]/40 rounded-[2px] px-2.5 py-1.5">
                  <div className="font-display text-[9px] tracking-[0.16em] uppercase text-[#6a4c28]">
                    Wards Breached
                  </div>
                  <div className="font-display text-base font-black text-[#1f1812]">
                    {wardsBreachedCount}/3
                  </div>
                </div>
                <div className="bg-[#e8d5ae]/60 border border-[#6b4c2e]/40 rounded-[2px] px-2.5 py-1.5">
                  <div className="font-display text-[9px] tracking-[0.16em] uppercase text-[#6a4c28]">
                    Seals Shattered
                  </div>
                  <div className="font-display text-base font-black text-[#1f1812]">
                    {sealsShatteredCount}
                  </div>
                </div>
                <div className="bg-[#e8d5ae]/60 border border-[#6b4c2e]/40 rounded-[2px] px-2.5 py-1.5">
                  <div className="font-display text-[9px] tracking-[0.16em] uppercase text-[#6a4c28]">
                    Peak Streak
                  </div>
                  <div className="font-display text-base font-black text-[#8f3812]">
                    x{Math.max(0, peakStreakCount)}
                  </div>
                </div>
                <div className="bg-[#e8d5ae]/60 border border-[#6b4c2e]/40 rounded-[2px] px-2.5 py-1.5">
                  <div className="font-display text-[9px] tracking-[0.16em] uppercase text-[#6a4c28]">
                    Myths Manifested
                  </div>
                  <div className="font-display text-base font-black text-[#1f1812]">
                    {mythsManifestedCount}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 px-1 text-xs font-body text-[#523b24]">
                <span>
                  Form:{" "}
                  <strong className="text-[#1f1812]">
                    {store.belief.activeTransformation
                      ? activeTheme.protagonist.forms[store.belief.activeTransformation]
                          .name
                      : activeTheme.protagonist.baseName}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-display text-[9px] tracking-[0.16em] uppercase text-[#6a4c28]">
                    Legend Rank
                  </span>
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-[#2a1b11] border border-[#d4a652] font-display text-xs font-black text-[#ffe19c]">
                    {legendRank ?? "—"}
                  </span>
                </span>
              </div>

              {objectives && (
                <div className="text-[11px] font-body text-[#6a4c28] text-center">
                  {objectives.nightTitle} · Bonus:{" "}
                  {objectives.bonusCompleted ? "★ Cleared" : objectives.bonusLabel}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {store.phase === "escaped" && store.level < 3 && (
                <button
                  type="button"
                  onClick={handleNextNight}
                  className="cursor-pointer font-display text-sm font-black tracking-[0.18em] uppercase px-6 py-2.5 border-2 border-[#1f1812] rounded-sm bg-[#2a1b11] text-[#ffe19c]"
                >
                  Next Ward →
                </button>
              )}
              <button
                type="button"
                onClick={handleRestart}
                className="cursor-pointer font-display text-sm font-black tracking-[0.18em] uppercase px-6 py-2.5 border-2 border-[#1f1812] rounded-sm"
                style={{
                  backgroundColor: activeTheme.palette.accent,
                  color: "#1a120a",
                }}
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => useGameStore.getState().setDrawerOpen(true)}
                className="cursor-pointer font-display text-xs font-bold tracking-[0.16em] uppercase px-4 py-2.5 border-2 border-[#2b2016] rounded-sm bg-[#d8c196] text-[#1f1812]"
              >
                View Ledger
              </button>
            </div>
          </div>
        </div>
      )}

      {/* [Tab] Village Mind Live AI Inspection Overlay */}
      <VillageMindDrawer
        open={store.drawerOpen}
        theme={activeTheme}
        seed={store.seed}
        belief={store.belief}
        lastTelemetry={store.lastTelemetry}
        lastPosterTelemetry={store.lastPosterTelemetry}
        inFlightGossip={store.inFlightGossip}
        onClose={() => useGameStore.getState().setDrawerOpen(false)}
      />

      {/* [H] On-Demand Field Guide & Aim Tutorial Overlay */}
      <FieldGuideModal
        open={store.guideOpen}
        theme={activeTheme}
        aimGuideEnabled={store.aimGuideEnabled}
        onToggleAimGuide={() => useGameStore.getState().toggleAimGuide()}
        onClose={() => useGameStore.getState().setGuideOpen(false)}
      />
    </div>
  );
}
