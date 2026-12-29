import {
  NPC_IDS,
  type BeliefState,
  type PowerType,
  type ProceduralVillageSeed,
  type ThemePack,
} from "@wanted/shared";
import type { SceneId, WorldSnapshot } from "../engine/types.js";
import { WantedPosterCanvas } from "../poster/WantedPosterCanvas.js";

const WARD_ROMAN: Record<SceneId, string> = {
  1: "I",
  2: "II",
  3: "III",
};

interface HudProps {
  theme: ThemePack;
  seed: ProceduralVillageSeed | null;
  belief: BeliefState;
  snapshot: WorldSnapshot | null;
  clockRemainingMs: number;
  muted: boolean;
  drawerOpen: boolean;
  guideOpen: boolean;
  aimGuideEnabled: boolean;
  posterImageUrl: string | null;
  onToggleDrawer: () => void;
  onToggleGuide: () => void;
  onToggleAimGuide: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onTriggerAbility: () => void;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min < 10 ? "0" : ""}${min}:${sec < 10 ? "0" : ""}${sec}`;
}

function compassDirection(dx: number, dy: number): string {
  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  if (deg >= 337.5 || deg < 22.5) return "→ E";
  if (deg < 67.5) return "↘ SE";
  if (deg < 112.5) return "↓ S";
  if (deg < 157.5) return "↙ SW";
  if (deg < 202.5) return "← W";
  if (deg < 247.5) return "↖ NW";
  if (deg < 292.5) return "↑ N";
  return "↗ NE";
}

function getFormVerb(theme: ThemePack, power: PowerType | null): string {
  if (!power) return "Squeak";
  return theme.protagonist.forms[power].verb;
}

function getPowerLabel(power: PowerType): string {
  switch (power) {
    case "FIRE_BREATH":
      return "Fire breath";
    case "FLIGHT":
      return "Flight";
    case "ARMOUR":
      return "Armour";
    case "INVISIBILITY":
      return "Invisibility";
  }
}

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

function getLeadingMyth(belief: BeliefState): { power: PowerType; count: number } {
  if (belief.activeTransformation) {
    return {
      power: belief.activeTransformation,
      count: belief.believerCounts[belief.activeTransformation],
    };
  }
  const order: PowerType[] = ["FIRE_BREATH", "FLIGHT", "ARMOUR", "INVISIBILITY"];
  let best: PowerType = "FIRE_BREATH";
  let bestCount = belief.believerCounts.FIRE_BREATH;
  for (const p of order) {
    if (belief.believerCounts[p] > bestCount) {
      best = p;
      bestCount = belief.believerCounts[p];
    }
  }
  return { power: best, count: bestCount };
}

function PowerEmblemSvg({
  power,
  color,
  size = 24,
}: {
  power: PowerType;
  color: string;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      {power === "FIRE_BREATH" && (
        <path
          d="M14 2 C18 8, 24 12, 22 19 C21 24, 17 26, 14 26 C10 26, 6 24, 6 19 C5 14, 9 9, 12 6 C11 10, 14 11, 14 2 Z"
          fill={color}
          stroke="#fff0c0"
          strokeWidth="1.2"
        />
      )}
      {power === "FLIGHT" && (
        <path
          d="M2 16 C6 9, 11 8, 14 14 C17 8, 22 9, 26 16 C21 16, 18 20, 14 23 C10 20, 7 16, 2 16 Z"
          fill={color}
          stroke="#e6f7fc"
          strokeWidth="1.2"
        />
      )}
      {power === "ARMOUR" && (
        <path
          d="M14 2 L24 7 V14 C24 20, 19 24, 14 26 C9 24, 4 20, 4 14 V7 Z"
          fill={color}
          stroke="#fff4d6"
          strokeWidth="1.2"
        />
      )}
      {power === "INVISIBILITY" && (
        <path
          d="M14 3 C8 3, 5 8, 5 15 V25 L9.5 21.5 L14 25 L18.5 21.5 L23 25 V15 C23 8, 20 3, 14 3 Z"
          fill={color}
          stroke="#f0e8ff"
          strokeWidth="1.2"
        />
      )}
    </svg>
  );
}

function HeartIconSvg({ filled }: { filled: boolean }) {
  return (
    <svg width="17" height="16" viewBox="0 0 20 18" aria-hidden="true" className="shrink-0">
      <path
        d="M10 16.5 L8.6 15.2 C3.8 10.9 1 8.4 1 5.3 C1 2.8 3 1 5.4 1 C7.1 1 8.8 1.9 10 3.3 C11.2 1.9 12.9 1 14.6 1 C17 1 19 2.8 19 5.3 C19 8.4 16.2 10.9 11.4 15.2 Z"
        fill={filled ? "#b92b21" : "rgba(22,15,12,0.72)"}
        stroke={filled ? "#f4be7d" : "#6c5236"}
        strokeWidth="1.6"
      />
      {filled && (
        <path
          d="M5.2 4.2 C4.3 4.8 4 5.9 4.3 6.9"
          stroke="#ffd4c4"
          strokeWidth="1.3"
          strokeLinecap="round"
          fill="none"
          opacity="0.7"
        />
      )}
    </svg>
  );
}

function StaminaPipSvg({ charge }: { charge: number }) {
  const ready = charge >= 1;
  const partial = charge > 0 && charge < 1;
  return (
    <svg width="15" height="16" viewBox="0 0 16 18" aria-hidden="true" className="shrink-0">
      <path
        d="M9.6 1.2 L2.5 10 H7.7 L6.2 16.8 L13.5 7.8 H8.3 Z"
        fill={ready ? "#f2b84b" : partial ? "rgba(232,155,60,0.42)" : "rgba(22,15,12,0.72)"}
        stroke={ready ? "#fff2c6" : "#785a31"}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BrassKeySvg({ collected }: { collected: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
      <circle
        cx="6.5"
        cy="10"
        r="4"
        fill={collected ? "#e8b44c" : "rgba(22,15,12,0.7)"}
        stroke={collected ? "#fff0bf" : "#6c5436"}
        strokeWidth="1.6"
      />
      <circle cx="6.5" cy="10" r="1.4" fill="#23170e" />
      <path
        d="M10.5 10 H18.2 M14.8 10 V13.6 M17.2 10 V12.8"
        stroke={collected ? "#f4c868" : "#6c5436"}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function FlameStreakSvg() {
  return (
    <svg width="11" height="13" viewBox="0 0 14 16" aria-hidden="true" className="shrink-0">
      <path
        d="M7 1 C9.5 4.2 12.2 6.8 11.8 10.6 C11.4 13.4 9.5 15 7 15 C4.5 15 2.4 13.2 2.2 10.6 C2 7.8 4.2 5.4 5.5 3.8 C5.4 5.6 6.8 6 7 1 Z"
        fill="#f5a53d"
        stroke="#fff1be"
        strokeWidth="0.8"
      />
    </svg>
  );
}

function CelestialClockMedallion({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 64 64" className="w-[54px] h-[54px] drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="#1b1512" stroke="#d9aa52" strokeWidth="3.2" />
      <circle cx="32" cy="32" r="24" fill="#161b28" stroke="#85632a" strokeWidth="1.5" />
      {/* Tiny stars */}
      <circle cx="18" cy="20" r="1.4" fill="#f7dfa0" />
      <circle cx="47" cy="22" r="1.2" fill="#f7dfa0" />
      <circle cx="20" cy="44" r="1.1" fill="#f7dfa0" />
      <circle cx="46" cy="43" r="1.3" fill="#f7dfa0" />
      {/* Sun rays */}
      {Array.from({ length: 12 }).map((_, i) => {
        const ang = (i * Math.PI) / 6;
        const x1 = 32 + Math.cos(ang) * 12;
        const y1 = 32 + Math.sin(ang) * 12;
        const x2 = 32 + Math.cos(ang) * (i % 2 === 0 ? 21 : 17);
        const y2 = 32 + Math.sin(ang) * (i % 2 === 0 ? 21 : 17);
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={accent}
            strokeWidth={i % 2 === 0 ? "2.4" : "1.5"}
            strokeLinecap="round"
          />
        );
      })}
      <circle cx="32" cy="32" r="10.5" fill="#f4c45c" stroke="#6a3e12" strokeWidth="1.6" />
      <circle cx="29" cy="29" r="3.5" fill="#fff3ca" fillOpacity="0.6" />
    </svg>
  );
}

export function Hud({
  theme,
  seed,
  belief,
  snapshot,
  clockRemainingMs,
  muted,
  drawerOpen,
  guideOpen,
  aimGuideEnabled,
  posterImageUrl,
  onToggleDrawer,
  onToggleGuide,
  onToggleAimGuide,
  onToggleMute,
  onRestart,
  onTriggerAbility,
}: HudProps) {
  const pending = belief.pendingTransformation;
  const crackRemainingSec =
    pending && belief.pendingMorphAtMs
      ? Math.max(0, (belief.pendingMorphAtMs - Date.now()) / 1000).toFixed(1)
      : null;

  const active = belief.activeTransformation;
  const leading = getLeadingMyth(belief);
  const accent = getPowerColor(theme, leading.power);
  const hunter = belief.hunterAdaptation;
  const counterLabel =
    hunter.equippedCounter === "NONE"
      ? "Patrolling"
      : Object.values(theme.counters).find((c) => c.id === hunter.equippedCounter)?.label ??
        hunter.equippedCounter.replace(/_/g, " ");

  const eavesdrop = snapshot?.eavesdropBanner;
  const believerTotal = NPC_IDS.filter((id) => belief.npcBeliefs[id].isBeliever).length;
  const hint = snapshot?.nearestInteractable;
  const player = snapshot?.player;
  const objectives = snapshot?.objectives;
  const unlockedExits = (snapshot?.exits ?? []).filter((ex) => ex.unlocked);
  const nearestUnlockedExit =
    player && unlockedExits.length > 0
      ? [...unlockedExits].sort(
          (a, b) =>
            Math.hypot(a.x - player.x, a.y - player.y) -
            Math.hypot(b.x - player.x, b.y - player.y),
        )[0]
      : null;
  const powerCdMs = player?.powerCooldownMs ?? 0;
  const maxCdMs = active === "INVISIBILITY" ? 4200 : 1900;
  const cdRatio = active ? Math.min(1, powerCdMs / maxCdMs) : 0;

  const hearts = Math.max(0, player?.hearts ?? 3);
  const maxHearts = Math.max(1, player?.maxHearts ?? 3);
  const stamina = Math.max(0, player?.stamina ?? 2);
  const maxStamina = Math.max(1, player?.maxStamina ?? 2);
  const hasBrassKey = player?.hasBrassKey === true;
  const isHiddenInObject = Boolean(player?.hiddenInId);
  const mischiefStreak = player?.mischiefStreak ?? 0;

  const sceneId: SceneId = (snapshot?.scene ?? objectives?.level ?? 1) as SceneId;
  const wardRoman = WARD_ROMAN[sceneId] ?? "I";
  const sealsTotal = objectives?.totalSeals ?? snapshot?.seals?.length ?? 0;
  const sealsBroken =
    objectives?.sealsBroken ??
    (snapshot?.seals ? snapshot.seals.filter((s) => s.broken).length : 0);
  const hornAlertActive = (snapshot?.hornAlertMs ?? 0) > 0;

  const allHunters = snapshot?.hunters ?? (snapshot?.hunter ? [snapshot.hunter] : []);
  const chaseChevrons = player
    ? allHunters
        .filter((h) => h.mode === "chase")
        .map((h) => {
          const dx = h.x - player.x;
          const dy = h.y - player.y;
          const dist = Math.hypot(dx, dy);
          return { dist, angleRad: Math.atan2(dy, dx), id: h.id ?? `${h.x}-${h.y}` };
        })
        .filter((c) => c.dist >= 1 && c.dist < 360)
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 3)
    : [];

  const lockedExitHint =
    unlockedExits.length === 0
      ? sealsTotal > 0 && sealsBroken < sealsTotal
        ? `Break Seals (${sealsBroken}/${sealsTotal})`
        : snapshot?.brassKey && !hasBrassKey
          ? "Key + Bell"
          : "Ring Bell"
      : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4">
      {/* Off-Screen / Nearby Converging Hunter Danger Chevrons */}
      {chaseChevrons.length > 0 && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          aria-hidden="true"
        >
          {chaseChevrons.map((c) => {
            const deg = (c.angleRad * 180) / Math.PI;
            const urgency = Math.max(0.45, Math.min(1, 1 - c.dist / 390));
            return (
              <div
                key={c.id}
                className="absolute"
                style={{
                  transform: `rotate(${deg}deg) translateX(min(32vh, 210px))`,
                  opacity: urgency,
                }}
              >
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  className="animate-horn-pulse drop-shadow-[0_0_8px_rgba(196,38,24,0.9)]"
                >
                  <path
                    d="M21 12 L5 3 L9.5 12 L5 21 Z"
                    fill="#c82d1f"
                    stroke="#ffd8a8"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            );
          })}
        </div>
      )}

      {/* Top Bar */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Ornate Gilded Dark-Wood Belief Banner + Vital Strip + compact mini poster */}
        <div className="flex flex-col gap-2 pointer-events-auto">
          <div className="gilded-oak-bar rounded-full pl-1.5 pr-5 py-1 flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center border-2 border-[#e4b65c] shrink-0"
              style={{
                background: `radial-gradient(circle at 35% 30%, ${accent}55 0%, #16110e 78%)`,
                boxShadow: leading.count >= 3 ? `0 0 14px ${accent}` : "none",
              }}
            >
              <PowerEmblemSvg power={leading.power} color={accent} size={22} />
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className="font-story text-lg font-bold text-[#fff1cf] leading-none">
                {getPowerLabel(leading.power)}
              </span>
              <span
                className="font-display text-sm font-black tracking-wider leading-none"
                style={{ color: leading.count >= 3 ? "#ffe07e" : accent }}
              >
                {Math.min(3, leading.count)}/3
              </span>
            </div>
          </div>

          {/* Vital Strip: Scarf Hearts, Dodge-Roll Stamina Pips & Brass Key Badge */}
          <div className="gilded-oak-bar rounded-sm px-2.5 py-1.5 flex items-center gap-3 border self-start">
            <div
              className="flex items-center gap-1"
              aria-label={`Hearts ${hearts} of ${maxHearts}`}
              title={`Hearts: ${hearts}/${maxHearts}`}
            >
              {Array.from({ length: maxHearts }).map((_, i) => (
                <HeartIconSvg key={i} filled={i < hearts} />
              ))}
            </div>

            <span className="h-4 w-[1px] bg-[#6d502e]" aria-hidden="true" />

            <div
              className="flex items-center gap-0.5"
              aria-label={`Roll stamina ${Math.floor(stamina)} of ${maxStamina}`}
              title="[C / R-Click] Dodge-Roll Stamina"
            >
              {Array.from({ length: maxStamina }).map((_, i) => (
                <StaminaPipSvg key={i} charge={Math.max(0, Math.min(1, stamina - i))} />
              ))}
            </div>

            <span className="h-4 w-[1px] bg-[#6d502e]" aria-hidden="true" />

            <div
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] border text-[9px] font-display font-bold uppercase tracking-wider transition ${
                hasBrassKey
                  ? "bg-[#3d2911] border-[#f2c45e] text-[#ffe89e] shadow-[0_0_8px_rgba(242,196,94,0.45)]"
                  : "bg-[#1a130e] border-[#513b24] text-[#8d7657]"
              }`}
              title={hasBrassKey ? "Brass Key Held" : "Brass Key Missing"}
            >
              <BrassKeySvg collected={hasBrassKey} />
              <span>Key</span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 pl-1">
            <WantedPosterCanvas
              theme={theme}
              belief={belief}
              imageDataUrl={posterImageUrl}
              compact
            />

            <div className="flex flex-col gap-1.5">
              <div className="gilded-oak-bar px-3 py-1 rounded-sm border">
                <div
                  className="font-display text-[10px] tracking-[0.18em] uppercase font-bold"
                  style={{ color: theme.palette.accent }}
                >
                  {seed?.villageName ?? theme.title}
                </div>
                <div className="font-body text-[11px] text-[#e7d6b8] leading-tight">
                  {active ? theme.protagonist.forms[active].name : theme.protagonist.baseName} ·{" "}
                  {believerTotal}/6 Believers
                </div>
              </div>

              <div className="gilded-oak-bar px-3 py-1.5 rounded-sm w-40 border">
                <div className="flex items-center justify-between text-[9px] font-display uppercase tracking-wider mb-1">
                  <span className="text-[#e2c9a6]">Hunter Rack</span>
                  <span
                    style={{
                      color:
                        hunter.equippedCounter !== "NONE"
                          ? theme.palette.fire
                          : theme.palette.accent,
                    }}
                  >
                    {hunter.equippedCounter !== "NONE"
                      ? "ARMED"
                      : `${Math.round(hunter.alertProgress * 100)}%`}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#120d0a] border border-[#6e502c] overflow-hidden rounded-[1px]">
                  <div
                    className="h-full transition-all duration-200"
                    style={{
                      width: `${Math.round(hunter.alertProgress * 100)}%`,
                      backgroundColor:
                        hunter.equippedCounter !== "NONE"
                          ? theme.palette.fire
                          : theme.palette.accent,
                    }}
                  />
                </div>
                <div className="font-story text-[10px] text-[#e7d7bd] mt-0.5 truncate">
                  {counterLabel}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Top-Center: Ward Progress Strip, Horn Alert & Poster Crack Warning */}
        <div className="flex flex-col items-center gap-1.5 max-w-lg pt-1">
          {(objectives || snapshot?.scene) && (
            <div className="gilded-oak-bar px-4 py-1.5 rounded-full border text-center flex flex-col items-center gap-0.5">
              <div className="flex flex-wrap items-center justify-center gap-2 font-display text-[10px] tracking-[0.16em] uppercase text-[#e6be72]">
                <span>Ward {wardRoman}/III</span>
                {sealsTotal > 0 && (
                  <span className="text-[#ffe4a0] border-l border-[#6f522f] pl-2">
                    Seals: {sealsBroken}/{sealsTotal}
                  </span>
                )}
                {objectives?.bonusCompleted && (
                  <span className="text-[#ffe184] border-l border-[#6f522f] pl-2 font-black">
                    ★ Bonus Clear
                  </span>
                )}
                {mischiefStreak >= 2 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#4a220e] border border-[#e89b3c] px-2 py-[1px] text-[#ffd97a] font-black shadow-[0_0_8px_rgba(232,155,60,0.45)]">
                    <FlameStreakSvg />
                    x{mischiefStreak} Streak
                  </span>
                )}
              </div>
              {objectives?.primaryStep && (
                <div className="font-story text-xs text-[#fff1d4] leading-tight">
                  {objectives.primaryStep}
                </div>
              )}
            </div>
          )}

          {hornAlertActive && (
            <div
              className="animate-horn-pulse rounded-sm border-2 border-[#f2c45e] bg-[#7f1812]/95 px-4 py-1 shadow-[0_0_18px_rgba(200,45,31,0.75)]"
              role="alert"
            >
              <span className="font-display text-[11px] font-black tracking-[0.18em] uppercase text-[#fff1cc]">
                ! HUNTER HORN · SQUAD CONVERGING !
              </span>
            </div>
          )}

          {pending && crackRemainingSec !== null && Number(crackRemainingSec) > 0 && (
            <div
              className="scorched-parchment px-4 py-1.5 rounded-sm animate-crack-pulse border-2 border-[#a83222]"
              data-testid="poster-crack-warning"
            >
              <span className="font-display text-xs font-black tracking-[0.16em] uppercase text-[#8a2315]">
                Poster Cracking · {theme.protagonist.forms[pending].name} in {crackRemainingSec}s
              </span>
            </div>
          )}

          {player?.inCrowdBlend && (
            <div className="gilded-oak-bar px-3 py-1 rounded-sm font-display text-[10px] tracking-[0.18em] uppercase text-[#ded2eb]">
              Blended With Crowd
            </div>
          )}
        </div>

        {/* Top-Right: Celestial Sun-and-Stars Medallion + Carved Dark-Wood Countdown Pill (ref-2 & ref-4) */}
        <div className="flex flex-col items-end gap-2 pointer-events-auto">
          <div
            className="flex items-center -space-x-4"
            data-testid="sunrise-clock"
          >
            <div className="relative z-10">
              <CelestialClockMedallion accent={theme.palette.accent} />
            </div>
            <div
              className={`gilded-oak-bar rounded-full pl-6 pr-4 py-1.5 font-display text-lg font-black tracking-[0.12em] tabular-nums leading-none border transition-colors ${
                clockRemainingMs <= 20_000
                  ? "border-[#c82d1f] text-[#ff9b85] animate-horn-pulse"
                  : clockRemainingMs <= 45_000
                    ? "border-[#e89b3c] text-[#ffd166]"
                    : "text-[#fff1ce]"
              }`}
            >
              {formatClock(clockRemainingMs)}
            </div>
          </div>

          {guideOpen && (
            <div
              className="gilded-oak-bar px-2.5 py-0.5 rounded-sm border border-[#e89b3c] font-display text-[10px] font-black tracking-[0.18em] uppercase text-[#ffd166]"
              data-testid="clock-paused-badge"
            >
              PAUSED
            </div>
          )}

          <div className="flex flex-wrap justify-end items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleGuide}
              data-testid="toggle-guide-btn"
              className="cursor-pointer gilded-oak-bar px-2.5 py-1 rounded-sm text-[11px] font-display tracking-wider hover:brightness-110 transition"
              style={{
                borderColor: guideOpen ? "#f6cb6a" : undefined,
              }}
            >
              <span className="keycap mr-1">H</span>
              Guide
            </button>
            <button
              type="button"
              onClick={onToggleAimGuide}
              data-testid="toggle-aim-btn"
              className="cursor-pointer gilded-oak-bar px-2 py-1 rounded-sm text-[10px] font-display tracking-wide hover:brightness-110 transition"
              style={{
                borderColor: aimGuideEnabled ? "#e89b3c" : undefined,
                opacity: aimGuideEnabled ? 1 : 0.72,
              }}
              title="Toggle ground aim cone and reticle"
            >
              <span className="keycap mr-1">V</span>
              Aim {aimGuideEnabled ? "On" : "Off"}
            </button>
            <button
              type="button"
              onClick={onToggleDrawer}
              data-testid="toggle-ledger-btn"
              className="cursor-pointer gilded-oak-bar px-2.5 py-1 rounded-sm text-[11px] font-display tracking-wider hover:brightness-110 transition"
              style={{
                borderColor: drawerOpen ? "#f6cb6a" : undefined,
              }}
            >
              <span className="keycap mr-1">Tab</span>
              Ledger
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label="Toggle Audio"
              className="cursor-pointer gilded-oak-bar px-2.5 py-1 rounded-sm text-[10px] font-display tracking-wide hover:brightness-110"
            >
              {muted ? "Muted" : "Sound"}
            </button>
            <button
              type="button"
              onClick={onRestart}
              aria-label="Restart Run"
              className="cursor-pointer gilded-oak-bar px-2.5 py-1 rounded-sm text-[10px] font-display tracking-wide hover:brightness-110"
            >
              Retry
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Area: Eavesdrop Banner + Key Legend (left) + Circular Gilded Ability Medallion (center, ref-2) + Exit Pills (right) */}
      <div className="flex flex-col items-center gap-2.5">
        {(eavesdrop?.active || (eavesdrop && eavesdrop.fulfilledFlashMs > 0)) && (
          <div
            className="scorched-parchment max-w-xl w-full px-4 py-2 rounded-sm text-center"
            data-testid="eavesdrop-banner"
          >
            <div className="font-display text-[10px] tracking-[0.22em] uppercase font-bold text-[#614222] mb-0.5">
              {eavesdrop.fulfilledFlashMs > 0
                ? "Doubt Answered · Conviction Surged"
                : "Eavesdropping"}
            </div>
            {eavesdrop.speakerLine ? (
              <div className="font-story text-sm text-[#1f1812] leading-snug">
                <strong className="capitalize">{eavesdrop.speakerId}:</strong> &ldquo;
                {eavesdrop.speakerLine}&rdquo;
                {eavesdrop.listenerReply && (
                  <>
                    {" "}
                    &nbsp;—&nbsp;
                    <strong className="capitalize">{eavesdrop.listenerId}:</strong> &ldquo;
                    {eavesdrop.listenerReply}&rdquo;
                  </>
                )}
              </div>
            ) : (
              <div className="font-story italic text-sm text-[#4a3420]">
                Listen close near two startled villagers...
              </div>
            )}
            {eavesdrop.doubtHint && (
              <div className="mt-0.5 text-xs font-body text-[#7e281b]">
                Sceptic doubt: {eavesdrop.doubtHint}
              </div>
            )}
          </div>
        )}

        <div className="w-full grid grid-cols-[1fr_auto_1fr] items-end gap-4">
          {/* Bottom-Left Compact Key Legend */}
          <div className="justify-self-start gilded-oak-bar px-2.5 py-1 rounded-sm flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-[#ebd9bb]">
            <span>
              <kbd className="keycap mr-1">WASD</kbd> Move
            </span>
            <span>
              <kbd className="keycap mr-1">Mouse</kbd> Aim
            </span>
            <span>
              <kbd className="keycap mr-1">E</kbd>{" "}
              {isHiddenInObject ? "Pop Out" : hint ? hint.label.split(":")[0] : "Hide / Topple"}
            </span>
            <span>
              <kbd className="keycap mr-1">C / R-Click</kbd> Roll
            </span>
            <span>
              <kbd className="keycap mr-1">Shift</kbd> Eavesdrop
            </span>
          </div>

          {/* Bottom-Center Circular Gilded Laurel Ability Medallion ([Q / Space], matching ref-2!) */}
          <div className="flex flex-col items-center pointer-events-auto relative">
            <button
              type="button"
              onClick={onTriggerAbility}
              aria-label={isHiddenInObject ? "Lure Squeak" : getFormVerb(theme, active)}
              title={isHiddenInObject ? "Lure Squeak" : getFormVerb(theme, active)}
              className={`cursor-pointer relative w-[74px] h-[74px] rounded-full flex items-center justify-center border-[3px] transition-transform active:scale-95 ${
                active && cdRatio <= 0 ? "animate-medallion-pulse" : ""
              }`}
              style={{
                borderColor: active ? "#f4c868" : "#8d6d3b",
                background: active
                  ? `radial-gradient(circle at 42% 35%, ${accent}cc 0%, #3d160c 68%, #160c08 100%)`
                  : "radial-gradient(circle at 42% 35%, #3a2d22 0%, #1c1510 80%)",
              }}
            >
              {/* Laurel wreath SVG framing the medallion */}
              <svg
                viewBox="0 0 96 96"
                className="pointer-events-none absolute -inset-2.5 w-[94px] h-[94px]"
                aria-hidden="true"
              >
                <path
                  d="M22 76 C12 62, 10 42, 18 28 M74 76 C84 62, 86 42, 78 28"
                  fill="none"
                  stroke={active ? "#f2c45e" : "#8c703e"}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                {[-1, 1].map((side) =>
                  [0, 1, 2, 3].map((i) => {
                    const y = 66 - i * 11;
                    const x = side < 0 ? 15 + i * 1.2 : 81 - i * 1.2;
                    return (
                      <ellipse
                        key={`${side}-${i}`}
                        cx={x}
                        cy={y}
                        rx="5.5"
                        ry="2.6"
                        transform={`rotate(${side * (35 - i * 10)} ${x} ${y})`}
                        fill={active ? "#e4b24e" : "#78603a"}
                      />
                    );
                  }),
                )}
              </svg>

              {isHiddenInObject ? (
                <span className="font-story italic text-[11px] font-bold text-[#ffe6a6] leading-tight text-center px-1">
                  Lure Squeak
                </span>
              ) : active ? (
                <PowerEmblemSvg power={active} color="#fff2c8" size={34} />
              ) : (
                <span className="font-story italic text-xs font-bold text-[#e6d5b4]">
                  Squeak
                </span>
              )}

              {/* Cooldown dark veil */}
              {cdRatio > 0 && (
                <div
                  className="absolute inset-0 rounded-full bg-black/60 pointer-events-none"
                  style={{
                    clipPath: `inset(${Math.round((1 - cdRatio) * 100)}% 0 0 0)`,
                  }}
                />
              )}
            </button>
            <div className="-mt-2.5 relative z-10 flex items-center gap-1">
              <kbd className="keycap">Q</kbd>
              <kbd className="keycap">Space</kbd>
            </div>
          </div>

          {/* Bottom-Right Unlocked Exit Direction & Compass Pills */}
          <div className="justify-self-end flex flex-wrap justify-end gap-1.5">
            {lockedExitHint && (
              <div className="gilded-oak-bar px-3 py-1 rounded-sm font-display text-[10px] tracking-[0.14em] uppercase font-bold text-[#e2c9a6] border">
                Exit Locked · {lockedExitHint}
              </div>
            )}
            {nearestUnlockedExit && player && (
              <div className="gilded-oak-bar px-3 py-1 rounded-sm font-display text-[10px] tracking-[0.14em] uppercase font-bold text-[#ffe19c] border">
                {compassDirection(
                  nearestUnlockedExit.x - player.x,
                  nearestUnlockedExit.y - player.y,
                )}{" "}
                · {Math.max(1, Math.round(Math.hypot(nearestUnlockedExit.x - player.x, nearestUnlockedExit.y - player.y) / 42))}m
              </div>
            )}
            {unlockedExits.map((ex) => (
              <div
                key={ex.id}
                className="scorched-parchment px-3 py-1 rounded-sm font-display text-[10px] tracking-[0.14em] uppercase font-bold text-[#1f1812]"
              >
                Exit Open: {ex.label}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
