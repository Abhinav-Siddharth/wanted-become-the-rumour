# research.md — Verified Technical Constraints & Domain Grounding

## 1. Verified Gemini Platform & SDK Facts (Dec 2026)
- **Package:** `@google/genai` (`>=3.8.0`) on Node.js 22 LTS. Client initialization reads `GOOGLE_GENAI_USE_ENTERPRISE=true`, `GOOGLE_CLOUD_PROJECT`, and `GOOGLE_CLOUD_LOCATION="global"` via Application Default Credentials (ADC).
- **Model Capabilities & Constraints:**
  - `gemini-3.5-flash-lite`: Lowest latency & token cost, 1M context. Best fit for real-time `/api/witness` and `/api/gossip` structured JSON (`p50 ~380–550ms`).
  - `gemini-helium`: Default general-purpose Gemini model (`global` / `us`), 1M context. Best fit for `/api/seed-run` procedural social-graph and prop-socket generation (`p50 ~850ms`).
  - `gemini-nano-banana-3`: Flagship image generation & editing. **Hard constraints:** Serves **exclusively on `location="global"`**; requires OAuth/ADC (`enterprise: true`) and **rejects Express Mode API keys**; passing `temperature`, `top_p`, `top_k`, `seed`, or `logprobs` returns `HTTP 400`. Supports `background: "TRANSPARENT"` (`image/png`) for clean 2K sprite/prop cutouts and multi-turn chat/reference-image style anchoring.
  - `gemini-3.1-flash-lite-image`: Fast lightweight image model for optional live runtime Wanted Poster portrait updates (`1.5s–3.2s` async).
  - `gemini-3.8-flash-lite-tts` & `lyria-3-clip-preview`: Optional audio generation for short villager gasps/whispers and 30s adaptive stealth loops.
- **Why Stateless `generateContent` Beats `interactions.create` Here:**
  - Six NPCs require `<1.2 KB` of serialized memory (`persona`, `trustEdges`, `last3Observations`, `hypothesis`, `conviction`). Sending that slice to stateless `ai.models.generateContent` avoids 7-day server session coupling, survives Cloud Run container scaling, and supports deterministic replay.

## 2. Gameplay Math & Failure-Mode Resolutions
- **5-Minute Clock (`300s`):** A blind player must experience `Incident -> Witness -> Gossip -> 3/3 Believers -> Transformation -> Gate Breach` inside `45s–75s`.
  - **Fix:** Opening alcove places 2 high-visibility props (`OIL_LANTERN`, `FLOUR_SACK_STACK`) within `4m` of spawn and schedules `baker` + `merchant` + `child` paths to intersect within `12s`.
- **6-NPC Belief Threshold & Tie-Breaking:**
  - `isBeliever = (hypothesis !== "MUNDANE") && (conviction >= 0.65)`.
  - Manifestation requires `>= 3` distinct believers sharing the same `PowerType`.
  - **Tie-breaker (`3 vs 3`):** When `activeTransformation === null`, first power to hit `3` wins. When a power is active, a challenger replaces it only if `challengerCount > activeCount` OR (`challengerCount >= 3` AND `activeCount < 3`), gated by a `12,000ms` Curse Resonance lock + `4,000ms` visual crack telegraph so powers never vanish mid-jump or mid-stealth.
- **Hunter Countermeasure Pacing:**
  - Instant counters punish unlocking powers. Hunters enter a `25s` awe/alert delay before equipping counter-gear (`WATER_BUCKETS`, `CAPTURE_NETS`, `SLOWING_TRAPS`, `FLOUR_CLOUDS`) at courtyard racks. Players can pivot village belief to a second power to render Hunter gear obsolete.
- **Softlock Prevention:**
  - Every run spawns 4 power-gated exits (1 per transformation) **plus** 1 high-risk mundane stealth bell-distraction exit so every run remains winnable even at `0/3` believers.

## 3. Latency Masking Architecture (`60fps` Non-Blocking)
1. **`0ms` Local Reaction:** Raycast/sound-ring triggers immediate NPC gasp animation, `0.9s` freeze, and floating `?` rune. Simulation never awaits HTTP.
2. **`<600ms` `/api/witness`:** Resolves `WitnessInterpretation` JSON; replaces `?` with overhead `spokenBark` + coloured Rumour Ribbon trailing toward the next NPC target. Hard abort at `1,800ms` falls back to deterministic `sensoryTags x personaBias` matrix.
3. **`<700ms` `/api/gossip`:** Fires when two NPCs stop within `3.5m` for a `3.0s` conversation animation; response arrives well before the `2.0s` listener reaction beat.
4. **Two-Stage Wanted Poster:** Stage 1 (`0ms`) composites pre-baked cursed ink layers (horns, flames, wings, plates, ghost veil + Gemini epithet) and triggers the player transformation immediately. Stage 2 (`async ~2.5s`) swaps in bespoke AI woodcut art via ink-burn dissolve on town noticeboards.

## 4. Google Cloud Run & Multi-Variant Constraints
- **Container Contract:** Listen on `0.0.0.0` and `process.env.PORT || 8080`. Single Hono server serves static `apps/web/dist` and `/api/*` (zero CORS preflight, zero client credentials).
- **Stateless Tamper Protection:** Client holds canonical `RunState` (`~4 KB`) signed with server `HMAC-SHA256` (`RUN_HMAC_SECRET`). Any tampered payload fails signature verification (`HTTP 403`).
- **Cost & Abuse Bounds:** `~25` Flash-Lite calls + `1` Helium call + `2` Lite-Image calls = `~$0.015–$0.028` per 5-minute run. Cap each signed 5-minute session token at `35` text calls and `3` poster calls; cap IP session creation at `12/hr`; deploy Cloud Run with `--min-instances=0 --max-instances=5 --concurrency=40 --cpu-boost --no-invoker-iam-check`.
- **5-Variant Arena Deployment:** Deploy all 5 theme/setup candidates to **one** Cloud Run service using revision tags (`--tag=v1 --no-traffic` .. `--tag=v5 --no-traffic`), producing 5 isolated HTTPS URLs (`https://v1---<service-hash>.run.app`) for side-by-side benchmarking before routing `100%` traffic to the winner.
