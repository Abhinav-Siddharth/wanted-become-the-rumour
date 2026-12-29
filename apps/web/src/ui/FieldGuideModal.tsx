import type { ThemePack } from "@wanted/shared";

interface FieldGuideModalProps {
  open: boolean;
  theme: ThemePack;
  aimGuideEnabled: boolean;
  onToggleAimGuide: () => void;
  onClose: () => void;
}

const POWER_CARDS = [
  {
    name: "Fire breath",
    form: "Cinder Wyrmling",
    color: "#e86428",
    use: "Scorches seals and stuns chasing Hunters.",
    counter: "Water buckets slow you down.",
  },
  {
    name: "Flight",
    form: "Gale-Wing",
    color: "#4ea8c4",
    use: "Leaps straight over low walls and the canal.",
    counter: "Capture nets ground your wings.",
  },
  {
    name: "Armour",
    form: "Ironclad Brute",
    color: "#b89f6a",
    use: "Rams barricades and knocks Hunters back.",
    counter: "Pitch traps bog down your charge.",
  },
  {
    name: "Invisibility",
    form: "Veil-Stalker",
    color: "#8b72b5",
    use: "Slips unseen past gates and patrols.",
    counter: "Flour clouds and Sentinel beams reveal you.",
  },
] as const;

export function FieldGuideModal({
  open,
  theme,
  aimGuideEnabled,
  onToggleAimGuide,
  onClose,
}: FieldGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: "rgba(10, 8, 7, 0.78)" }}
      data-testid="field-guide-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Field Guide"
    >
      <div className="oak-noticeboard max-w-3xl w-full p-3 sm:p-4 rounded-md relative max-h-[92vh] overflow-y-auto ledger-scroll">
        <span className="absolute top-2.5 left-2.5 w-2.5 h-2.5 rounded-full bg-[#8f8374] border border-[#1a110a]" />
        <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-[#8f8374] border border-[#1a110a]" />
        <span className="absolute bottom-2.5 left-2.5 w-2.5 h-2.5 rounded-full bg-[#8f8374] border border-[#1a110a]" />
        <span className="absolute bottom-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-[#8f8374] border border-[#1a110a]" />

        <div className="scorched-parchment px-5 sm:px-7 py-5 rounded-sm space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-[#352315]/35 pb-3">
            <div>
              <div className="font-display text-[10px] tracking-[0.24em] uppercase font-bold text-[#6a4420]">
                {theme.settingName} Field Guide (Clock Paused)
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-[#1f1610] leading-tight">
                How to escape in 3:00
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              data-testid="close-guide-btn"
              className="cursor-pointer font-display text-xs font-bold uppercase tracking-[0.14em] px-3 py-1.5 rounded-sm border-2 border-[#2b1e14] bg-[#2a1b11] text-[#ffe19c] hover:brightness-110 shrink-0"
            >
              Close [Esc]
            </button>
          </div>

          <section className="space-y-1.5">
            <h3 className="font-display text-xs font-black tracking-[0.16em] uppercase text-[#5a3519]">
              Your aim
            </h3>
            <p className="font-story text-base leading-snug text-[#23180f]">
              Escape all three wards of Oakhaven before dawn breaks at 00:00. You start harmless with zero powers. Whatever myth three distinct villagers agree on transforms your body. Shatter every glowing Ward Seal in the ward, then slip through an unlocked gate. You can also steal the Brass Key and ring the courtyard bell to open Bell Alley without magic.
            </p>
          </section>

          <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { step: "1. Stage", body: "Topple lanterns, flour, or iron near a villager with E." },
              { step: "2. Spread", body: "Hold Shift to eavesdrop on gossip and find sceptic doubts." },
              { step: "3. Manifest", body: "Reach 3/3 believers. The Wanted Poster slams and transforms you." },
              { step: "4. Breach", body: "Aim with the mouse. Shatter Ward Seals and run through the gate." },
            ].map((item) => (
              <div
                key={item.step}
                className="bg-[#ebd8b3]/85 border border-[#5a3f24]/45 rounded-sm p-2.5"
              >
                <div className="font-display text-[10px] font-black tracking-[0.12em] uppercase text-[#7f2618]">
                  {item.step}
                </div>
                <p className="font-body text-xs text-[#2b1d12] mt-1 leading-snug">
                  {item.body}
                </p>
              </div>
            ))}
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr] gap-3">
            <div className="bg-[#e8d2a7]/75 border border-[#5a3f24]/40 rounded-sm p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-xs font-black tracking-[0.16em] uppercase text-[#5a3519]">
                  Controls and aiming
                </h3>
                <button
                  type="button"
                  onClick={onToggleAimGuide}
                  data-testid="guide-aim-toggle"
                  className={`cursor-pointer px-2.5 py-0.5 rounded-sm font-display text-[10px] font-bold uppercase tracking-wider border transition ${
                    aimGuideEnabled
                      ? "bg-[#2a1b11] text-[#ffe19c] border-[#c8963e]"
                      : "bg-[#d6bf92] text-[#4a321d] border-[#6b4c2e]"
                  }`}
                >
                  Aim cone: {aimGuideEnabled ? "ON" : "OFF"} [V]
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs font-body text-[#261a10]">
                <span><kbd className="keycap mr-1">WASD</kbd> Move and slide</span>
                <span><kbd className="keycap mr-1">Mouse</kbd> Aim ground cone</span>
                <span><kbd className="keycap mr-1">L-Click</kbd> Cast aimed power</span>
                <span><kbd className="keycap mr-1">Q / Space</kbd> Squeak or cast</span>
                <span><kbd className="keycap mr-1">E</kbd> Topple, seal, or hide</span>
                <span><kbd className="keycap mr-1">C / R-Click</kbd> Dodge-roll</span>
                <span><kbd className="keycap mr-1">Shift</kbd> Eavesdrop gossip</span>
                <span><kbd className="keycap mr-1">Tab</kbd> Live AI ledger</span>
                <span><kbd className="keycap mr-1">H</kbd> Toggle this guide</span>
                <span><kbd className="keycap mr-1">V</kbd> Toggle aim reticle</span>
              </div>
            </div>

            <div className="bg-[#e8d2a7]/75 border border-[#5a3f24]/40 rounded-sm p-3 space-y-1.5">
              <h3 className="font-display text-xs font-black tracking-[0.16em] uppercase text-[#5a3519]">
                The three wards
              </h3>
              <ul className="font-body text-xs text-[#261a10] space-y-1 leading-snug">
                <li><strong>Ward I, Whispering Bakery.</strong> 1 seal, 2 Hunters, Brass Key in guard yard.</li>
                <li><strong>Ward II, Forge Canal.</strong> 2 seals, 3 Hunters, two stone bridges.</li>
                <li><strong>Ward III, Citadel Bailey.</strong> 3 seals, sweeping searchlight, up to 4 Hunters.</li>
                <li className="text-[#6b3c18]">Each ward breach grants +15 seconds on the sunrise clock.</li>
              </ul>
            </div>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-xs font-black tracking-[0.16em] uppercase text-[#5a3519]">
              Myth forms and Hunter counters
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {POWER_CARDS.map((card) => (
                <div
                  key={card.name}
                  className="bg-[#231912] border border-[#b5873c]/65 rounded-sm p-2 text-[#f4e6c8]"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: card.color }}
                    />
                    <span className="font-display text-[10px] font-black uppercase tracking-wider text-[#ffe19c]">
                      {card.name}
                    </span>
                  </div>
                  <div className="font-story italic text-[11px] text-[#d9c19c] mt-0.5">
                    {card.form}
                  </div>
                  <p className="font-body text-[11px] leading-tight mt-1 text-[#eee1cb]">
                    {card.use}
                  </p>
                  <p className="font-body text-[10px] leading-tight mt-1 text-[#f0a56b]">
                    Counter: {card.counter}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <div className="flex items-center justify-between pt-1">
            <span className="font-body text-[11px] text-[#523920]">
              Solid props, barrels, kiosks, and walls block movement. Hide in barrels with E.
            </span>
            <button
              type="button"
              onClick={onClose}
              className="gold-emboss-btn cursor-pointer font-display text-xs font-black tracking-[0.18em] uppercase px-6 py-2 rounded-sm"
            >
              Return to alley
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
