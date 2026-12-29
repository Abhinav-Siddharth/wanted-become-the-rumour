import type { BeliefState, PowerType, ThemePack } from "@wanted/shared";
import { resolveThemeAssetUrl } from "../engine/types.js";

interface WantedPosterCanvasProps {
  theme: ThemePack;
  belief: BeliefState;
  villageName?: string;
  powerOverride?: PowerType;
  epithetOverride?: string;
  imageDataUrl?: string | null;
  imageLoading?: boolean;
  compact?: boolean;
}

const POWER_LABEL: Record<PowerType, string> = {
  FIRE_BREATH: "Fire Breath",
  FLIGHT: "Flight",
  ARMOUR: "Armour",
  INVISIBILITY: "Invisibility",
};

function getPowerColor(theme: ThemePack, power: PowerType): string {
  switch (power) {
    case "FIRE_BREATH":
      return theme.palette.fire;
    case "FLIGHT":
      return theme.palette.flight;
    case "ARMOUR":
      return theme.palette.armour;
    case "INVISIBILITY":
      return theme.palette.invisibility;
  }
}

function getLeadingPower(belief: BeliefState): {
  power: PowerType | null;
  count: number;
} {
  if (belief.activeTransformation) {
    return {
      power: belief.activeTransformation,
      count: belief.believerCounts[belief.activeTransformation],
    };
  }
  const order: PowerType[] = ["FIRE_BREATH", "FLIGHT", "ARMOUR", "INVISIBILITY"];
  let best: PowerType | null = null;
  let bestCount = 0;
  for (const p of order) {
    if (belief.believerCounts[p] > bestCount) {
      best = p;
      bestCount = belief.believerCounts[p];
    }
  }
  return { power: best, count: bestCount };
}

function PowerGlyphSvg({
  power,
  color,
  size = 14,
}: {
  power: PowerType;
  color: string;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {power === "FIRE_BREATH" && (
        <path
          d="M12 2 C15 7, 20 10, 19 16 C18 20, 15 22, 12 22 C9 22, 6 20, 5 16 C4 12, 8 8, 10 5 C10 8, 12 9, 12 2 Z"
          fill={color}
          stroke="#fff2c8"
          strokeWidth="0.9"
        />
      )}
      {power === "FLIGHT" && (
        <path
          d="M2 14 C6 8, 10 7, 12 12 C14 7, 18 8, 22 14 C18 14, 15 17, 12 19 C9 17, 6 14, 2 14 Z"
          fill={color}
          stroke="#e8f6fb"
          strokeWidth="0.9"
        />
      )}
      {power === "ARMOUR" && (
        <path
          d="M12 2 L20 6 V12 C20 17, 16 20, 12 22 C8 20, 4 17, 4 12 V6 Z"
          fill={color}
          stroke="#fff3d2"
          strokeWidth="0.9"
        />
      )}
      {power === "INVISIBILITY" && (
        <path
          d="M12 3 C7 3, 4 7, 4 13 V21 L8 18 L12 21 L16 18 L20 21 V13 C20 7, 17 3, 12 3 Z"
          fill={color}
          stroke="#f0e8ff"
          strokeWidth="0.9"
        />
      )}
    </svg>
  );
}

function PosterCrestSvg({
  power,
  accent,
  ink,
}: {
  power: PowerType | null;
  accent: string;
  ink: string;
}) {
  return (
    <svg viewBox="0 0 120 130" className="w-full h-full" aria-hidden="true">
      <g stroke={ink} strokeOpacity="0.14" strokeWidth="1">
        {Array.from({ length: 14 }).map((_, i) => (
          <line key={i} x1={0} y1={i * 10} x2={120} y2={i * 10 - 16} />
        ))}
      </g>
      {power === "FIRE_BREATH" && (
        <path
          d="M18 92 C12 66, 22 44, 34 32 C30 46, 38 48, 42 28 C48 16, 56 10, 60 6 C65 16, 72 20, 76 30 C82 24, 86 38, 86 42 C98 52, 106 72, 100 92 C88 78, 76 84, 60 72 C44 84, 32 78, 18 92Z"
          fill={accent}
          fillOpacity="0.88"
          stroke={ink}
          strokeWidth="2.4"
        />
      )}
      {power === "FLIGHT" && (
        <path
          d="M8 54 C24 30, 44 40, 60 56 C76 40, 96 30, 112 54 C96 58, 86 72, 76 80 C68 68, 64 68, 60 72 C56 68, 52 68, 44 80 C34 72, 24 58, 8 54Z"
          fill={accent}
          fillOpacity="0.78"
          stroke={ink}
          strokeWidth="2.4"
        />
      )}
      {power === "ARMOUR" && (
        <path
          d="M32 30 L60 18 L88 30 L84 82 L60 100 L36 82 Z"
          fill={accent}
          fillOpacity="0.8"
          stroke={ink}
          strokeWidth="3"
        />
      )}
      {power === "INVISIBILITY" && (
        <ellipse
          cx="60"
          cy="60"
          rx="34"
          ry="44"
          fill={accent}
          fillOpacity="0.42"
          stroke={ink}
          strokeWidth="2"
          strokeDasharray="6 4"
        />
      )}
      <path
        d="M42 40 L34 22 L48 34 M78 40 L86 22 L72 34"
        fill="none"
        stroke={ink}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <ellipse cx="60" cy="58" rx="21" ry="20" fill={ink} fillOpacity={power === "INVISIBILITY" ? "0.28" : "0.94"} />
      <path
        d="M36 108 C38 84, 48 76, 60 76 C72 76, 82 84, 84 108 Z"
        fill={ink}
        fillOpacity={power === "INVISIBILITY" ? "0.25" : "0.92"}
      />
      <circle cx="52" cy="57" r="3.4" fill={accent} />
      <circle cx="68" cy="57" r="3.4" fill={accent} />
    </svg>
  );
}

/**
 * 2-stage dynamic Wanted Poster:
 * - Stage 1 (0ms): instant ornate carved woodcut poster frame on dark-oak noticeboard.
 * - Stage 2 (async): /api/poster-art woodcut dissolves in via ink-burn animation.
 */
export function WantedPosterCanvas({
  theme,
  belief,
  villageName,
  powerOverride,
  epithetOverride,
  imageDataUrl,
  imageLoading = false,
  compact = false,
}: WantedPosterCanvasProps) {
  const leading = getLeadingPower(belief);
  const power = powerOverride ?? leading.power;
  const count = power ? belief.believerCounts[power] : 0;
  const accent = power ? getPowerColor(theme, power) : theme.palette.accent;
  const epithet =
    epithetOverride ||
    belief.latestPosterEpithet ||
    (power ? theme.protagonist.forms[power].name : theme.protagonist.baseName);

  const staticPosterFile = power
    ? `poster_${power.toLowerCase()}.png`
    : "poster_base.png";
  const staticPosterUrl = resolveThemeAssetUrl(theme.id, staticPosterFile);
  const isCracking = Boolean(belief.pendingTransformation);
  const isMedieval = theme.id === "v1-medieval";

  if (compact) {
    return (
      <div
        className={`parchment-panel rounded-sm p-1.5 w-[112px] select-none ${isCracking ? "animate-crack-pulse" : ""}`}
        data-testid="mini-poster"
      >
        <div className="flex items-center justify-between border-b border-[#2b2016]/50 pb-0.5 mb-1 px-0.5">
          <span className="font-display text-[8px] tracking-[0.2em] font-black text-[#1f1812]">
            WANTED
          </span>
          <span className="font-display text-[8px] font-bold" style={{ color: accent }}>
            {Math.min(3, count)}/3
          </span>
        </div>

        <div className="relative aspect-[3/4] w-full max-h-[104px] bg-[#e2cea3] border border-[#2b2016]/70 overflow-hidden mb-1">
          {staticPosterUrl ? (
            <img
              src={staticPosterUrl}
              alt={epithet}
              className="w-full h-full object-contain bg-[#dcc397]"
            />
          ) : (
            <PosterCrestSvg power={power} accent={accent} ink="#1f1812" />
          )}
          {imageDataUrl && (
            <img
              src={imageDataUrl}
              alt={epithet}
              className="absolute inset-0 w-full h-full object-cover animate-ink-burn"
            />
          )}
        </div>

        <div className="font-story text-[10px] leading-tight font-bold text-center text-[#1f1812] truncate">
          {epithet}
        </div>
        <div className="flex justify-center gap-1 mt-1">
          {[0, 1, 2].map((idx) => (
            <span
              key={idx}
              className="w-2 h-2 rounded-full border border-[#2b2016]"
              style={{
                backgroundColor: idx < count ? accent : "rgba(31, 24, 18, 0.14)",
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (!isMedieval) {
    return (
      <div
        className="animate-poster-slam relative select-none"
        data-testid="poster-cinematic-card"
      >
        <div
          className="absolute -inset-6 rounded-sm blur-2xl opacity-65 pointer-events-none"
          style={{
            background: `radial-gradient(circle, ${accent} 0%, rgba(22,28,40,0) 70%)`,
          }}
        />
        <div className="parchment-panel rounded-sm p-3.5 w-[356px] max-w-[90vw] relative border-[3px] border-[#1f1812]">
          <div className="text-center border-b-2 border-[#2b2016] pb-1.5 mb-2">
            <div className="font-display text-[34px] tracking-[0.26em] font-black text-[#1f1812] leading-none">
              WANTED
            </div>
            <div className="font-story text-xs tracking-widest uppercase mt-0.5 text-[#4a3520]">
              By Decree of {villageName ?? theme.settingName}
            </div>
          </div>
          <div className="relative w-full aspect-[3/4] max-h-[395px] border-2 border-[#2b2016] bg-[#dcc499] overflow-hidden shadow-inner">
            {staticPosterUrl ? (
              <img src={staticPosterUrl} alt={epithet} className="w-full h-full object-contain" />
            ) : (
              <PosterCrestSvg power={power} accent={accent} ink="#1f1812" />
            )}
            {imageDataUrl && (
              <img
                src={imageDataUrl}
                alt={`${epithet} woodcut`}
                className="absolute inset-0 w-full h-full object-cover animate-ink-burn"
              />
            )}
            {imageLoading && !imageDataUrl && (
              <div className="absolute bottom-2 left-6 right-6 text-center bg-[#1f1812]/85 text-[#f2e5ce] text-[10px] font-display tracking-[0.22em] py-1 px-2 border border-[#e89b3c]/50">
                CARVING LIVE WOODCUT
              </div>
            )}
          </div>
          <div className="text-center border-t-2 border-[#2b2016] pt-2 mt-2">
            <div className="font-display text-xl font-black leading-tight text-[#1f1812]">
              {epithet}
            </div>
            {power && (
              <div
                className="font-display text-[11px] tracking-[0.2em] uppercase font-black mt-1"
                style={{ color: accent }}
              >
                {POWER_LABEL[power]} · {theme.protagonist.forms[power].verb}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Flagship v1-medieval ref-1 rustic noticeboard + lantern + wax seal + swirling golden spirit ribbons
  const activePower: PowerType = power ?? "FIRE_BREATH";
  return (
    <div
      className="animate-poster-slam relative select-none flex flex-col items-center"
      data-testid="poster-cinematic-card"
    >
      {/* Swirling golden dragon/elemental ribbon SVGs arcing out to the right (ref-1) */}
      <svg
        viewBox="0 0 640 420"
        className="pointer-events-none absolute -left-24 -right-60 top-1/2 -translate-y-1/2 w-[780px] h-[510px] max-w-none opacity-90"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="spirit-ribbon" x1="0%" y1="60%" x2="100%" y2="20%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.92" />
            <stop offset="55%" stopColor="#ffd878" stopOpacity="0.72" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <path
          d="M270 250 C350 230, 390 120, 490 95 C555 78, 595 110, 620 155"
          fill="none"
          stroke="url(#spirit-ribbon)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M265 268 C345 310, 425 270, 495 190 C540 140, 580 145, 610 185"
          fill="none"
          stroke="url(#spirit-ribbon)"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M275 235 C340 175, 420 195, 470 275 C500 322, 545 315, 590 275"
          fill="none"
          stroke="#ffd46e"
          strokeOpacity="0.45"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx="486" cy="98" r="5" fill="#fff2c4" />
        <circle cx="442" cy="148" r="3.5" fill={accent} />
        <circle cx="520" cy="242" r="4" fill="#ffe188" />
      </svg>

      {/* Dark-timber noticeboard frame */}
      <div className="relative oak-noticeboard p-3.5 rounded-sm">
        {/* Wrought-iron corner nails */}
        <span className="absolute top-2.5 left-2.5 w-2.5 h-2.5 rounded-full bg-[#9b8f80] border border-[#140c07]" />
        <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-[#9b8f80] border border-[#140c07]" />
        <span className="absolute bottom-2.5 left-2.5 w-2.5 h-2.5 rounded-full bg-[#9b8f80] border border-[#140c07]" />
        <span className="absolute bottom-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-[#9b8f80] border border-[#140c07]" />

        {/* Hanging glowing brass lantern on left corner (ref-1) */}
        <div className="absolute -left-11 -top-2 z-30 pointer-events-none animate-lantern-sway">
          <svg viewBox="0 0 60 92" className="w-14 h-[84px] drop-shadow-[0_8px_14px_rgba(0,0,0,0.68)]" aria-hidden="true">
            <circle cx="30" cy="54" r="28" fill="#e89b3c" fillOpacity="0.32" />
            <path d="M30 0 V14" stroke="#221912" strokeWidth="3.5" />
            <path d="M15 26 L30 15 L45 26 Z" fill="#2b2016" stroke="#d4a652" strokeWidth="1.6" />
            <rect x="17" y="26" width="26" height="38" rx="4" fill="#f3a943" stroke="#22160d" strokeWidth="2.5" />
            <rect x="21" y="30" width="18" height="30" rx="3" fill="#fff0c6" fillOpacity="0.82" />
            <path d="M30 37 C35 44, 36 51, 30 57 C24 51, 25 44, 30 37 Z" fill="#e86428" />
            <path d="M14 64 H46 L40 72 H20 Z" fill="#261b12" stroke="#c89a45" strokeWidth="1.5" />
          </svg>
        </div>

        {/* Scorched deckle-edge parchment broadsheet */}
        <div className="scorched-parchment deckle-edge p-3.5 w-[346px] max-w-[86vw] relative">
          <div className="text-center border-b-2 border-[#352315]/80 pb-1 mb-2">
            <div className="font-display text-[36px] tracking-[0.22em] font-black text-[#26140c] leading-none">
              WANTED
            </div>
            <div className="font-story text-[11px] tracking-[0.22em] uppercase mt-0.5 text-[#5a371b]">
              By Decree of {villageName ?? theme.settingName}
            </div>
          </div>

          <div className="relative w-full aspect-[3/4] max-h-[372px] border-2 border-[#2d1c10] bg-[#dcc499] overflow-hidden shadow-inner">
            {staticPosterUrl ? (
              <img src={staticPosterUrl} alt={epithet} className="w-full h-full object-contain" />
            ) : (
              <PosterCrestSvg power={power} accent={accent} ink="#1f1812" />
            )}
            {imageDataUrl && (
              <img
                src={imageDataUrl}
                alt={`${epithet} woodcut`}
                className="absolute inset-0 w-full h-full object-cover animate-ink-burn"
              />
            )}
            {imageLoading && !imageDataUrl && (
              <div className="absolute bottom-2 left-6 right-6 text-center bg-[#1f1812]/85 text-[#f2e5ce] text-[10px] font-display tracking-[0.22em] py-1 px-2 border border-[#e89b3c]/50">
                CARVING LIVE WOODCUT
              </div>
            )}
          </div>

          <div className="text-center pt-1.5">
            <div className="font-display text-lg font-black leading-tight text-[#24140c]">
              {epithet}
            </div>
          </div>
        </div>

        {/* Red wax dragon seal + crimson ribbon tails anchored bottom-right (ref-1) */}
        <div className="absolute -right-6 -bottom-7 z-30 pointer-events-none">
          <svg viewBox="0 0 92 110" className="w-[78px] h-[94px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]" aria-hidden="true">
            <path d="M32 58 L18 106 L34 94 L44 108 L48 58 Z" fill="#8f1e18" stroke="#420c09" strokeWidth="2" />
            <path d="M58 58 L74 104 L58 93 L48 106 L46 58 Z" fill="#a8261e" stroke="#420c09" strokeWidth="2" />
            <circle cx="46" cy="40" r="30" fill="#9c2119" stroke="#4b0d09" strokeWidth="2.6" />
            <circle cx="46" cy="40" r="22" fill="#b82c21" stroke="#6d140f" strokeWidth="2" />
            <path
              d="M34 34 C32 25, 38 22, 44 29 C48 21, 58 23, 57 34 C60 41, 55 50, 46 51 C37 50, 32 42, 34 34 Z"
              fill="#7f1812"
              stroke="#f2c4b4"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
          </svg>
        </div>
      </div>

      {/* Ornate bottom serif banner matching ref-1: 3 elemental glyphs + Power Title */}
      <div className="mt-5 text-center relative z-20">
        <div className="flex items-center justify-center gap-2 mb-1">
          {[0, 1, 2].map((i) => (
            <PowerGlyphSvg key={i} power={activePower} color={accent} size={20} />
          ))}
        </div>
        <div className="flex items-center justify-center gap-3">
          <span className="h-[2px] w-14 bg-gradient-to-r from-transparent to-[#f3c464]" />
          <span className="font-story italic text-3xl font-bold tracking-wide text-[#fff2d2] drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]">
            {POWER_LABEL[activePower]}
          </span>
          <span className="h-[2px] w-14 bg-gradient-to-l from-transparent to-[#f3c464]" />
        </div>
      </div>
    </div>
  );
}
