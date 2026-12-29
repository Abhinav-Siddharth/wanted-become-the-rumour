import {
  NPC_IDS,
  type BeliefState,
  type MythHypothesis,
  type NpcId,
  type ProceduralVillageSeed,
  type ThemePack,
} from "@wanted/shared";
import type { TelemetryRecord } from "../api/client.js";

interface VillageMindDrawerProps {
  open: boolean;
  theme: ThemePack;
  seed: ProceduralVillageSeed | null;
  belief: BeliefState;
  lastTelemetry: TelemetryRecord | null;
  lastPosterTelemetry: TelemetryRecord | null;
  inFlightGossip: { speakerId: NpcId; listenerId: NpcId } | null;
  onClose: () => void;
}

const NODE_COORDS: Record<NpcId, { x: number; y: number }> = {
  baker: { x: 80, y: 52 },
  child: { x: 185, y: 36 },
  merchant: { x: 265, y: 92 },
  guard: { x: 235, y: 182 },
  blacksmith: { x: 115, y: 196 },
  innkeeper: { x: 48, y: 132 },
};

function hypColor(theme: ThemePack, hyp: MythHypothesis): string {
  switch (hyp) {
    case "FIRE_BREATH":
      return theme.palette.fire;
    case "FLIGHT":
      return theme.palette.flight;
    case "ARMOUR":
      return theme.palette.armour;
    case "INVISIBILITY":
      return theme.palette.invisibility;
    default:
      return "#8d7c64";
  }
}

function shortHyp(hyp: MythHypothesis): string {
  switch (hyp) {
    case "FIRE_BREATH":
      return "Fire";
    case "FLIGHT":
      return "Flight";
    case "ARMOUR":
      return "Armour";
    case "INVISIBILITY":
      return "Veil";
    default:
      return "Doubt";
  }
}

export function VillageMindDrawer({
  open,
  theme,
  seed,
  belief,
  lastTelemetry,
  lastPosterTelemetry,
  inFlightGossip,
  onClose,
}: VillageMindDrawerProps) {
  if (!open) return null;

  const relationships = seed?.relationships ?? [];
  const meta = lastTelemetry?.meta;
  const chain = [...belief.causalityChain].reverse();

  return (
    <aside
      data-testid="village-mind-drawer"
      className="parchment-panel fixed top-0 right-0 bottom-0 z-50 w-[32vw] min-w-[330px] max-w-[460px] flex flex-col border-l-4 border-[#2b2016]"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b-2 border-[#2b2016]/70">
        <div>
          <h2 className="font-display text-sm font-black tracking-[0.2em] uppercase text-[#1f1812]">
            Village Mind Ledger
          </h2>
          <div className="font-story italic text-xs text-[#4f3923]">
            Live Belief Graph &amp; Inference Telemetry
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer font-display text-xs font-bold px-2.5 py-1 border border-[#2b2016] rounded-sm bg-[#d8c196] text-[#1f1812] hover:bg-[#c9ae7b]"
        >
          Close
        </button>
      </div>

      <div className="flex-1 overflow-y-auto ledger-scroll p-3.5 space-y-3.5">
        {/* 1. Live 6-node SVG belief & trust/rivalry graph */}
        <section className="border border-[#2b2016]/50 bg-[#efe2c6]/70 rounded-sm p-2.5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-display text-[10px] tracking-[0.2em] uppercase font-bold text-[#3f2c1b]">
              Social Belief Graph
            </span>
            <span className="font-body text-[11px] text-[#5c4329]">
              Gold: Trust · Dashed: Rival
            </span>
          </div>
          <svg viewBox="0 0 320 232" className="w-full h-48 block" aria-label="Village belief graph">
            <defs>
              <marker
                id="arrow-gold"
                markerWidth="6"
                markerHeight="6"
                refX="5"
                refY="3"
                orient="auto"
              >
                <path d="M0,0 L6,3 L0,6 Z" fill="#a87924" />
              </marker>
              <marker
                id="arrow-rival"
                markerWidth="6"
                markerHeight="6"
                refX="5"
                refY="3"
                orient="auto"
              >
                <path d="M0,0 L6,3 L0,6 Z" fill="#9c2f24" />
              </marker>
            </defs>

            {/* Directed trust/rivalry edges */}
            {relationships.map((edge, idx) => {
              const a = NODE_COORDS[edge.from];
              const b = NODE_COORDS[edge.to];
              const isRival = edge.trustMultiplier < 0.7;
              const isActive =
                inFlightGossip &&
                ((inFlightGossip.speakerId === edge.from &&
                  inFlightGossip.listenerId === edge.to) ||
                  (inFlightGossip.speakerId === edge.to &&
                    inFlightGossip.listenerId === edge.from));
              return (
                <line
                  key={`${edge.from}-${edge.to}-${idx}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={isActive ? theme.palette.accent : isRival ? "#9c2f24" : "#a87924"}
                  strokeWidth={isActive ? 3.5 : 1.7}
                  strokeDasharray={isRival ? "5 4" : undefined}
                  strokeOpacity={isActive ? 1 : 0.72}
                  className={isActive ? "animate-gossip-pulse" : undefined}
                  markerEnd={isRival ? "url(#arrow-rival)" : "url(#arrow-gold)"}
                />
              );
            })}

            {/* Extra highlight edge when an active gossip call connects two non-seeded nodes */}
            {inFlightGossip && (
              <line
                x1={NODE_COORDS[inFlightGossip.speakerId].x}
                y1={NODE_COORDS[inFlightGossip.speakerId].y}
                x2={NODE_COORDS[inFlightGossip.listenerId].x}
                y2={NODE_COORDS[inFlightGossip.listenerId].y}
                stroke={theme.palette.accent}
                strokeWidth="3.2"
                className="animate-gossip-pulse"
              />
            )}

            {/* 6 NPC nodes */}
            {NPC_IDS.map((id) => {
              const pos = NODE_COORDS[id];
              const mem = belief.npcBeliefs[id];
              const col = hypColor(theme, mem.hypothesis);
              const r = 25;
              const circ = 2 * Math.PI * r;
              const dashOffset = circ * (1 - mem.conviction);
              const rawRole = theme.npcs[id].roleName.split(" ").pop() ?? id;
              const shortRole = rawRole.length > 8 ? `${rawRole.slice(0, 7)}.` : rawRole;
              return (
                <g key={id} transform={`translate(${pos.x}, ${pos.y})`}>
                  <circle r={r} fill="#e8d6b3" stroke="#2b2016" strokeWidth="1.5" />
                  <circle
                    r={r}
                    fill="none"
                    stroke={col}
                    strokeWidth="4"
                    strokeDasharray={circ}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90)"
                  />
                  {mem.isBeliever && (
                    <circle r={r + 4.5} fill="none" stroke={col} strokeWidth="1.5" />
                  )}
                  <text
                    textAnchor="middle"
                    y="-2"
                    fill="#1f1812"
                    fontSize="7.8"
                    fontFamily="Cinzel, Georgia, serif"
                    fontWeight="700"
                  >
                    {shortRole}
                  </text>
                  <text
                    textAnchor="middle"
                    y="10"
                    fill={col}
                    fontSize="8"
                    fontFamily="Crimson Pro, Georgia, serif"
                    fontWeight="700"
                  >
                    {shortHyp(mem.hypothesis)} {Math.round(mem.conviction * 100)}%
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Compact Believer Tallies */}
          <div className="grid grid-cols-4 gap-1 mt-1 pt-1.5 border-t border-[#2b2016]/25">
            {(["FIRE_BREATH", "FLIGHT", "ARMOUR", "INVISIBILITY"] as const).map((p) => (
              <div key={p} className="text-center">
                <div
                  className="font-display text-[9px] uppercase font-bold"
                  style={{ color: hypColor(theme, p) }}
                >
                  {shortHyp(p)}
                </div>
                <div className="font-display text-xs font-black text-[#1f1812]">
                  {belief.believerCounts[p]}/3
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Model ID + Latency + Source Badge */}
        <section className="border border-[#2b2016]/50 bg-[#efe2c6]/70 rounded-sm p-2.5">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="font-display text-[10px] tracking-[0.2em] uppercase font-bold text-[#3f2c1b]">
              Last Inference
            </span>
            {meta ? (
              <span
                className="font-display text-[9px] tracking-widest uppercase font-bold px-2 py-0.5 border border-[#2b2016]"
                style={{
                  backgroundColor:
                    meta.source === "LIVE_GEMINI" ? "#2e5e38" : "#78532a",
                  color: "#f6ecd8",
                }}
              >
                {meta.source}
              </span>
            ) : (
              <span className="font-display text-[9px] uppercase text-[#6a5237]">
                Waiting
              </span>
            )}
          </div>
          {meta ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#2b2016] font-body">
              <span>
                <strong>Model:</strong> {meta.model}
              </span>
              <span>
                <strong>Latency:</strong> {meta.latencyMs} ms
              </span>
              {meta.barkSanitized && (
                <span className="text-[10px] font-display uppercase text-[#8f2618]">
                  Bark Sanitized
                </span>
              )}
            </div>
          ) : (
            <div className="font-story italic text-xs text-[#5d462e]">
              Topple a lantern or flour sack in the courtyard to trigger live witness reasoning.
            </div>
          )}
          {lastPosterTelemetry && (
            <div className="mt-1.5 pt-1.5 border-t border-[#2b2016]/20 flex items-center justify-between text-[10px] text-[#4f3923]">
              <span className="font-display uppercase tracking-wide font-bold">
                Poster Art · {lastPosterTelemetry.meta.model}
              </span>
              <span>
                {lastPosterTelemetry.meta.source} · {lastPosterTelemetry.meta.latencyMs} ms
              </span>
            </div>
          )}
        </section>

        {/* 3. Raw sensoryTags -> JSON Telemetry Card */}
        <section className="border border-[#2b2016]/50 bg-[#efe2c6]/70 rounded-sm p-2.5">
          <div className="font-display text-[10px] tracking-[0.2em] uppercase font-bold text-[#3f2c1b] mb-1">
            Raw Sensory Evidence → JSON
          </div>
          {lastTelemetry ? (
            <>
              <div className="text-[11px] text-[#3d2b1a] mb-1.5">
                <strong>{lastTelemetry.endpoint}</strong>
                {lastTelemetry.sensoryTags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {lastTelemetry.sensoryTags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 text-[10px] bg-[#2b2016] text-[#f2e5ce] rounded-[2px]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <pre className="text-[10px] leading-snug bg-[#1f1812] text-[#ebd9b8] p-2 rounded-[2px] whitespace-pre-wrap break-words max-h-40 overflow-y-auto ledger-scroll m-0 font-mono">
                {JSON.stringify(lastTelemetry.payloadSummary, null, 2)}
              </pre>
            </>
          ) : (
            <div className="font-story italic text-xs text-[#5d462e]">
              No raw sensory payload recorded yet.
            </div>
          )}
        </section>

        {/* 4. Causality Chain Replay Timeline */}
        <section className="border border-[#2b2016]/50 bg-[#efe2c6]/70 rounded-sm p-2.5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-display text-[10px] tracking-[0.2em] uppercase font-bold text-[#3f2c1b]">
              Causality Chain
            </span>
            <span className="font-body text-[11px] text-[#5c4329]">
              {chain.length}/16 events
            </span>
          </div>
          {chain.length === 0 ? (
            <div className="font-story italic text-xs text-[#5d462e]">
              The village chronicle is still blank.
            </div>
          ) : (
            <ol className="space-y-1.5 list-none m-0 p-0">
              {chain.map((ev) => (
                <li
                  key={ev.id}
                  className="border-l-2 pl-2 py-0.5 text-xs"
                  style={{ borderColor: hypColor(theme, ev.hypothesisAfter) }}
                >
                  <div className="flex items-center justify-between text-[10px] font-display uppercase tracking-wide text-[#4f3923]">
                    <span>
                      {ev.type.replace(/_/g, " ")} · {ev.actorIds.join(" → ")}
                    </span>
                    <span>{ev.latencyMs}ms</span>
                  </div>
                  <div className="font-story text-[#1f1812] leading-tight">
                    {ev.summary}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </aside>
  );
}
