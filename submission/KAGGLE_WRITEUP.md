# WANTED: Become the Rumour

**Subtitle:** A 3-minute 2.5D stealth comedy where live Gemini village gossip transforms you into whatever three villagers believe.

**Track:** Gaming: Generative NPC dialogue, procedural world-building, and adaptive gameplay

**Project links:**
- Live Cloud Run app: https://wanted-game-488422601256.us-central1.run.app
- Public GitHub repo: https://github.com/Abhinav-Siddharth/wanted-become-the-rumour
- Demo video: `submission/wanted-demo-trailer.mp4`. Replace with your public or unlisted YouTube link on Kaggle before submitting.
- Visuals: `submission/cover-image.png` and `submission/screenshots/`.

## Overview and problem statement

Most AI games pause action so players can type into a chat box with an NPC. That breaks stealth pacing, stalls frame rate, and hides whether the language model changed gameplay at all.

WANTED solves that for players and hackathon judges who want real generative AI inside a responsive 60fps stealth game. You play a harmless soot imp trapped in a cursed medieval settlement with three minutes before sunrise. You start with zero magic powers. Every lantern you topple, flour sack you split, and anvil you drop sends raw physical evidence to Gemini. Six distinct villagers watch, gasp aloud in generated voices, spread rumours, and mutate details as they talk. When three distinct villagers agree on one myth, the Wanted Poster slams onto the screen and rewrites your body into that creature.

## Core gameplay loop and three-ward progression

A run lasts 3:00 on the default Hunted preset, with Storybook at 4:00, Witch Hunt at 2:30, and Nightmare at 2:00. Every breach into the next ward adds 15 seconds to the sunrise clock.

1. Stage mischief. Press E beside lanterns, flour sacks, iron barrels, smoke braziers, firework crates, cloth awnings, or anvil hoists. Each prop emits raw sensory tags such as `orange_sparks`, `tallow_smell`, `white_flour_cloud`, or `iron_clang`. Zero code maps a prop ID to a power.
2. Steer gossip. Nearby villagers freeze for 0.9 seconds with a gasp and question mark during async inference. Villagers within 3.5 meters connect via whisper threads. Hold Shift to eavesdrop and spot sceptic doubts. Matching evidence later adds a +0.50 conviction spike.
3. Manifest a myth. Three distinct villagers with conviction at or above 0.65 trigger a 4-second poster crack warning, then a 1.4-second 0.15x slow-motion transformation into Fire breath, Flight, Armour, or Invisibility.
4. Shatter seals and escape. Aim abilities with the mouse cone reticle or press Q and Space. Left-click casts to shatter obsidian Ward Seals locking outer gates. Press C or right-click to dodge-roll with two stamina pips. Hide inside barrels, carts, or stalls with E. Stealing the Brass Key and ringing the courtyard bell opens Bell Alley without magic.

The gauntlet spans three connected wards inside a moonlit Three.js diorama:

- Ward I, Whispering Bakery. One Ward Seal, four hideouts, two Hunters, and the Brass Key in the guard yard.
- Ward II, Forge Canal. Two Ward Seals, three Hunters, a shimmering canal, and two narrow stone bridge choke points.
- Ward III, Citadel Bailey. Three Ward Seals, a crimson pre-dawn sky, a sweeping watchtower searchlight, and up to four Hunters.

The Hunter pack adapts 25 seconds after manifestation. Captains blow a rally horn to draw allies. Trappers intercept your movement vector and drop water puddles, capture nets, pitch traps, or flour clouds matched to your active form. Sentinels sweep wide beams that burn away invisibility.

## Technical breakdown and Gemini integration

The app runs npm workspaces on Node.js 22 with `packages/shared`, `apps/server`, and `apps/web`. React 19, Zustand, and Tailwind v4 render the noticeboard HUD, pausable Field Guide on H, and Tab Village Mind Ledger. Three.js 0.188 draws the 2.5D diorama with cobblestone bump relief, 2048-pixel dynamic shadows, and raycast sight cones. A Web Audio sequencer shifts from 114 BPM stealth plucks to 148 BPM war drums and pocketwatch ticks, with short stingers on prop topples, barrel dives, dodges, and key pickups.

One circle-against-AABB and circle-against-circle depenetration solver blocks player, NPC, and Hunter clipping across walls, kiosks, racks, wells, bell stand, lantern poles, barrels, intact seals, unoccupied hideouts, and upright props. Sub-stepping keeps dodge-rolls and armour charges solid.

```mermaid
flowchart LR
  subgraph Client["Browser Client in apps/web"]
    Sim["60fps Simulation and MTV Collision"]
    Three["Three.js 2.5D Diorama and Aim Cone"]
    Audio["Web Audio Sequencer and 20 TTS WAVs"]
    Ledger["Tab Village Mind Ledger and Poster UI"]
    Sim --> Three
    Sim --> Audio
    Sim --> Ledger
  end
  subgraph Server["Cloud Run on gdp-event-kcojul"]
    MW["Burst Limit, Body Limit, HMAC Verify, LRU Quota"]
    Routes["seed-run, witness, gossip, poster-art, healthz"]
    Zod["clampStringFields, Zod v4, unslop Filter"]
    Reducer["Deterministic Belief Reducer"]
    MW --> Routes --> Zod --> Reducer
  end
  subgraph Models["Gemini Platform via @google/genai"]
    Helium["gemini-helium"]
    FlashLite["gemini-3.5-flash-lite"]
    PosterImg["gemini-3.1-flash-lite-image"]
    Nano["gemini-nano-banana-3 offline"]
    TTS["gemini-3.8-flash-tts offline"]
  end
  Client <-->|"Signed RunState JSON"| MW
  Routes --> Helium
  Routes --> FlashLite
  Routes --> PosterImg
  Nano -.->|"Pre-baked RGBA cutouts"| Three
  TTS -.->|"Pre-baked WAV voices"| Audio
```

Every runtime call uses `@google/genai` version 3.12.0 on the global endpoint with keyless Application Default Credentials. Zero deprecated SDKs or legacy models appear anywhere in the codebase.

| Task | Model | Execution | Guardrail |
| :--- | :--- | :--- | :--- |
| Run seed, village name, social graph, prop layout | `gemini-helium` | Live on title load | `ThinkingLevel.MINIMAL`, 8,000 ms timeout, procedural fallback |
| Witness interpretation and NPC gossip | `gemini-3.5-flash-lite` | Live async FIFO queue | 1,800 ms abort, `clampStringFields`, Zod v4, deterministic fallback |
| Live Wanted Poster woodcut portrait | `gemini-3.1-flash-lite-image` | Async on 3/3 morph | 6,000 ms timeout, fallback to `gemini-nano-banana-3` or baked frame |
| Style-anchored RGBA sprites and tiles | `gemini-nano-banana-3` | Offline bake script | 135 PNGs across 5 themes, zero temperature or seed flags |
| Villager, Hunter, and imp voice clips | `gemini-3.8-flash-tts` | Offline bake script | 20 WAVs with distinct voices and style metadata |

A strict prose filter strips emojis, markdown, stage directions, banned vocabulary, and contrast clichés from every spoken bark before it reaches the browser. The server clamps Guard first-witness conviction gains to +0.55, scales rival gossip by 0.45x when trust falls below 0.7, locks manifested myths for 12 seconds, and rejects malformed JSON via Zod strict objects.

## Stateless Cloud Run security and real-time engineering

Cloud Run runs a single non-root `node:22-slim` container binding `0.0.0.0` on port 8080 under the least-privilege service account `wanted-runner@gdp-event-kcojul.iam.gserviceaccount.com`. Zero API keys or tokens live in the browser bundle or Git repository.

Session state stays 100 percent stateless across Cloud Run instances through an `HMAC-SHA256` signed client envelope under 18 KB. The signing secret comes from Secret Manager as `wanted-run-hmac-secret`, and production refuses startup if unset. An LRU-bounded IP burst limiter capped at 60 requests per minute runs ahead of HMAC checks. New session creation caps at 12 per hour per IP, and each run enforces 35 text calls, 3 poster calls, and a 32 KB body cap. On the client, monotonic clock clamping prevents time inflation.

In headless verification across the build, 6 Vitest suites pass all 45 unit tests covering belief math, tie breakers, timeout fallback, HMAC tampering, 3-minute timer pause, solid collision, and mouse aiming. Automated Playwright end-to-end tests complete the full rumour-to-poster loop with zero console or page errors. Live Cloud Run verification hits `LIVE_GEMINI` inference around 967 ms for witness and gossip turns on `gemini-3.5-flash-lite` while returning HTTP 429 cleanly under burst traffic.

## How judges can test the live deployment

Open https://wanted-game-488422601256.us-central1.run.app in any private browser window. No login is required.

1. Click `? Field Guide` on the noticeboard or press H during play to view the objective, controls, aiming tips, and four transformations with the clock paused.
2. Click Play, move the mouse to sweep the ground aim cone, walk to the Bakery lantern, and press E. Watch the villager gasp with a concrete spoken bark and sound ring.
3. Topple a second prop, hold Shift while two villagers exchange whisper threads, and press Tab to open the Village Mind Ledger. Verify the green `LIVE_GEMINI` badge, model name, latency, raw sensory JSON, 6-node SVG belief graph, and causality chain.
4. Keep spreading rumours until 3/3 triggers the Wanted Poster slam, shatter the obsidian Ward Seal with left-click or Space, and dash across Ward II and Ward III. Four alternate theme tags also run at 0 percent traffic under the same service: `v2-edo-yokai`, `v3-gaslight`, `v4-atomic-57`, and `v5-masquerade`.
