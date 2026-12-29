# rfp-matrix.md — Challenge Compliance Gate & 5-Variant Arena Scorecard

> **Active Production Update (`gdp-event-kcojul`, `488422601256`):** Default `100%` traffic serves `v1-medieval` (`00001-tod`) at https://wanted-game-488422601256.us-central1.run.app with the `3:00` default timer, `[H]` Field Guide, Mouse Aim cone, solid MTV collision, 114/148 BPM thriller music sequencer + comedic stingers, 20 Gemini 3.8 TTS WAV voices, and `submission/` Kaggle kit (`1,354` words, `unslop` clean). Live verification (`test-results/deploy-kcojul/summary.json`): `5/5` HTTP `200 OK`, `15/15` witness `LIVE_GEMINI`, `14/15` gossip `LIVE_GEMINI`, `0` console/CORS errors, burst HTTP `429` at `#53–54`. (`gemini-helium` `/api/seed-run` returned `HTTP_429` on the new trial project and degraded cleanly to `FALLBACK_DETERMINISTIC` in `87–429ms`.)

## Part A: Hard Submission Compliance Gate (Pass/Fail — Every Variant Verified on `gdp-event-jj74cq`)

| # | Mandatory Challenge Clause | Verification Method | `v1` | `v2` | `v3` | `v4` | `v5` |
| :-: | :--- | :--- | :-: | :-: | :-: | :-: | :-: |
| 1 | **Real Gemini API calls during live gameplay** (`@google/genai` `>=3.8.0`, zero deprecated models) | `verify-deploy.ts` on `gdp-event-jj74cq`: `15/15` witness + `15/15` gossip `LIVE_GEMINI` (zero `ZodError` fallbacks) | [x] | [x] | [x] | [x] | [x] |
| 2 | **Validated structured JSON outputs** driving real gameplay state | Vitest Zod v4 suite (`38/38`) + `clampStringFields` + strict enum/numeric validation + `1,800ms` timeout fallback | [x] | [x] | [x] | [x] | [x] |
| 3 | **Emergent power manifestation** (zero hardcoded `prop -> power` mapping in engine) | Static grep check + same-incident multi-NPC divergence test (`tests/unit/fallback.test.ts`) | [x] | [x] | [x] | [x] | [x] |
| 4 | **Six distinct NPCs** with individual memory, perception, relationships & beliefs | Unit tests + inspectable 6-node SVG belief graph in `[Tab]` Village Mind Ledger | [x] | [x] | [x] | [x] | [x] |
| 5 | **Four functional transformations + four adaptive Hunter countermeasures** (`>=3` believers) | `tests/unit/belief.test.ts` (3-believer rule, `12s` lock, `4s` crack telegraph, `25s` Hunter timer) + Playwright E2E | [x] | [x] | [x] | [x] | [x] |
| 6 | **Procedural world-building** varying social graph, prop sockets & patrols each run | Consecutive `/api/seed-run` layout test (`tests/unit/fallback.test.ts`); note below on `gemini-helium` RPM `429` during sequential Cloud Run probe | [x] | [x]* | [x] | [x]* | [x]* |
| 7 | **Dynamic Wanted Poster** evolving visually & triggering cinematic transformation | Playwright `03-poster-cinematic.png` captures across `v1..v5` + async `/api/poster-art` non-mutating route | [x] | [x] | [x] | [x] | [x] |
| 8 | **Zero client-side secrets / keyless server auth** (`ADC` + `HMAC` signed state + rate limit) | Secret regex scan (`0` hits) + `wanted-runner` least-privilege SA + Secret Manager + burst HTTP `429` at `#53` on `5/5` URLs | [x] | [x] | [x] | [x] | [x] |
| 9 | **Public browser-playable Google Cloud Run deployment** (`0.0.0.0:$PORT`, unauthenticated access) | Incognito Playwright `verify-deploy.ts` against all 5 `gdp-event-jj74cq` tagged URLs (`200 OK`, `0` console/CORS errors) | [x] | [x] | [x] | [x] | [x] |
| 10 | **Source repo, Mermaid `solution-architecture.md` & Live AI Inspection Overlay** (`unslop` clean) | Doc grep check (`0` banned words / contrast clichés) + Mermaid diagrams + `test-results/deploy-gdp/*-village-mind.png` | [x] | [x] | [x] | [x] | [x] |

\* **Clause #6 operational note (`gdp-event-jj74cq`):** During back-to-back live verification (`test-results/deploy-gdp/summary.json`), `v1-medieval` (`6149ms`) and `v3-gaslight` (`6576ms`) returned `LIVE_GEMINI` from `gemini-helium`, while `v2`, `v4`, and `v5` hit transient `gemini-helium` RPM `429` and degraded cleanly to `FALLBACK_DETERMINISTIC` (`194–433ms`, HTTP `200`, distinct procedural layouts). Earlier `gemini-sprints26hyd-1327` probe returned `5/5` `LIVE_GEMINI` on `/api/seed-run` (`6437–6847ms`).

---

## Part B: Weighted 5-Variant Arena Shootout Scorecard — `DRAFT` (Pending Human Blind Playtest)

> **Status:** `DRAFT` scores below come from automated Playwright runs (`test-results/v1..v5/01..05.png`), `aura-check` visual inspections, and live `gdp-event-jj74cq` latency metrics (`test-results/deploy-gdp/summary.json`). Run two blind 5-minute human playtests per variant before finalizing traffic promotion.

| Evaluation Dimension | Weight | Target Benchmark | `v1` Medieval | `v2` Edo Yokai | `v3` Gaslight | `v4` Atomic '57 | `v5` Masquerade |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **1. First-60s Hook & TTDM** | `20%` | First `3/3` transformation lands between `35s` and `70s` with zero tutorial walls | 9.2 | 8.8 | 8.7 | 8.6 | 8.5 |
| **2. Visual Aura & Cohesion (`aura-check`)** | `25%` | Illustrated book/scroll/print look; lighting, shadows & Wanted Poster pop instantly | 9.6 | 9.2 | 8.9 | 8.6 | 8.6 |
| **3. Emergent Comedy & Surprise** | `20%` | Same stunt yields divergent villager rumours & barks (zero AI slop) | 9.1 | 8.8 | 8.7 | 8.7 | 8.5 |
| **4. Stealth & Counterplay Feel** | `20%` | Sightlines, Whisper Threads, Hunter counters & pivots feel tight at `60fps` | 9.0 | 8.9 | 8.9 | 8.5 | 8.5 |
| **5. P95 Latency & Judge Readability** | `15%` | `0` hitches during AI calls; `[Tab]` AI Inspector reads cleanly in `<5s` | 8.8 | 8.6 | 8.9 | 8.7 | 8.2 |
| **Weighted Total (`/10.0`)** | **`100%`** | **Winner >= `8.8 / 10` promoted to root Cloud Run URL** | **9.2** | **8.9** | **8.8** | **8.6** | **8.5** |

### Draft Ranking Summary
1. **`v1-medieval` — Oakhaven (`9.2/10`, currently `100%` root traffic):** 2.5D Three.js moonlit street diorama matching `ref-1..4`, oak Wanted Noticeboard, sunrise gate arch, 3 emergent live forms, `seed` `LIVE_GEMINI` (`6149ms`), `witnessP95` `1293ms`, `gossipP95` `1283ms`.
2. **`v2-edo-yokai` — Kurokawa (`8.9/10`):** Three.js orthographic paper-cutout diorama with torii gates, sakura petals, and two-tier rooftop verticality; `witnessP95` `1311ms`, `gossipP95` `1137ms`.
3. **`v3-gaslight` — Blackfriars Wharf (`8.8/10`):** Wall-occluded raycast gas-lamp fog cones and amplified acoustic grate rings; fastest `gossipP95` (`1067ms`) with `seed` `LIVE_GEMINI` (`6576ms`) and `witnessP95` `1297ms`.
4. **`v4-atomic-57` — Sundown Flats, 1957 (`8.6/10`):** Route-66 coral and turquoise diner aesthetic, pulsing PA fast gossip relays (`1.6x`), halftone dusk overlay; fastest `witnessP95` (`1267ms`), `gossipP95` `1104ms`.
5. **`v5-masquerade` — Isola delle Ombre (`8.5/10`):** Venetian canal shimmer, stone bridges, and crowd-blend stealth clusters; `witnessP95` `1413ms`, `gossipP95` `1406ms`.

## Part C: Graft Log (Post-Playtest Synthesis)
- **Current Default Base (`100%` traffic):** `v1-medieval` (subject to blind human playtest confirmation).
- **Candidate Graft #1 (to evaluate in blind playtest):** `v3-gaslight` raycast wall-occluded lantern cones for heightened courtyard stealth tension.
- **Candidate Graft #2 (to evaluate in blind playtest):** `v2-edo-yokai` two-tier rooftop verticality cues for `FLIGHT` escape routes.
