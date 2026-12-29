import type { SceneId, SceneTransitionState } from "../engine/types.js";

interface SceneBannerProps {
  transition?: SceneTransitionState | null;
}

const WARD_ROMAN: Record<SceneId, string> = {
  1: "I",
  2: "II",
  3: "III",
};

export function SceneBanner({ transition }: SceneBannerProps) {
  if (!transition?.active) return null;

  const roman = WARD_ROMAN[transition.scene] ?? "I";
  const showTimeBonus = transition.scene === 2 || transition.scene === 3;

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-[18%] z-30 flex justify-center px-6"
      aria-live="polite"
      data-testid="scene-banner"
    >
      <div className="animate-scene-unfurl relative max-w-lg w-full">
        {/* Top carved oak scroll bar */}
        <div className="mx-auto w-[104%] -ml-[2%] h-2.5 rounded-sm bg-[#2a190f] border border-[#d4a652] shadow-[0_4px_12px_rgba(0,0,0,0.6)] flex items-center justify-between px-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[#e4b65c]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#e4b65c]" />
        </div>

        {/* Parchment woodcut center band */}
        <div className="scorched-parchment -mt-0.5 px-7 py-4 text-center rounded-b-sm border-x-2 border-b-2 border-[#2b1a0c] relative">
          <div className="pointer-events-none absolute inset-1.5 border border-[#5a3b20]/45 rounded-[1px]" />

          <div className="flex items-center justify-center gap-3 mb-1">
            <span className="h-[1px] w-8 bg-[#6e431f]/70" aria-hidden="true" />
            <span className="font-display text-[11px] font-black tracking-[0.28em] uppercase text-[#7f2618]">
              Ward {roman} of III
            </span>
            <span className="h-[1px] w-8 bg-[#6e431f]/70" aria-hidden="true" />
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-black tracking-[0.12em] uppercase text-[#21130b] leading-tight drop-shadow-[0_1px_0_rgba(255,244,208,0.65)]">
            {transition.title}
          </h2>

          <p className="font-story italic text-base text-[#462d18] mt-1 leading-snug">
            {transition.subtitle}
          </p>

          {showTimeBonus && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 gilded-oak-bar px-3 py-0.5 rounded-full border border-[#d4a652]">
              <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="8" cy="8" r="6" fill="none" stroke="#f3c464" strokeWidth="1.6" />
                <path d="M8 4.5 V8 L10.5 9.5" fill="none" stroke="#f3c464" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <span className="font-display text-[10px] font-bold tracking-[0.16em] uppercase text-[#ffe4a0]">
                +15s Ward Breach Time Bonus
              </span>
            </div>
          )}
        </div>

        {/* Bottom carved oak scroll bar */}
        <div className="mx-auto w-[104%] -ml-[2%] -mt-0.5 h-2 rounded-sm bg-[#2a190f] border border-[#c99842] shadow-[0_6px_16px_rgba(0,0,0,0.65)]" />
      </div>
    </div>
  );
}
