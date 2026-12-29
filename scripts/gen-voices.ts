import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const AUDIO_DIR = path.join(REPO_ROOT, "apps/web/public/assets/audio");

const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || "gdp-event-kcojul";
const ACCOUNT = process.env.GCP_ACCOUNT || "abhinavsid16@gmail.com";
const LOCATION = "global";
const PRIMARY_TTS_MODEL = "gemini-3.8-flash-tts";
const FALLBACK_TTS_MODEL = "gemini-3.8-flash-lite-tts";

interface VoiceJob {
  filename: string;
  voice: string;
  style: string;
  text: string;
}

// Concrete medieval villager and Hunter voice lines (<= 12 words, zero slop)
const VOICE_JOBS: VoiceJob[] = [
  {
    filename: "voice_baker_1.wav",
    voice: "Orus",
    style: "startled older village baker gasping in alarm, theatrical warm voice",
    text: "Mercy! Orange sparks right by the flour sacks!",
  },
  {
    filename: "voice_baker_2.wav",
    voice: "Orus",
    style: "nervous village baker sniffing scorched air, hushed urgency",
    text: "<sigh> Smells of scorched tallow and dragon smoke!",
  },
  {
    filename: "voice_child_1.wav",
    voice: "Leda",
    style: "excited imaginative child pointing upward in awe, bright quick voice",
    text: "Whoa! Did you see feathers above the roof?",
  },
  {
    filename: "voice_child_2.wav",
    voice: "Leda",
    style: "mischievous delighted child giggling in surprise",
    text: "<laugh> Catch it! A real shadow sprite!",
  },
  {
    filename: "voice_guard_1.wav",
    voice: "Charon",
    style: "gruff sceptical medieval watchman demanding evidence, low steady tone",
    text: "Halt! Show me hard proof, or stand aside.",
  },
  {
    filename: "voice_guard_2.wav",
    voice: "Charon",
    style: "alert watchman barking orders into a dark cobblestone alley",
    text: "Iron clanged in the lane! Eyes sharp!",
  },
  {
    filename: "voice_merchant_1.wav",
    voice: "Aoede",
    style: "gossip-obsessed medieval merchant whispering eagerly to a neighbor",
    text: "Psst! <short pause> Half the square swears it breathes fire!",
  },
  {
    filename: "voice_merchant_2.wav",
    voice: "Aoede",
    style: "flustered frantic merchant scrambling to guard wares",
    text: "My stalls! Lock the strongbox, it broke loose!",
  },
  {
    filename: "voice_blacksmith_1.wav",
    voice: "Fenrir",
    style: "deep booming practical blacksmith impressed by sheer strength",
    text: "By the anvil! That hide rang like plate!",
  },
  {
    filename: "voice_blacksmith_2.wav",
    voice: "Fenrir",
    style: "rough foundry smith alarmed by slamming iron gates",
    text: "Sparks and soot! Something heavy rammed the gate!",
  },
  {
    filename: "voice_innkeeper_1.wav",
    voice: "Kore",
    style: "persuasive worldly tavern keeper leaning in to share a secret",
    text: "Listen close. <short pause> Three folk saw it vanish.",
  },
  {
    filename: "voice_innkeeper_2.wav",
    voice: "Kore",
    style: "urgent tavern keeper shouting across a crowded hall",
    text: "Bar the cellar door! The poster ink bleeds!",
  },
  {
    filename: "voice_hunter_spot.wav",
    voice: "Zephyr",
    style: "sharp ruthless hunter captain spotting quarry in the shadows",
    text: "There! Corner the beast before dawn breaks!",
  },
  {
    filename: "voice_hunter_horn.wav",
    voice: "Fenrir",
    style: "commanding hunter officer rallying a squad over cobblestones",
    text: "Sound the horn! Seal both stone bridges!",
  },
  {
    filename: "voice_hunter_counter.wav",
    voice: "Orus",
    style: "barking drill sergeant ordering hunters to grab nets and buckets",
    text: "Arm the counter-racks! Block every gate!",
  },
  {
    filename: "imp_giggle.wav",
    voice: "Puck",
    style: "tiny playful mischievous furry creature chuckling cheekily, very short",
    text: "<laugh> Heh!",
  },
];

function getAccessToken(): string {
  const out = execFileSync(
    "gcloud",
    ["auth", "print-access-token", `--account=${ACCOUNT}`, "--quiet"],
    { encoding: "utf8" },
  ).trim();
  if (!out) {
    throw new Error(`Empty access token returned for ${ACCOUNT}`);
  }
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function synthesizeWithModel(
  token: string,
  model: string,
  job: VoiceJob,
): Promise<{ bytes: Buffer; mime: string } | null> {
  const url = `https://aiplatform.googleapis.com/v1beta1/projects/${PROJECT_ID}/locations/${LOCATION}/publishers/google/models/${model}:generateContent`;
  const body = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: job.text,
            speechMetadata: { style: job.style },
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: job.voice },
        },
      },
    },
  };

  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "x-goog-user-project": PROJECT_ID,
      },
      body: JSON.stringify(body),
    });

    if (res.status === 429) {
      const waitMs = 1500 * Math.pow(2, attempt);
      console.warn(`[tts:429] ${job.filename} (${model}) waiting ${waitMs}ms...`);
      await sleep(waitMs);
      continue;
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn(
        `[tts:err] ${job.filename} (${model}) HTTP ${res.status}: ${text.slice(0, 260)}`,
      );
      return null;
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { data?: string; mimeType?: string };
          }>;
        };
      }>;
    };
    const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!part?.inlineData?.data) {
      console.warn(`[tts:empty] ${job.filename} (${model}) returned no inline audio data`);
      return null;
    }
    return {
      bytes: Buffer.from(part.inlineData.data, "base64"),
      mime: part.inlineData.mimeType ?? "audio/wav",
    };
  }
  return null;
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  const token = getAccessToken();

  let generated = 0;
  let skipped = 0;
  let failed = 0;

  for (const job of VOICE_JOBS) {
    const outPath = path.join(AUDIO_DIR, job.filename);
    if (!force && fs.existsSync(outPath) && fs.statSync(outPath).size > 2048) {
      console.log(`[tts:skip] ${job.filename} (${fs.statSync(outPath).size} bytes)`);
      skipped += 1;
      continue;
    }

    const started = Date.now();
    let result = await synthesizeWithModel(token, PRIMARY_TTS_MODEL, job);
    let usedModel = PRIMARY_TTS_MODEL;
    if (!result) {
      result = await synthesizeWithModel(token, FALLBACK_TTS_MODEL, job);
      usedModel = FALLBACK_TTS_MODEL;
    }

    if (result) {
      fs.writeFileSync(outPath, result.bytes);
      console.log(
        `[tts:ok] ${job.filename} (${result.bytes.length} bytes, ${result.mime}, ${usedModel}, ${Date.now() - started}ms)`,
      );
      generated += 1;
    } else {
      failed += 1;
    }
    await sleep(420);
  }

  console.log(`[tts:done] generated=${generated} skipped=${skipped} failed=${failed}`);
  if (generated === 0 && skipped === 0 && failed > 0) {
    process.exit(1);
  }
}

void main();
