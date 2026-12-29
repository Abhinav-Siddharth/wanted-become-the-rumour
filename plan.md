# plan.md — Architecture, Tech Stack & 5-Variant Arena Execution Plan

## 1. Locked Tech Stack
- **Monorepo:** npm workspaces (`packages/shared`, `apps/web`, `apps/server`, `themes/*`) on Node.js 22 LTS + TypeScript 5.8 (`strict: true`).
- **Frontend (`apps/web`):** Vite 6 + **PixiJS v8** (default 2.5D Y-sorted lighting & shadow engine; `v2` tests **Three.js Orthographic Paper-Cutout Diorama**) + **React 19 + Tailwind CSS v4 + Zustand** (HUD, Wanted Poster noticeboards, `[Tab]` Live AI Inspection Ledger) + **Howler.js / Web Audio API**.
- **Backend (`apps/server`):** **Hono** on `@hono/node-server` (`0.0.0.0:$PORT`), `@google/genai` (`>=3.8.0`), `zod` (`>=3.24` / v4 JSON schema bridge), `node:crypto` HMAC state signing, in-memory token-bucket rate limiter.
- **Asset Pipeline (`scripts/gen-assets.ts`):** `gemini-nano-banana-3` (`location="global"`, ADC) first generates **1 authoritative Style Anchor Sheet per theme**, then generates style-locked `2K` transparent RGBA (`background: "TRANSPARENT"`) sprites for protagonist forms, 6 NPCs, 7 interactive props, tiles, and Wanted Poster frames.
- **Verification (`tests/`, `scripts/verify-deploy.ts`):** Vitest (belief math, tie-breakers, Zod schema fuzzing, fallback matrix) + Playwright (60fps loop, zero console errors, live `/api/*` roundtrips, incognito Cloud Run smoke check).

## 2. Shared Domain Contracts (`packages/shared/src/schemas.ts`)
- `ThemePack`: Declarative manifest per variant (`id`, `title`, `palette`, `rendererPreset`, `protagonistSpec`, `npcs[6]`, `powers[4]`, `counters[4]`, `props[7]`, `exits[5]`, `styleAnchorPrompt`, `npcDialectRules`).
- `SensoryIncident`: `{ propSocketId, sensoryTags: string[], playerVelocity, witnessClarity: number, districtId }` (zero hardcoded power enums on input).
- `WitnessInterpretation`: `{ npcId, perceivedNarrative, spokenBark, dominantHypothesis, conviction, mythAffinities, exaggerationHook, urgencyToGossip, scepticDoubtHint }`.
- `GossipExchange`: `{ speakerId, listenerId, speakerLine, listenerReply, outcome, listenerUpdatedHypothesis, listenerUpdatedConviction, mutatedRumourSummary, wantedPosterEpithet }`.
- `ProceduralVillageSeed`: `{ villageName, omenAtmosphericModifier, openingLoreLine, relationships[6], districtPropLoadout, hunterPatrolPreset }`.
- `BeliefState`: Deterministic reducer output computing `believerCounts`, `activeTransformation`, `resonanceLockedUntilMs`, `hunterAdaptation`, and `causalityChain`.

## 3. The 5-Theme & Visual/Gameplay Setup Matrix (`/arena` Candidates)

All 5 candidates share `packages/shared` + `apps/server` and compete head-to-head on live Cloud Run tagged URLs:

| ID | World Theme | Visual & Gameplay Setup Differentiator | Protagonist -> 4 Manifested Forms |
| :--- | :--- | :--- | :--- |
| **`v1-medieval`** | **Oakhaven (Grimms' Cursed Village)** | PixiJS v8 hand-painted gouache + flickering warm lantern normal-mapped point lights (Canonical Pitch) | Horned soot-imp -> Cinder Wyrm, Night-Wing, Iron Golem, Hollow Phantom |
| **`v2-edo-yokai`** | **Kurokawa (Midnight Yokai Festival)** | Three.js Orthographic **2.5D Paper-Cutout Tilt-Shift Diorama** + rooftop-vs-alleyway two-tier verticality + ukiyo-e scroll posters | Paper-talisman soot spirit -> Kitsune Foxfire, Tengu Gale, Oni Iron-Hide, Mist-Cloak |
| **`v3-gaslight`** | **Blackfriars Wharf (Victorian Clockwork Fog)** | PixiJS v8 **Real-Time Raycast Lantern Cones through Volumetric Fog** + acoustic grate/cobble sound rings + broadsheet posters | Brass-goggled soot gremlin -> Arc-Torch, Aether-Jet, Boilerplate Hull, Brass-Veil |
| **`v4-atomic-57`** | **Sundown Flats, 1957 (Atomic Desert Diner)** | Crisp mid-century pulp cel-shading + **Diner PA / Walkie-Talkie Fast Gossip Relays** + optional `gemini-3.8-flash-lite-tts` radio barks + pulp comic posters | Antennae fuzz-stowaway -> Ray-Beam, Saucer Hover, Chrome Shell, Static Cloak |
| **`v5-masquerade`** | **Isola delle Ombre (Venetian Masquerade)** | Chiaroscuro oil-painted **Canal Bridges & Crowd-Blending Stealth Clusters** (hide among masked revellers to eavesdrop) + copperplate posters | Velvet mask-familiar -> Greek-Fire, Gargoyle Glide, Bronze Skin, Mirror Veil |

## 4. Phased Build & Compaction Gates

- [ ] **Phase 1 — Shared Core & Greybox Vertical Slice (`cook-mode`)**
  - Scaffold npm workspaces (`packages/shared`, `apps/server`, `apps/web`).
  - Implement Zod schemas, deterministic `BeliefState` reducer (3-believer rule, 12s lock, tie-breaker), HMAC session token, rate limiter, and `@google/genai` routes (`/seed-run`, `/witness`, `/gossip`, `/poster-art`, `/healthz`) with `1,800ms` deterministic fallback.
  - Build playable 60fps greybox village in `apps/web` with opening 45s courtyard setup, Whisper Threads, 4 powers, 25s Hunter counter escalation, and 5 exits.
  - **Done-Check:** Vitest suite green + Playwright completes `Lantern -> 3/3 Believers -> Gate Burn -> Escape` end-to-end. Compact to `progress.md`.

- [ ] **Phase 2 — Style-Anchor Asset Generator & Base `v1-medieval` Polish**
  - Build `scripts/gen-assets.ts` using `gemini-nano-banana-3` (`global` ADC, `TRANSPARENT` RGBA) to generate `v1-medieval` style anchor + sprites + layered Wanted Poster frames.
  - Wire 2-stage Wanted Poster slow-mo transformation (`0.15x` time-dilation + ink-fly VFX + async `gemini-3.1-flash-lite-image` woodcut burn).
  - Build `[Tab]` **Village Mind Live AI Inspection Overlay** (6-node SVG trust/belief graph, raw sensory-to-JSON telemetry card, latency badge, Causality Chain).
  - **Done-Check:** `aura-check` + `unslop` pass; zero dropped frames during Gemini calls. Compact to `progress.md`.

- [ ] **Phase 3 — 5-Variant Parallel Fan-Out (`arena` + `super-overload`)**
  - Spawn parallel isolated subagents (`Workspace: "branch"` -> `variant/v1`..`variant/v5` or `themes/v1..v5` runtime switcher + per-revision `DEFAULT_THEME` env var).
  - Generate bespoke `gemini-nano-banana-3` style anchors & RGBA asset packs + renderer/stealth setup hooks for `v2-edo-yokai`, `v3-gaslight`, `v4-atomic-57`, and `v5-masquerade`.
  - **Done-Check:** All 5 variants pass identical automated Playwright gameplay & schema gates. Compact to `progress.md`.

- [ ] **Phase 4 — Cloud Run Multi-Tag Deployment & Security Gate**
  - Build multi-stage `Dockerfile` (`node:22-slim`, non-root `USER node`, `0.0.0.0:$PORT`) + `.gcloudignore`.
  - Run mandatory secret scan (`0` matches in git tree & `dist/`).
  - Validate `gcloud` syntax via `gcloud/SKILL.md` 4-step protocol; configure keyless ADC (`wanted-runner` SA with `roles/aiplatform.user`) and deploy revisions `--tag=v1..v5` (`--no-invoker-iam-check --min-instances=0 --max-instances=5 --cpu-boost`).
  - **Done-Check:** `scripts/verify-deploy.ts` passes incognito browser, latency (`p95 < 1.2s`), and `HTTP 429` rate-limit checks on all 5 live URLs.

- [ ] **Phase 5 — Blind Bake-Off, Best-Feature Graft & Final Submission (`good-cop-bad-cop` + `rfp-matrix.md`)**
  - Score `v1..v5` against `rfp-matrix.md`.
  - Graft the strongest UX/shader wins from runner-up variants into the winning base (`/arena` synthesis), promote winner to `100%` Cloud Run root traffic, and finalize `README.md` + `solution-architecture.md`.
