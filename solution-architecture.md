# solution-architecture.md — WANTED Technical Architecture

## 1. System Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser Client (apps/web · Zero Secrets)"]
    direction TB
    Sim["60fps Simulation Loop\n(MTV Collision · 3:00 Clock · Hybrid Aim)"]
    Render["WorldRenderer Adapters\nThree.js 2.5D Diorama (v1, v2)\n2048px Shadows · Ground Aim Cone"]
    Audio["Audio Engine\n114/148 BPM Sequencer · Stingers\n20 Baked Gemini 3.8 TTS WAVs"]
    HUD["React 19 + Zustand HUD\n[H] Field Guide · Wanted Poster\n[Tab] Village Mind Ledger"]
    State["HMAC-Signed RunState\n(< 18 KB · causalityChain <= 16)"]
    Sim --> Render
    Sim --> Audio
    Sim --> HUD
    HUD <--> State
  end

  subgraph CloudRun["Cloud Run · gdp-event-kcojul (us-central1) · Node 22 + Hono"]
    direction TB
    GFE["Google Frontend HTTPS\n(routes /api/healthz; reserves /healthz)"]
    MW["Security Middleware\n1. IP Burst Limiter (60/min · rightmost XFF)\n2. 32 KB Body Limit (HTTP 413)\n3. HMAC-SHA256 + timingSafeEqual (HTTP 403)\n4. LRU Session Quota (35 text / 3 poster)"]
    API["Stateless Routes\n/api/healthz · /api/config\n/api/seed-run · /api/witness\n/api/gossip · /api/poster-art"]
    Guard["Boundary Guards\nclampStringFields -> strict Zod v4\nunslop Bark Sanitizer\nFALLBACK_DETERMINISTIC Matrix"]
    Reducer["BeliefState Reducer\n3-Believer Rule · Guard +0.55 Clamp\nDoubt +0.50 · 12s Lock · 4s Telegraph\n25s Hunter Counter Escalation"]
    SM["Secret Manager\nwanted-run-hmac-secret\n(RUN_HMAC_SECRET)"]
    GFE --> MW --> API --> Guard --> Reducer
    SM -. injected at startup .-> MW
  end

  subgraph Gemini["Gemini Platform (location='global' · ADC enterprise: true)"]
    direction TB
    Helium["gemini-helium\nThinkingLevel.MINIMAL · 8,000ms timeout\n/api/seed-run"]
    FlashLite["gemini-3.5-flash-lite\nThinkingLevel.MINIMAL · 1,800ms timeout\n/api/witness & /api/gossip"]
    LiteImg["gemini-3.1-flash-lite-image\nfallback: gemini-nano-banana-3 (1K 3:4)\n/api/poster-art · 6,000ms timeout"]
    Offline["Offline Bakers\ngemini-nano-banana-3 (135 RGBA PNGs)\ngemini-3.8-flash-tts (20 WAV voices)"]
  end

  Browser <-->|"Same-Origin JSON + SignedEnvelope"| GFE
  API -->|"ADC (wanted-runner SA)"| Helium
  API -->|"ADC (wanted-runner SA)"| FlashLite
  API -->|"Non-mutating (no envelope)"| LiteImg
  Offline -.->|"Pre-baked into apps/web/public/assets/"| Render
  Offline -.->|"Pre-baked into apps/web/public/assets/audio/"| Audio
```

---

## 2. Real-Time Non-Blocking Gameplay & Poster Flow

```mermaid
sequenceDiagram
  autonumber
  participant P as Player / 60fps Sim
  participant S as Hono Server (Cloud Run)
  participant G as Gemini (global ADC)
  participant UI as Wanted Poster & [Tab] Ledger

  P->>P: 0ms Topple prop (raw sensoryTags only)
  P->>UI: 0ms Local NPC voice gasp + "?" rune (0.9s freeze)
  P->>S: POST /api/witness (FIFO queue + SignedEnvelope)
  S->>S: Burst limiter -> HMAC check -> LRU quota -> flushPendingMorph
  S->>G: gemini-3.5-flash-lite (MINIMAL thinking, 1,800ms abort)
  alt Valid JSON within 1,800ms
    G-->>S: WitnessInterpretation JSON
    S->>S: clampStringFields -> Zod v4 -> sanitizeOrFallbackBark
  else Timeout / 429 / Schema Error
    S->>S: FALLBACK_DETERMINISTIC (sensoryTags x npc.biasWeights)
  end
  S-->>P: Updated BeliefState + new SignedEnvelope
  P->>UI: Overhead spokenBark + coloured Whisper Thread

  Note over P,G: Two NPCs meet within 3.5m (3.0s pause)
  P->>S: POST /api/gossip (directed trustMultiplier)
  S->>G: gemini-3.5-flash-lite (1,800ms abort)
  G-->>S: GossipExchange + wantedPosterEpithet
  S-->>P: BeliefState (3/3 believers reached!)

  P->>UI: Stage 1 (0ms): 0.15x slow-mo whip-pan + cursed ink + epithet
  P->>S: POST /api/poster-art (non-mutating, increments poster quota only)
  S->>G: gemini-3.1-flash-lite-image (fallback gemini-nano-banana-3, 6,000ms)
  G-->>S: 3:4 1K woodcut PNG data URL
  S-->>UI: Stage 2 (async): ink-burn dissolve swaps portrait
```

---

## 3. Security, IAM & Cost Bounds (`gdp-event-kcojul`)

| Layer | Control | Verified Configuration |
| :--- | :--- | :--- |
| **Container Runtime** | Non-root slim image | `node:22-slim` multi-stage `Dockerfile`, `USER node`, `0.0.0.0:${PORT:-8080}`, Cloud Build `962da7b7-0273-4ca1-a187-52e1643ec9d7` (`sha256:70a27562f2c1e4ff341f0ac59c937872c6a42c5d8453ac1a1f697b333a7e59db`) |
| **Primary GCP IAM** | Least-privilege runtime SA | `wanted-runner@gdp-event-kcojul.iam.gserviceaccount.com` on `gdp-event-kcojul` (`488422601256`), `roles/aiplatform.user` + `roles/secretmanager.secretAccessor` on `wanted-run-hmac-secret` |
| **Signing Secret** | Fail-closed HMAC-SHA256 | Secret Manager `wanted-run-hmac-secret` injected as `RUN_HMAC_SECRET`; refuses startup in production if unset; `crypto.timingSafeEqual` verification |
| **Client Bundle** | Zero secrets in browser | `apps/web` and `apps/web/dist` contain `0` API keys, tokens, or HMAC secrets |
| **Rate Limits** | Bounded LRU maps (`max 10,000`) | Burst limiter (`60/min`, rightmost `x-forwarded-for`), `12` new sessions/hr/IP, `35` text calls and `3` poster calls per session, `32 KB` body limit (`HTTP 413`) |
| **Collision & Aim** | Unified MTV solver | `collectStaticObstacles` + `resolveWorldCollision` covers walls, buildings, kiosks, racks, stone wells, bell, lantern poles, barrels, intact seals, unoccupied hideouts, and upright props with sub-stepped movement |

---

## 4. Verified Live Cloud Run Telemetry (`gdp-event-kcojul`)

Captured by `scripts/verify-deploy.ts` into `test-results/deploy-kcojul/summary.json` (`2026-12-29T11:43Z`, incognito Chrome `1440x900`, `3` witness + `3` gossip samples per URL, `65`-request burst at wave size `4`):

| Variant Tag | Revision | Health | Console Errors | Seed Source (`ms`) | Witness Source (`p50 / p95`) | Gossip Source (`p50 / p95`) | Burst HTTP `429` |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- | :---: |
| `v1-medieval` | `00006-mug` (`100%`) | `200 OK` | `0` | `FALLBACK_DETERMINISTIC` (`87ms`)* | `LIVE_GEMINI` (`1257 / 1316ms`) | `LIVE_GEMINI` (`1044 / 1185ms`) | `#53` (`Retry-After: 37`) |
| `v2-edo-yokai` | `00008-guv` (`0%`) | `200 OK` | `0` | `FALLBACK_DETERMINISTIC` (`429ms`)* | `LIVE_GEMINI` (`1153 / 1167ms`) | `LIVE_GEMINI` (`1046 / 1139ms`) | `#54` (`Retry-After: 37`) |
| `v3-gaslight` | `00009-gaf` (`0%`) | `200 OK` | `0` | `FALLBACK_DETERMINISTIC` (`205ms`)* | `LIVE_GEMINI` (`1476 / 1552ms`) | `2/3 LIVE_GEMINI` (`986 / 1805ms`)** | `#54` (`Retry-After: 40`) |
| `v4-atomic-57` | `00010-qih` (`0%`) | `200 OK` | `0` | `FALLBACK_DETERMINISTIC` (`223ms`)* | `LIVE_GEMINI` (`1167 / 1282ms`) | `LIVE_GEMINI` (`994 / 1132ms`) | `#53` (`Retry-After: 43`) |
| `v5-masquerade` | `00011-hec` (`0%`) | `200 OK` | `0` | `FALLBACK_DETERMINISTIC` (`204ms`)* | `LIVE_GEMINI` (`1198 / 1660ms`) | `LIVE_GEMINI` (`1125 / 1264ms`) | `#53` (`Retry-After: 42`) |

\* Direct `curl` check confirmed `gemini-helium` returned `HTTP_429` (`101ms`) on the new trial project `gdp-event-kcojul`, falling back cleanly to `FALLBACK_DETERMINISTIC` (`HTTP 200`, `0` UI errors).  
\** One `v3-gaslight` gossip call crossed the `1,800ms` abort threshold (`1805ms`) and degraded cleanly to `FALLBACK_DETERMINISTIC` (`HTTP 200`). Live trailer capture against `v1-medieval` recorded `LIVE_GEMINI` gossip on `gemini-3.5-flash-lite` at `967ms` (`submission/screenshots/05-village-mind-gemini-ledger.png`). Post-timer-fix live Playwright smoke check on `00006-mug` verified `03:00 -> 02:56` active countdown, `02:56 -> 02:56` Field Guide pause, `02:56 -> 02:54` resume, `2/2 LIVE_GEMINI` witness responses (`1299ms`, `1391ms`), and `0` console/page errors.

---

## 5. Audio, Voices & Trailer Pipeline

- **20 baked Gemini TTS WAVs (`apps/web/public/assets/audio/`):** 16 new persona voice clips baked via `scripts/gen-voices.ts` using `gemini-3.8-flash-tts` (`gemini-3.8-flash-lite-tts` fallback on `429`) across distinct prebuilt voices (`Orus`, `Leda`, `Charon`, `Aoede`, `Fenrir`, `Kore`, `Zephyr`, `Puck`) plus 4 earlier stinger WAVs.
- **Adaptive Web Audio sequencer (`apps/web/src/audio/audioEngine.ts`):** 114 BPM D-harmonic-minor stealth plucks transitioning to 148 BPM war drums and brass stabs on Hunter chase, with pocketwatch ticking below `45s` and short comedic stingers on prop topples, barrel dives, close dodges, streaks, and key pickups.
- **Demo trailer (`submission/wanted-demo-trailer.mp4`):** 79.4s, 1280x720 H.264 30fps + 48kHz stereo AAC (`mean_volume: -21.8 dB`, `max_volume: -1.6 dB`), captured live via CDP screencast (`scripts/record-trailer.ts`) and muxed with synced soundtrack and serif captions (`scripts/mix-trailer-audio.py` + `ffmpeg`).
