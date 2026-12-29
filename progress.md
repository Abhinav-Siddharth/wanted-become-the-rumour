# progress.md — Intentional Compaction & Handoff Ledger

> **Compaction Rule:** Update this file at every phase boundary or before running `/compact`. Any fresh session or subagent starts by reading `AGENTS.md` -> `progress.md` -> active section of `plan.md`.

## Completed
- [x] **Gate 0 — Adversarial Pitch Audit & Blueprint:** Verified 5-minute pacing risks, sensory-to-myth emergence architecture, 6-NPC tie-breaking/hysteresis rules, Cloud Run stateless HMAC session model, and `google/skills` selection.
- [x] **Gate 0.5 & RPI Governance Bootstrap:** Locked 5-variant arena scope (`v1-medieval`, `v2-edo-yokai`, `v3-gaslight`, `v4-atomic-57`, `v5-masquerade`), created `AGENTS.md`, `research.md`, `plan.md`, `progress.md`, `rfp-matrix.md`, and initialized Git on `main`.
- [x] **Phase 1 (M0 + M1 + M2) — Shared Core, Hono Backend & Playable Core Slice:**
  - Monorepo workspaces (`packages/shared`, `apps/server`, `apps/web`) aligned to Node.js 22 LTS (`>=22.12.0`), TypeScript `5.9.3`, `@google/genai@3.12.0`, `zod@4.6.7`, `hono@5.0.6`, `vite@8.4.6`, `three@0.188.0`, `pixi.js@8.24.0`, `vitest@5.1.2`.
  - Zod v4 schemas + `zodToGeminiJsonSchema`, deterministic belief reducer (3-believer rule, Guard `+0.55` first-witness clamp, `+0.50` doubt-fulfilment spike, directed `trustMultiplier`, `12,000ms` lock, `4,000ms` poster-crack telegraph, `25,000ms` Hunter counter timer), `unslop` bark sanitizer, and `sensoryTags x npc.biasWeights` fallback matrix (`28` barks).
  - Stateless `HMAC-SHA256` signed `RunState`, LRU-bounded IP burst limiter (`60/min`) before HMAC, `12/hr` session creation cap, authoritative per-session quotas (`35` text / `3` poster), `32 KB` body limit, `clampStringFields` guard before strict Zod parsing, and monotonic `clockRemainingMs`.
  - Unit & regression suite green: `5/5` files, `38/38` tests passing (`belief`, `schemas`, `fallback`, `security`, `regressions`).
- [x] **Phase 2 (M3) — `v1-medieval` Asset Pipeline, Audio & 2.5D Three.js Overhaul:**
  - Built `scripts/gen-assets.ts` using `gemini-nano-banana-3` (`location="global"`, ADC `enterprise: true`, `TRANSPARENT` RGBA, PID-checked cross-process lock + `429` backoff).
  - Ran 3-sheet style-anchor bake-off outside `public/`; selected `anchor-a.png` (warm woodcut gouache storybook) as `apps/web/public/assets/v1-medieval/style-anchor.png`, then baked `27` PNGs (`style-anchor`, tiles, protagonist forms, 6 NPCs + Hunter, 7 props, 5 Wanted Poster frames).
  - Baked `4` optional `gemini-3.8-flash-lite-tts` WAV stingers (`gasp_baker.wav`, `gasp_child.wav`, `gasp_guard.wav`, `squeak_note.wav`) into `apps/web/public/assets/audio/`.
  - Upgraded `v1-medieval` to a 2.5D Three.js moonlit street diorama (`ref-1..4`) with oak Wanted Noticeboard, sunrise gate arch, dynamic flickering lanterns, and 3 emergent visual forms.
- [x] **Phase 3 (M4) — 5-Variant Parallel Fan-Out:**
  - Shipped disjoint theme packs, bespoke `gemini-nano-banana-3` asset sets, variant hooks, and Playwright E2E screenshots (`01..05.png`) for `v2-edo-yokai`, `v3-gaslight`, `v4-atomic-57`, and `v5-masquerade`.
- [x] **Phase 4 (M5) — Containerization, Secret Scan & Multi-Tag Cloud Run Deploy:**
  - Multi-stage `Dockerfile` (`node:22-slim`, non-root `USER node`, `0.0.0.0:$PORT`) + `.dockerignore` + `.gcloudignore`.
  - Primary deployment on `gdp-event-jj74cq` (`Gemini Sprint Hyderabad`, project number `609086676877`) using least-privilege `wanted-runner@gdp-event-jj74cq.iam.gserviceaccount.com` and Secret Manager (`wanted-run-hmac-secret`).
  - Cloud Build ID `c96563b4-f47b-41d1-b1e9-443467cc5dc0`, image digest `sha256:cf5c7c2dbfcb39e0d60eb44868203218fd39cfa23ce529fc434c10a8ff55ee33`.
  - Live verification via `scripts/verify-deploy.ts` (`test-results/deploy-gdp/summary.json`): `5/5` HTTP `200 OK`, `0` console/CORS errors, `15/15` witness `LIVE_GEMINI`, `15/15` gossip `LIVE_GEMINI`, `5/5` burst HTTP `429` at request `#53` (`Retry-After: 32–43s`).
- [x] **Phase 6 — "The Three Wards of Oakhaven" Multi-Scene Gauntlet & Hunter Pack Overhaul (`v1-medieval`):**
  - Built 3 connected playable Ward scenes in `map.ts`, `simulation.ts`, and `threeMedievalRenderer.ts`: **Ward I · Whispering Bakery** (`1` Ward Seal, `4` hideouts, Brass Postern Key), **Ward II · Forge Canal** (shimmering canal + `2` stone bridge choke-points, `2` Ward Seals, violet-amber twilight), and **Ward III · Citadel Bailey** (crimson pre-dawn horizon, sweeping watchtower searchlight, `3` Ward Seals).
  - Upgraded lone slow Hunter to a coordinated `2–4` Hunter Pack (`captain` Hunting Horn rally & speed surge, `trapper` predictive velocity-intercept & persistent `water/net/pitch/flour` hazards, `sentinel` wide anti-invisibility spotlight + compromised hideout yank-out).
  - Added spring accel/lean movement, `[C / R-Click]` stamina dodge-roll (`240ms` burst, `220ms` i-frames, `2` charges, `3s` recharge), physical `barrel`/`hay_cart`/`stall` hideouts with muffled barrel squeak, Scarf Hearts (`4/3/2/2`) + `85ms` hit-stop + knockback, Brass Postern Key + Bell mundane heist, physical Cursed Ward Seals locking gates until shattered, Mischief Streak (`x1..x4`), `Nightmare (3:30 · 4 Hunters)` mode, `SceneBanner.tsx`, and off-screen Hunter danger chevrons.
  - Polish fixes landed: `E`-key priority favors props/bell/seals/exits over hideouts, shifted opening Hay Cart hideout slightly west, hid `POSTER CRACKING` banner once countdown reaches `0.0s`, and lowered Ward-transition `invulnMs` to `1000ms` so the crimson damage vignette stays quiet on arrival.
  - Verified: `npm run build` exit `0`, Vitest `6/6` files / `42/42` tests passed, Playwright `v1-medieval` E2E passed (`0` console/page errors, `01..07` screenshots inspected via `read_file`), `SECRET_SCAN_CLEAN`, `UNSLOP_CLEAN`.

## In Progress
- [ ] **Phase 5 — Blind Human Playtest & Final Promotion:** Draft `rfp-matrix.md` Part B scorecard is populated from automated Playwright, `aura-check`, and live Cloud Run metrics. Awaiting two human 5-minute blind runs per variant before locking final `100%` winner promotion.

## Pending
- [ ] Confirm or swap final `100%` root Cloud Run traffic after blind human shootout (currently `v1-medieval` serves `100%`).
- [ ] Merge any runner-up feature grafts chosen during blind playtest and log them in `rfp-matrix.md` Part C.

## Todo / Environment Notes
- [x] Installed `gcloud` `596.0.2` at `/home/abhi_pop/.local/bin/gcloud`.
- [x] Primary project `gdp-event-jj74cq` (`609086676877`) active with `wanted-runner` least-privilege SA and Secret Manager secret `wanted-run-hmac-secret`.
- [x] Earlier baseline deploy recorded on `gemini-sprints26hyd-1327` (`c5bb1a6d`, `https://wanted-game-103455456106.us-central1.run.app`, default compute SA because `devstar1327@gcplab.me` lacked `iam.serviceAccountAdmin`/`projectIamAdmin`).

## Key Discoveries
- **`gemini-helium` thinking default:** `gemini-helium` defaults to `ThinkingLevel.HIGH` (`13.5–13.9s`). Setting `ThinkingLevel.MINIMAL` cuts `/api/seed-run` to `6.1–6.8s`; `TIMEOUT_SEED_MS` raised to `8,000ms` (masked behind the title overlay) while `/api/witness` and `/api/gossip` remain strictly at `1,800ms`.
- **`clampStringFields` eliminates minor `ZodError` fallbacks:** Live `gemini-3.5-flash-lite` occasionally overflowed `spokenBark`/`perceivedNarrative` by a few characters (`1/15` on earlier probe). Adding word-boundary string capping before strict Zod parsing raised live Cloud Run witness success on `gdp-event-jj74cq` to `15/15` (`100%`) without relaxing enums or numeric checks.
- **Google Frontend reserves `/healthz`:** Cloud Run's GFE intercepts `/healthz` with `HTTP/2 404`; `/api/healthz` returns `HTTP 200` on all 6 live URLs (`{"ok":true,"defaultTheme":"...","nodeVersion":"v22.24.0","geminiConfigured":true}`).
- **Cloud Run revision tag rule:** Revision tags require `>= 3` characters (`v1-medieval`..`v5-masquerade`, not `v1..v5`).
- **`gemini-helium` RPM `429` graceful fallback:** Sequential back-to-back runs across all 5 tags on `gdp-event-jj74cq` triggered `gemini-helium` RPM `429` on `v2`, `v4`, and `v5` `/api/seed-run`; all three degraded cleanly to `FALLBACK_DETERMINISTIC` (`194–433ms`, HTTP `200`) with zero UI errors.
- **Audio pipeline skip:** `lyria-3-clip-preview` returned empty audio output during baking and was skipped cleanly; `4` `gemini-3.8-flash-lite-tts` WAV stingers baked successfully and `audioEngine.ts` synthesizes Web Audio ambience fallback.
- **Asset bake-off selection:** `v1-medieval` `anchor-a.png` won the 3-sheet style-anchor bake-off kept outside `public/` (`apps/web/assets-bakeoff/v1-medieval/`), keeping rejected drafts out of `apps/web/dist`.

## Completed (Phase 7 — Final Polish, `gdp-event-kcojul` Deploy & Kaggle Submission Kit)
- [x] **Multi-Voice Gemini 3.8 TTS Pack:** Enabled GCP APIs on `gdp-event-kcojul` (`488422601256`), wrote `scripts/gen-voices.ts`, and baked 16 expressive WAV lines (`gemini-3.8-flash-tts`, 1 fallback to `gemini-3.8-flash-lite-tts` on `429`) into `apps/web/public/assets/audio/` (20 total WAVs).
- [x] **3-Minute Timer, Solid MTV Collision & Hybrid Aim:** Set `SUNRISE_MS = 180_000` (`4:00 / 3:00 / 2:30 / 2:00` presets, `+15s` Ward Breach bonus, `setPaused()` freeze for Field Guide), added `collectStaticObstacles` + `resolveWorldCollision` (sub-stepped MTV depenetration + stuck-steer across walls, kiosks, racks, wells, bell, lanterns, barrels, intact seals, unoccupied hideouts, and upright props), and added `screenToWorld` + `setAimWorldTarget` + L-Click cast.
- [x] **Thriller Music Sequencer & Comedic Stingers:** Upgraded `audioEngine.ts` to adaptive 114 -> 148 BPM D-harmonic-minor Web Audio sequencer with pocketwatch ticking `<45s`, tension drone, persona voice playback, and mischief/barrel/dodge/streak/key stingers.
- [x] **Field Guide, Graphics Polish & Aim Reticle:** Created `FieldGuideModal.tsx` (`[H]` / `? Guide`, Aim Cone `[V]` toggle), fixed `SceneBanner.tsx` `+15s` bonus text, added cobblestone `bumpMap` relief, 2048px dynamic-tracked moon shadows, stratified floor decals, smooth sprite `flipScale` lerp, and ground aim cone + rotating cursor ring.
- [x] **Verification Gate:** `npm run build` exit `0`, Vitest `6/6` files / `45/45` tests passed, Playwright `v1-medieval` E2E `1 passed` (`0` console/page errors, `8` screenshots inspected via `read_file`), `SECRET_SCAN_CLEAN`.
- [x] **`gdp-event-kcojul` Cloud Run Deployment:** Created `wanted-runner` SA, `wanted` Artifact Registry repo, `wanted-run-hmac-secret` v1, least-privilege IAM bindings, Cloud Build `366a1552-e099-4955-84c3-efc11e631bee` (`sha256:ce8f0ee9fb8e42799aa3e1a7db52c099955a2f88e474c9ef31e2ee4456502fef`), and deployed all 5 tagged revisions (`v1-medieval` at `100%`). Live `verify-deploy.ts`: `5/5` HTTP `200 OK`, `0` console/CORS errors, `15/15` witness `LIVE_GEMINI`, `14/15` gossip `LIVE_GEMINI`, HTTP `429` burst guard at `#53–54`.
- [x] **Kaggle Submission Kit (`submission/`):** Generated `wanted-demo-trailer.mp4` (`79.4s`, `1280x720`, `20 MB`, `mean -21.8 dB`, `max -1.6 dB` from live Cloud Run gameplay), `cover-image.png` (`1600x900`), `screenshots/` (`01..07` + live `Flight 3/3` poster & `LIVE_GEMINI 967ms` ledger), and `KAGGLE_WRITEUP.md` (`1,354` words, `PASS: unslop clean`).

- [x] **Timer Countdown Hotfix & YouTube Integration:** Fixed frozen sunrise countdown caused by unconditional `lastWallMs` reset in `WantedSimulation.setPaused(false)` called per frame from `App.tsx`; switched clock tick to monotonic frame deltas (`<= 250ms`), added `adoptLateSeed` + `seedPromise` queue serialization in `client.ts`, synced `gameStore.ts` clock presets, and added `tabular-nums`, low-time urgency styling, and `PAUSED` badge in `Hud.tsx`. Verified `6/6` Vitest files (`46/46` tests), local Playwright E2E (`02:57` -> `02:00`, Field Guide pause verified, `0` errors), and Cloud Build `962da7b7-0273-4ca1-a187-52e1643ec9d7` (`sha256:70a27562f2c1e4ff341f0ac59c937872c6a42c5d8453ac1a1f697b333a7e59db`). Live Cloud Run verification on `00006-mug` passed (`03:00 -> 02:56`, pause `02:56 -> 02:56`, resume `02:56 -> 02:54`, `2/2 LIVE_GEMINI`, `0` console/page errors). Updated `submission/KAGGLE_WRITEUP.md` (`1,348` words, `PASS: unslop clean`) and `README.md` with `https://youtu.be/0WC2wvRSyxo`.

## Arena Candidate Live URLs (`gdp-event-kcojul` — Active Production)
- **Production default (`100%` -> `v1-medieval`):** `https://wanted-game-488422601256.us-central1.run.app`
- `v1-medieval` (`00006-mug`, `100%`): `https://v1-medieval---wanted-game-shgg4xutaq-uc.a.run.app`
- `v2-edo-yokai` (`00008-guv`, `0%`): `https://v2-edo-yokai---wanted-game-shgg4xutaq-uc.a.run.app`
- `v3-gaslight` (`00009-gaf`, `0%`): `https://v3-gaslight---wanted-game-shgg4xutaq-uc.a.run.app`
- `v4-atomic-57` (`00010-qih`, `0%`): `https://v4-atomic-57---wanted-game-shgg4xutaq-uc.a.run.app`
- `v5-masquerade` (`00011-hec`, `0%`): `https://v5-masquerade---wanted-game-shgg4xutaq-uc.a.run.app`

## Arena Candidate Live URLs (`gdp-event-jj74cq` — Earlier Deployment)
- **Production default (`100%` -> `v1-medieval`):** `https://wanted-game-609086676877.us-central1.run.app`
- `v1-medieval` (`00001-pep`, `100%`): `https://v1-medieval---wanted-game-nqzpb26b7a-uc.a.run.app`
- `v2-edo-yokai` (`00002-sop`, `0%`): `https://v2-edo-yokai---wanted-game-nqzpb26b7a-uc.a.run.app`
- `v3-gaslight` (`00003-mek`, `0%`): `https://v3-gaslight---wanted-game-nqzpb26b7a-uc.a.run.app`
- `v4-atomic-57` (`00004-waf`, `0%`): `https://v4-atomic-57---wanted-game-nqzpb26b7a-uc.a.run.app`
- `v5-masquerade` (`00005-nev`, `0%`): `https://v5-masquerade---wanted-game-nqzpb26b7a-uc.a.run.app`
- **Earlier baseline (`gemini-sprints26hyd-1327`, `c5bb1a6d`):** `https://wanted-game-103455456106.us-central1.run.app`
- **Production Default Winner (`100%` traffic):** `v1-medieval` (*draft pending human blind playtest*)
