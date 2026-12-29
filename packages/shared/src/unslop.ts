import type { MythHypothesis, NpcId } from "./schemas.js";

export const BANNED_VOCABULARY = [
  "delve",
  "tapestry",
  "testament",
  "symphony",
  "ethereal",
  "visceral",
  "arcane",
  "newfound",
  "pivotal",
  "crucial",
  "seamless",
  "landscape",
  "elevate",
  "additionally",
  "enhance",
  "foster",
  "showcase",
  "underscore",
  "vibrant",
] as const;

const BANNED_WORD_PATTERN = new RegExp(
  `\\b(${BANNED_VOCABULARY.join("|")})\\b`,
  "i",
);

const CONTRAST_CLICHE_PATTERNS: readonly RegExp[] = [
  /\bnot just\b.{1,40},?\s*\bbut\b/i,
  /\bnot\b[^,.!?]{1,40},\s*it'?s\b/i,
  /\bmore than just\b/i,
  /\bless about\b.{1,40}\bmore about\b/i,
];

const ZERO_WIDTH_PATTERN = /[\u200B-\u200D\u2060\uFEFF]/g;

const EMOJI_PATTERN =
  /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu;

const STAGE_DIRECTION_PATTERN = /\([^)]*\)|\[[^\]]*]|\*[^*]*\*/g;

const MARKDOWN_CHAR_PATTERN = /[`*_~#>]/g;

export const UNSLOP_SYSTEM_BLOCK = [
  "Voice & copy rules:",
  "- Write startled villager speech using concrete physical nouns (tallow, soot, flour, sparks, feathers, iron, ash, wet wool, slate).",
  "- Keep spokenBark to 12 words or fewer, plain spoken text only.",
  "- Zero emojis, zero markdown, zero stage directions in brackets, asterisks, or parentheses.",
  "- Never write contrast constructions like 'not X, it is Y', 'not just X, but Y', 'more than just', or 'less about X, more about Y'.",
  `- Never use these words: ${BANNED_VOCABULARY.join(", ")}.`,
].join("\n");

export function findUnslopViolations(text: string): string[] {
  const normalized = text.replace(ZERO_WIDTH_PATTERN, "");
  const violations: string[] = [];
  const wordMatch = normalized.match(BANNED_WORD_PATTERN);
  if (wordMatch) {
    violations.push(`banned_word:${wordMatch[1].toLowerCase()}`);
  }
  for (const pattern of CONTRAST_CLICHE_PATTERNS) {
    const match = normalized.match(pattern);
    if (match) {
      violations.push(`contrast_cliche:${match[0]}`);
    }
  }
  return violations;
}

export function stripStageDirectionsAndMarkdown(raw: string): string {
  return raw
    .replace(ZERO_WIDTH_PATTERN, "")
    .replace(EMOJI_PATTERN, "")
    .replace(STAGE_DIRECTION_PATTERN, " ")
    .replace(MARKDOWN_CHAR_PATTERN, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/^["'\u201C\u201D]+|["'\u201C\u201D]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

const SANITIZE_FALLBACK_BARKS: Record<
  NpcId,
  Record<MythHypothesis, string>
> = {
  baker: {
    FIRE_BREATH: "Tallow sparks licked my crust! Oven-fiend took the lane!",
    FLIGHT: "Flour rose like feathers! Something beat wings above the kneading board!",
    ARMOUR: "Iron clanged past my oven door. My broom bounced clean off!",
    INVISIBILITY: "Ghost dust settled in my flour bin! Nobody stood there!",
    MUNDANE: "Draft blew soot from the flue. Mind the hot trays.",
  },
  child: {
    FIRE_BREATH: "Sparks! Red sparks jumped straight off its snout!",
    FLIGHT: "It hopped the awning with crooked soot wings! I saw it!",
    ARMOUR: "A walking kettle-knight clanked by the barrel! Shiny iron ribs!",
    INVISIBILITY: "Footprints crossed the flour cloud, only boots never touched!",
    MUNDANE: "Just a fat chimney rat kicking loose tallow pots.",
  },
  guard: {
    FIRE_BREATH: "Hot oil and sulfur! Keep water buckets by the south gate!",
    FLIGHT: "Shadow cleared the parapet. Fetch the weighted capture nets!",
    ARMOUR: "Heavy iron tread on cobbles. Lay slowing traps at the arch.",
    INVISIBILITY: "Latches rattle with zero shape behind. Scatter flour across thresholds!",
    MUNDANE: "Loose lantern hook, likely wind. Resume gate count.",
  },
  merchant: {
    FIRE_BREATH: "My tallow crate nearly flared! Flame-beast eats tallow for supper!",
    FLIGHT: "Ripped my canvas awning straight upward! Feathers in the till!",
    ARMOUR: "Stamped my brass scale flat like tin! Pure iron hide!",
    INVISIBILITY: "Coins lifted off the cloth in plain lamp light! Hollow thief!",
    MUNDANE: "Clumsy alley dog upset the crates again.",
  },
  blacksmith: {
    FIRE_BREATH: "Bellows never blew soot that bright! Furnace tongue in the street!",
    FLIGHT: "It swung past my tongs without touching ash! Upward draft!",
    ARMOUR: "Steel rang against steel by the quench tub! Riveted devil!",
    INVISIBILITY: "Tongs moved beside the coal rack with zero shadow!",
    MUNDANE: "Soot popped in the brazier. Shut the damper.",
  },
  innkeeper: {
    FIRE_BREATH: "Smut and sparks rolled under the taproom door! Bar the shutters!",
    FLIGHT: "Scraped the gable sign like claws on slate! Bolt the loft!",
    ARMOUR: "Cracked a stone step with one stomp! Iron beast outside!",
    INVISIBILITY: "A mug slid through dry flour! Air itself stole my tallow!",
    MUNDANE: "Rowdy patrons spilling grease on the porch again.",
  },
};

export function getSanitizeFallbackBark(
  npcId: NpcId,
  hypothesis: MythHypothesis,
): string {
  return SANITIZE_FALLBACK_BARKS[npcId][hypothesis];
}

export function sanitizeOrFallbackBark(
  rawBark: string,
  npcId: NpcId,
  hypothesis: MythHypothesis,
  maxLength = 70,
): { bark: string; sanitized: boolean } {
  const cleaned = stripStageDirectionsAndMarkdown(rawBark);
  const words = countWords(cleaned);
  const violations = findUnslopViolations(cleaned);

  if (
    cleaned.length === 0 ||
    words > 12 ||
    violations.length > 0
  ) {
    const fallback = getSanitizeFallbackBark(npcId, hypothesis);
    return { bark: fallback.slice(0, maxLength), sanitized: true };
  }

  if (cleaned.length > maxLength) {
    const trimmed = cleaned.slice(0, maxLength).replace(/\s+\S*$/, "").trim();
    if (trimmed.length === 0 || countWords(trimmed) > 12 || findUnslopViolations(trimmed).length > 0) {
      return { bark: getSanitizeFallbackBark(npcId, hypothesis).slice(0, maxLength), sanitized: true };
    }
    return { bark: trimmed, sanitized: true };
  }

  return { bark: cleaned, sanitized: cleaned !== rawBark.trim() };
}
