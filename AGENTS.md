# AGENTS.md — WANTED Engineering & Context Constitution

## 1. RPI + Context Paging Protocol (`pi`-Style Virtual Memory)
- **Filesystem is Primary Memory:** Never rely on long chat history. Ground every session in `research.md` (verified constraints), `plan.md` (locked architecture & task gates), `progress.md` (compaction state), and `rfp-matrix.md` (compliance & 5-variant scorecard).
- **Stay Out of the Dumb Zone (<40% Context):** Keep the coordinator thread lean. Delegate heavy file exploration, asset generation, shader iteration, and Cloud Run CLI validation to scoped subagents (`invoke_subagent` or `run_workflow`). Subagents load only the single skill/reference file required for their task and return a `<25-line` summary with file paths and verification proof.
- **Compaction Checkpoint Rule:** At the end of every phase in `plan.md` (or before `/compact`), update `progress.md` (`Completed`, `In Progress`, `Pending`, `Todo`, and `Key Discoveries`).

## 2. Hard Anti-Slop Rules (`unslop` — Code, Docs, UI & NPC Prompts)
1. **Zero Contrast Clichés:** NEVER write `"not X, it's Y"`, `"not just X, but Y"`, `"more than just X"`, or `"less about X, more about Y"` in `README.md`, UI copy, commit messages, or Gemini system prompts.
2. **Banned AI Vocabulary:** Never emit `delve`, `tapestry`, `testament`, `symphony`, `ethereal`, `visceral`, `arcane`, `newfound`, `pivotal`, `crucial`, `seamless`, `landscape`, or `elevate`.
3. **NPC Dialogue Discipline:** Every `spokenBark` returned by Gemini must read like a startled villager speaking aloud (`<= 12 words`, concrete nouns: `tallow`, `soot`, `flour`, `sparks`, `feathers`, `iron`; zero emojis, zero markdown, zero stage directions).
4. **UI Visual Discipline:** Zero generic SaaS dark cards, neon purple/cyan gradients, Inter/Roboto defaults, or emoji-heavy badges. Use warm parchment, woodcut borders, serif display type, and candle-amber (`#E89B3C`) on soot-slate (`#161311`).

## 3. Non-Negotiable Technical & Gemini Guardrails
- **SDK & Models:** Use ONLY `@google/genai` (`>=3.8.0`). NEVER import `@google/generative-ai` or `@google-cloud/vertexai`. NEVER call deprecated models (`gemini-1.5-*`, `gemini-2.0-*`, `gemini-2.5-*`, `imagen-3.0*`).
- **Approved Model Map:**
  - Real-time witness & gossip (`<600ms` p50): `gemini-3.5-flash-lite` (or `gemini-helium`).
  - Run-start village & social graph seed: `gemini-helium`.
  - Offline style-anchor & RGBA sprite cutouts: `gemini-nano-banana-3` (`location="global"` + ADC `enterprise: true` ONLY; never pass `temperature`/`top_p`/`seed`, never use Express Mode API keys).
  - Live async Wanted Poster woodcuts: `gemini-3.1-flash-lite-image` (or `gemini-nano-banana-3` `1K` async).
- **Emergence Invariant:** Never hardcode `propId -> powerType`. Always pass raw physical `sensoryEvidence` + `witnessClarity` + `npcPersona` to Gemini and parse structured JSON at the boundary with `Zod` + deterministic fallback on timeout (`>1,800ms`).
- **Cloud Run Contract:** Single container binding `0.0.0.0` and `Number(process.env.PORT || 8080)`. Keep server 100% stateless across instances via `HMAC-SHA256` signed client `RunState`. Zero API keys or secrets in `apps/web`.
- **`gcloud` CLI Rule:** Load `/home/abhi_pop/.agents/skills/gcloud/SKILL.md` and validate leaf subcommands with `gcloud help <subcommand>` before proposing or executing any `gcloud` command.

## 4. On-Demand Skill Routing (Page In Only When Needed)
| Phase / Trigger | Workspace or Global Skill to Load |
| :--- | :--- |
| Pre-code boundary & schema design | `.agents/skills/architect/SKILL.md`, `.agents/skills/principle-type-system-discipline/SKILL.md` |
| Building Phase 1 core slice fast | `.agents/skills/cook-mode/SKILL.md`, `.agents/skills/typescript-best-practices/SKILL.md` |
| Gemini SDK & Nano Banana art | `/home/abhi_pop/.agents/skills/gemini-api/SKILL.md` |
| 2.5D lighting, camera & juice pass | `.agents/skills/game-glossary/SKILL.md`, `.agents/skills/aura-check/SKILL.md` |
| Prose, prompt & UI copy cleanup | `.agents/skills/unslop/SKILL.md` |
| 5-Theme/Setup parallel bake-off | `.agents/skills/arena/SKILL.md`, `.agents/skills/super-overload/SKILL.md`, `.agents/skills/good-cop-bad-cop/SKILL.md` |
| Playtest bug triage & verification | `.agents/skills/narrate-it/SKILL.md`, `.agents/skills/interrogate/SKILL.md`, `.agents/skills/principle-prove-it-works/SKILL.md` |
| Cloud Run build, auth & deploy | `/home/abhi_pop/.agents/skills/cloud-run-basics/SKILL.md`, `/home/abhi_pop/.agents/skills/google-cicd-deploy/SKILL.md`, `/home/abhi_pop/.agents/skills/google-cloud-recipe-auth/SKILL.md` |

## 5. Explicit Done-Check Gate
Never mark a task `Completed` in `progress.md` based on `tsc` alone. Every phase requires: (1) passing unit/schema tests, (2) a live browser or headless Playwright run exercising the real loop, (3) `0` secret matches in `apps/web/dist`, and (4) an `aura-check` + `unslop` pass on visible UI and barks.
