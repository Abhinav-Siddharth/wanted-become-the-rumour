import type { ProceduralVillageSeed, ThemePack } from "@wanted/shared";
import {
  resolveThemeAssetUrl,
  type DifficultyId,
  type NightLevel,
} from "../engine/types.js";

interface TitleOverlayProps {
  theme: ThemePack;
  seed: ProceduralVillageSeed | null;
  seeding: boolean;
  difficulty: DifficultyId;
  level: NightLevel;
  onSelectDifficulty: (difficulty: DifficultyId) => void;
  onSelectLevel: (level: NightLevel) => void;
  onOpenGuide: () => void;
  onPlay: () => void;
}

const WARD_META: Record<NightLevel, { short: string; title: string; bonus: string }> = {
  1: { short: "Ward I · Bakery", title: "The Bakery Spark", bonus: "Startle 2 villagers & breach the ward" },
  2: { short: "Ward II · Canal", title: "The Sceptic's Watch", bonus: "Answer a doubt ([Shift]) or pivot to 2 myths" },
  3: { short: "Ward III · Citadel", title: "Blood Moon", bonus: "Shatter the seals & breach the Citadel gate" },
};

const DIFF_META: Record<DifficultyId, { label: string; clock: string; note: string }> = {
  storybook: { label: "Storybook", clock: "4:00", note: "Easy · 4 hearts · relaxed patrol" },
  hunted: { label: "Hunted", clock: "3:00", note: "Standard · 3 hearts · Hunter pack" },
  witch_hunt: { label: "Witch Hunt", clock: "2:30", note: "Hard · 2 hearts · 4 Hunters in Ward III" },
  nightmare: { label: "Nightmare", clock: "2:00", note: "Brutal · 2 hearts · 4-Hunter relentless pack" },
};

const DIFF_ORDER: DifficultyId[] = ["storybook", "hunted", "witch_hunt", "nightmare"];

function HangingLanternSvg({ accent }: { accent: string }) {
  return (
    <svg
      viewBox="0 0 56 88"
      className="w-12 h-[74px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] animate-lantern-sway"
      aria-hidden="true"
    >
      <circle cx="28" cy="52" r="24" fill={accent} fillOpacity="0.24" />
      <path d="M28 0 V14" stroke="#221912" strokeWidth="3.5" />
      <circle cx="28" cy="14" r="4" fill="none" stroke="#c89a45" strokeWidth="2.5" />
      <path d="M14 26 L28 16 L42 26 Z" fill="#2b2016" stroke="#c89a45" strokeWidth="1.5" />
      <rect x="16" y="26" width="24" height="36" rx="4" fill={accent} stroke="#23170e" strokeWidth="2.5" />
      <rect x="20" y="30" width="16" height="28" rx="3" fill="#ffefc2" fillOpacity="0.78" />
      <path d="M28 36 C32 42, 33 49, 28 54 C23 49, 24 42, 28 36 Z" fill="#e86428" />
      <path d="M28 42 C30 46, 30 50, 28 52 C26 50, 26 46, 28 42 Z" fill="#fff7d8" />
      <path d="M16 38 H40 M16 50 H40 M28 26 V62" stroke="#2b1e14" strokeWidth="1.5" strokeOpacity="0.65" />
      <path d="M13 62 H43 L38 70 H18 Z" fill="#261b12" stroke="#b5873c" strokeWidth="1.4" />
    </svg>
  );
}

function WaxDragonSealSvg() {
  return (
    <svg
      viewBox="0 0 88 108"
      className="w-[74px] h-[90px] drop-shadow-[0_6px_10px_rgba(0,0,0,0.58)]"
      aria-hidden="true"
    >
      {/* Crimson ribbon tails */}
      <path d="M30 56 L18 102 L32 91 L42 104 L46 58 Z" fill="#8f1e18" stroke="#420c09" strokeWidth="2" />
      <path d="M56 56 L70 100 L56 90 L46 103 L44 58 Z" fill="#a8261e" stroke="#420c09" strokeWidth="2" />
      {/* Scalloped red wax seal disc */}
      <circle cx="44" cy="40" r="29" fill="#9c2119" stroke="#4b0d09" strokeWidth="2.6" />
      <circle cx="44" cy="40" r="22" fill="#b82c21" stroke="#6d140f" strokeWidth="2" />
      {/* Embossed horned crest */}
      <path
        d="M32 34 C30 25, 36 22, 42 29 C46 21, 56 23, 55 34 C58 41, 53 50, 44 51 C35 50, 30 42, 32 34 Z"
        fill="#7f1812"
        stroke="#f2c4b4"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      <path d="M36 42 Q44 48 52 40" stroke="#e48a78" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function TitleOverlay({
  theme,
  seed,
  seeding,
  difficulty,
  level,
  onSelectDifficulty,
  onSelectLevel,
  onOpenGuide,
  onPlay,
}: TitleOverlayProps) {
  const heroUrl = resolveThemeAssetUrl(theme.id, "protagonist_base.png");
  const isMedieval = theme.id === "v1-medieval";
  const wardInfo = WARD_META[level];
  const diffInfo = DIFF_META[difficulty];

  if (!isMedieval) {
    return (
      <div
        className="absolute inset-0 z-40 flex items-center justify-center p-6"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(22,28,40,0.22) 0%, rgba(11,14,22,0.72) 100%)",
        }}
      >
        <div className="parchment-panel max-w-lg w-full px-8 pt-7 pb-7 rounded-sm text-center relative">
          <span className="absolute top-3 left-3 w-2.5 h-2.5 rounded-full bg-[#2b2016]" />
          <span className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full bg-[#2b2016]" />
          <span className="absolute bottom-3 left-3 w-2.5 h-2.5 rounded-full bg-[#2b2016]" />
          <span className="absolute bottom-3 right-3 w-2.5 h-2.5 rounded-full bg-[#2b2016]" />

          {heroUrl && (
            <div className="mx-auto -mt-1 mb-2 w-20 h-20 rounded-full border-2 border-[#2b2016] bg-[#1c2230] flex items-center justify-center shadow-lg overflow-hidden">
              <img
                src={heroUrl}
                alt={theme.protagonist.baseName}
                className="w-[74px] h-[74px] object-contain"
              />
            </div>
          )}

          <div className="inline-block border-y border-[#2b2016]/60 px-4 py-0.5 mb-3 font-display text-[11px] tracking-[0.28em] uppercase font-bold text-[#5a3b20]">
            {seed?.villageName ?? theme.settingName} Broadsheet
          </div>

          <h1 className="font-display text-5xl sm:text-6xl font-black tracking-[0.14em] text-[#1f1812] leading-none">
            WANTED
          </h1>
          <div className="font-story italic text-xl text-[#4a3420] mt-1.5">
            Become the Rumour
          </div>

          <div className="my-4 border-t border-b border-[#2b2016]/35 py-3.5 space-y-1.5">
            <p className="font-story text-lg leading-snug text-[#1f1812]">
              Dawn breaks in {diffInfo.clock}. Three villagers decide what you become.
            </p>
            <p className="font-body text-xs text-[#4a3420]">
              {wardInfo.short} ({wardInfo.title}) · {level === 1 ? "Full 3-Ward escape gauntlet" : `Bonus: ${wardInfo.bonus}`}
            </p>
          </div>

          <div className="flex flex-col items-center gap-2 mb-4">
            <div className="flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Select Ward">
              {([1, 2, 3] as NightLevel[]).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onSelectLevel(n)}
                  className={`cursor-pointer px-2.5 py-1 rounded-sm font-display text-[10px] tracking-[0.12em] uppercase font-bold border transition ${
                    level === n
                      ? "bg-[#2a1b11] text-[#ffe19c] border-[#c8963e] shadow-sm"
                      : "bg-[#e8d5ae]/70 text-[#4a321d] border-[#6b4c2e]/50 hover:bg-[#dec593]"
                  }`}
                >
                  {WARD_META[n].short}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Select Difficulty">
              {DIFF_ORDER.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDifficulty(d)}
                  className={`cursor-pointer px-2 py-0.5 rounded-sm font-display text-[9px] tracking-[0.12em] uppercase font-bold border transition ${
                    difficulty === d
                      ? "bg-[#7f2618] text-[#fff1d4] border-[#3d1009]"
                      : "bg-[#e8d5ae]/60 text-[#543a22] border-[#6b4c2e]/40 hover:bg-[#dec593]"
                  }`}
                >
                  {DIFF_META[d].label} ({DIFF_META[d].clock})
                </button>
              ))}
            </div>
            <div className="font-body text-[11px] text-[#543920]">{diffInfo.note}</div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-2 mb-5 text-xs text-[#3b2919]">
            <span className="inline-flex items-center gap-1">
              <kbd className="keycap">WASD</kbd> Scamper
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="keycap">E</kbd> Topple
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="keycap">C / R-Click</kbd> Roll
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="keycap">Q / Space</kbd> Squeak
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="keycap">Shift</kbd> Eavesdrop
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="keycap">Tab</kbd> Ledger
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onPlay}
              data-testid="play-button"
              className="cursor-pointer font-display text-base font-black tracking-[0.22em] uppercase px-9 py-3 rounded-sm border-2 border-[#1f1812] shadow-md transition-transform active:scale-95 hover:-translate-y-0.5"
              style={{
                backgroundColor: theme.palette.accent,
                color: "#1a120a",
              }}
            >
              {seeding ? "Inking Village..." : "Play"}
            </button>
            <button
              type="button"
              onClick={onOpenGuide}
              data-testid="title-guide-btn"
              className="cursor-pointer font-display text-xs font-bold tracking-[0.16em] uppercase px-4 py-3 rounded-sm border-2 border-[#2b2016] bg-[#d8c196] text-[#1f1812] hover:brightness-105"
            >
              ? Guide
            </button>
          </div>

          {seed && (
            <div className="mt-4 font-display text-[10px] tracking-[0.18em] uppercase text-[#5c4329]">
              Omen: {seed.omenAtmosphericModifier.replace(/_/g, " ")} · Patrol:{" "}
              {seed.hunterPatrolPreset.replace(/_/g, " ")}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center p-6"
      style={{
        background:
          "radial-gradient(ellipse at 50% 44%, rgba(16,22,34,0.06) 0%, rgba(10,14,24,0.52) 100%)",
      }}
    >
      {/* Hanging Noticeboard Assembly (ref-1 + ref-4) */}
      <div className="relative max-w-[540px] w-full">
        {/* Top carved dark-oak crossbeam */}
        <div className="mx-auto w-[108%] -ml-[4%] h-6 rounded-[3px] oak-noticeboard relative z-20 flex items-center justify-between px-4 border-b-4 border-[#180d07]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#7f7467] border border-[#1a110a]" />
          <span className="w-2.5 h-2.5 rounded-full bg-[#7f7467] border border-[#1a110a]" />
        </div>

        {/* Hanging glowing brass lantern on top-left beam */}
        <div className="absolute -left-9 top-3 z-30 pointer-events-none hidden sm:block">
          <HangingLanternSvg accent={theme.palette.accent} />
        </div>

        {/* Dark-oak backing board */}
        <div className="oak-noticeboard -mt-1 p-3.5 sm:p-4 rounded-b-md relative">
          {/* Wrought-iron corner bolts */}
          <span className="absolute top-3 left-3 w-2.5 h-2.5 rounded-full bg-[#8f8374] border border-[#1a110a]" />
          <span className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full bg-[#8f8374] border border-[#1a110a]" />
          <span className="absolute bottom-3 left-3 w-2.5 h-2.5 rounded-full bg-[#8f8374] border border-[#1a110a]" />
          <span className="absolute bottom-3 right-3 w-2.5 h-2.5 rounded-full bg-[#8f8374] border border-[#1a110a]" />

          {/* Scorched deckle-edge parchment broadsheet */}
          <div className="scorched-parchment deckle-edge px-7 pt-6 pb-7 text-center relative">
            {/* Iron nails pinning parchment */}
            <span className="absolute top-3 left-4 w-2 h-2 rounded-full bg-[#2b1e14]" />
            <span className="absolute top-3 right-4 w-2 h-2 rounded-full bg-[#2b1e14]" />

            {/* Golden dragon-smoke crest framing the soot-imp medallion */}
            <div className="relative mx-auto w-44 h-24 flex items-center justify-center mb-1">
              <svg viewBox="0 0 220 110" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                <path
                  d="M18 78 C34 26, 74 14, 110 24 C146 14, 186 26, 202 78"
                  fill="none"
                  stroke="#e09c38"
                  strokeOpacity="0.45"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d="M34 86 C48 44, 78 30, 110 38 C142 30, 172 44, 186 86"
                  fill="none"
                  stroke="#b64822"
                  strokeOpacity="0.34"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx="52" cy="30" r="2.2" fill="#e89b3c" />
                <circle cx="168" cy="28" r="2.5" fill="#e86428" />
                <circle cx="38" cy="54" r="1.8" fill="#d9942c" />
                <circle cx="182" cy="52" r="2" fill="#e89b3c" />
              </svg>
              {heroUrl && (
                <div className="relative w-20 h-20 rounded-full border-[3px] border-[#b88432] bg-[#161b26] flex items-center justify-center shadow-[0_0_22px_rgba(232,155,60,0.48)] overflow-hidden">
                  <img
                    src={heroUrl}
                    alt={theme.protagonist.baseName}
                    className="w-[74px] h-[74px] object-contain"
                  />
                </div>
              )}
            </div>

            <div className="inline-block border-y border-[#352315]/55 px-4 py-0.5 mb-2 font-display text-[11px] tracking-[0.28em] uppercase font-bold text-[#5a3519]">
              {seed?.villageName ?? theme.settingName} Decree
            </div>

            <h1 className="font-display text-5xl sm:text-6xl font-black tracking-[0.14em] text-[#26140c] leading-none drop-shadow-[0_1px_0_rgba(255,244,208,0.65)]">
              WANTED
            </h1>
            <div className="font-story italic text-xl text-[#4e311a] mt-1">
              Become the Rumour
            </div>

            <div className="my-3.5 border-t border-b border-[#352315]/35 py-2.5 space-y-1">
              <p className="font-story text-lg leading-snug text-[#1f1610]">
                Dawn breaks in {diffInfo.clock}. Three villagers decide what you become.
              </p>
              <p className="font-body text-xs text-[#4e341e]">
                {wardInfo.short} ({wardInfo.title}) ·{" "}
                {level === 1 ? "Full 3-Ward escape gauntlet" : `Bonus: ${wardInfo.bonus}`}
              </p>
            </div>

            {/* Compact Ward & Difficulty Selectors */}
            <div className="flex flex-col items-center gap-2 mb-4">
              <div className="flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Select Ward">
                {([1, 2, 3] as NightLevel[]).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onSelectLevel(n)}
                    className={`cursor-pointer px-2.5 py-1 rounded-sm font-display text-[10px] tracking-[0.12em] uppercase font-bold border transition ${
                      level === n
                        ? "bg-[#2a1b11] text-[#ffe19c] border-[#c8963e] shadow-sm"
                        : "bg-[#e8d5ae]/70 text-[#4a321d] border-[#6b4c2e]/50 hover:bg-[#dec593]"
                    }`}
                  >
                    {WARD_META[n].short}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Select Difficulty">
                {DIFF_ORDER.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onSelectDifficulty(d)}
                    className={`cursor-pointer px-2 py-0.5 rounded-sm font-display text-[9px] tracking-[0.11em] uppercase font-bold border transition ${
                      difficulty === d
                        ? "bg-[#7f2618] text-[#fff1d4] border-[#3d1009]"
                        : "bg-[#e8d5ae]/60 text-[#543a22] border-[#6b4c2e]/40 hover:bg-[#dec593]"
                    }`}
                  >
                    {DIFF_META[d].label} ({DIFF_META[d].clock})
                  </button>
                ))}
              </div>
              <div className="font-body text-[11px] text-[#543920]">{diffInfo.note}</div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 mb-5 text-xs text-[#3a2515]">
              <span className="inline-flex items-center gap-1">
                <kbd className="keycap">WASD</kbd> Scamper
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="keycap">E</kbd> Topple
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="keycap">C / R-Click</kbd> Roll
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="keycap">Q / Space</kbd> Squeak
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="keycap">Shift</kbd> Eavesdrop
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="keycap">Tab</kbd> Ledger
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onPlay}
                data-testid="play-button"
                className="gold-emboss-btn cursor-pointer font-display text-base font-black tracking-[0.26em] uppercase px-10 py-3 rounded-sm transition-transform active:scale-95 hover:-translate-y-0.5"
              >
                {seeding ? "Inking Village..." : "Play"}
              </button>
              <button
                type="button"
                onClick={onOpenGuide}
                data-testid="title-guide-btn"
                className="cursor-pointer font-display text-xs font-bold tracking-[0.16em] uppercase px-4 py-3 rounded-sm border-2 border-[#352315] bg-[#2a1b11] text-[#ffe19c] hover:brightness-110 transition"
              >
                ? Field Guide
              </button>
            </div>

            {seed && (
              <div className="mt-4 font-display text-[10px] tracking-[0.18em] uppercase text-[#5c3e24]">
                Omen: {seed.omenAtmosphericModifier.replace(/_/g, " ")} · Patrol:{" "}
                {seed.hunterPatrolPreset.replace(/_/g, " ")}
              </div>
            )}
          </div>

          {/* Red wax dragon seal + crimson ribbon tails anchored bottom-right */}
          <div className="absolute -right-5 -bottom-7 z-30 pointer-events-none">
            <WaxDragonSealSvg />
          </div>
        </div>
      </div>
    </div>
  );
}
