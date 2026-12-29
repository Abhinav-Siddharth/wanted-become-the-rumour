import { Howl, Howler } from "howler";
import type { NpcId, PowerType } from "@wanted/shared";
import { resolveAudioAssetUrl } from "../engine/types.js";

const NPC_VOICE_FILES: Record<NpcId, string[]> = {
  baker: ["voice_baker_1.wav", "voice_baker_2.wav", "gasp_baker.wav"],
  child: ["voice_child_1.wav", "voice_child_2.wav", "gasp_child.wav"],
  guard: ["voice_guard_1.wav", "voice_guard_2.wav", "gasp_guard.wav"],
  merchant: ["voice_merchant_1.wav", "voice_merchant_2.wav", "gasp_baker.wav"],
  blacksmith: ["voice_blacksmith_1.wav", "voice_blacksmith_2.wav", "gasp_guard.wav"],
  innkeeper: ["voice_innkeeper_1.wav", "voice_innkeeper_2.wav", "gasp_baker.wav"],
};

const D_MINOR_STEALTH_BASS = [
  146.83, 0, 174.61, 164.81, 146.83, 0, 220.0, 207.65,
  146.83, 174.61, 196.0, 207.65, 220.0, 0, 174.61, 164.81,
];

const D_MINOR_STEALTH_PLUCK = [
  587.33, 0, 0, 523.25, 440.0, 0, 466.16, 0,
  0, 440.0, 523.25, 0, 659.25, 0, 587.33, 0,
];

const D_MINOR_CHASE_BASS = [
  73.42, 73.42, 87.31, 73.42, 103.83, 73.42, 110.0, 87.31,
  73.42, 73.42, 87.31, 103.83, 110.0, 116.54, 110.0, 82.41,
];

const D_MINOR_CHASE_STAB = [
  293.66, 0, 349.23, 0, 415.3, 0, 440.0, 0,
  293.66, 0, 349.23, 0, 466.16, 440.0, 349.23, 329.63,
];

/**
 * Combines baked Gemini 3.8 TTS persona voice WAVs (loaded only if present in
 * the build-time asset manifest so absent files produce zero 404 console errors)
 * with an adaptive Web Audio thriller stealth/chase sequencer and playful
 * cartoon-mischief musical stingers.
 */
export class WantedAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private eavesdropFilter: BiquadFilterNode | null = null;
  private tensionOscA: OscillatorNode | null = null;
  private tensionOscB: OscillatorNode | null = null;
  private tensionGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private unlocked = false;
  private gameplayActive = false;
  private eavesdropActive = false;
  private activeMusic: "stealth" | "chase" = "stealth";
  private clockRemainingMs = 180_000;
  private hunterAlert = 0;

  private stealthHowl: Howl | null = null;
  private chaseHowl: Howl | null = null;
  private squeakHowl: Howl | null = null;
  private impGiggleHowl: Howl | null = null;
  private gaspHowls: Howl[] = [];
  private npcVoiceHowls = new Map<NpcId, Howl[]>();
  private npcVoiceCursor = new Map<NpcId, number>();
  private hunterVoiceHowls: Record<"spot" | "horn" | "counter", Howl | null> = {
    spot: null,
    horn: null,
    counter: null,
  };
  private lastVoiceAtMs = 0;
  private lastHunterSpotAtMs = 0;

  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private stepIdx = 0;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    this.unlocked = true;

    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        this.ctx = new AudioCtor();
        this.eavesdropFilter = this.ctx.createBiquadFilter();
        this.eavesdropFilter.type = "lowpass";
        this.eavesdropFilter.frequency.value = 18000;
        this.eavesdropFilter.Q.value = 1.0;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.5;

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.gameplayActive ? 0.58 : 0.22;

        this.musicGain.connect(this.eavesdropFilter);
        this.eavesdropFilter.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this.noiseBuffer = this.buildNoiseBuffer(0.3);
        this.startTensionDrone();
        this.startMusicSequencer();
      }
    } catch {
      this.ctx = null;
    }

    this.initOptionalHowls();
  }

  private buildNoiseBuffer(durationSec: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const len = Math.floor(this.ctx.sampleRate * durationSec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private loadHowl(file: string, volume: number, loop = false): Howl | null {
    const url = resolveAudioAssetUrl(file);
    if (!url) return null;
    return new Howl({ src: [url], volume, loop, html5: false });
  }

  private initOptionalHowls(): void {
    this.stealthHowl = this.loadHowl("stealth.mp3", this.muted ? 0 : 0.24, true);
    if (this.stealthHowl) this.stealthHowl.play();
    this.chaseHowl = this.loadHowl("chase.mp3", 0, true);

    this.squeakHowl = this.loadHowl("squeak_note.wav", 0.55);
    this.impGiggleHowl = this.loadHowl("imp_giggle.wav", 0.52);

    for (const file of ["gasp_baker.wav", "gasp_child.wav", "gasp_guard.wav"]) {
      const h = this.loadHowl(file, 0.45);
      if (h) this.gaspHowls.push(h);
    }

    for (const [npcId, files] of Object.entries(NPC_VOICE_FILES) as Array<[NpcId, string[]]>) {
      const list: Howl[] = [];
      for (const file of files) {
        const h = this.loadHowl(file, 0.56);
        if (h) list.push(h);
      }
      if (list.length > 0) {
        this.npcVoiceHowls.set(npcId, list);
      }
    }

    this.hunterVoiceHowls.spot = this.loadHowl("voice_hunter_spot.wav", 0.62);
    this.hunterVoiceHowls.horn = this.loadHowl("voice_hunter_horn.wav", 0.66);
    this.hunterVoiceHowls.counter = this.loadHowl("voice_hunter_counter.wav", 0.6);
  }

  private startTensionDrone(): void {
    if (!this.ctx || !this.musicGain || this.tensionOscA) return;
    try {
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      // Subtle eerie minor-second string swell (D3 + Eb3 / low D2 warmth)
      oscA.type = "triangle";
      oscA.frequency.value = 73.42; // D2
      oscB.type = "sine";
      oscB.frequency.value = 233.08; // Bb3 ominous shadow tone

      lp.type = "lowpass";
      lp.frequency.value = 320;

      gain.gain.value = 0.04;

      oscA.connect(lp);
      oscB.connect(lp);
      lp.connect(gain);
      gain.connect(this.musicGain);

      oscA.start();
      oscB.start();

      this.tensionOscA = oscA;
      this.tensionOscB = oscB;
      this.tensionGain = gain;
    } catch {
      // Ignore startup errors in headless browsers
    }
  }

  private startMusicSequencer(): void {
    if (!this.ctx || this.schedulerTimer !== null) return;
    this.nextStepTime = this.ctx.currentTime + 0.08;
    this.stepIdx = 0;

    this.schedulerTimer = setInterval(() => {
      if (!this.ctx || this.muted || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const lookahead = 0.16;

      while (this.nextStepTime < now + lookahead) {
        const isChase = this.activeMusic === "chase";
        const urgentClock = this.gameplayActive && this.clockRemainingMs < 45_000;
        const bpm = isChase ? 148 : urgentClock ? 128 : 114;
        const stepDur = 60 / bpm / 2; // eighth notes

        this.scheduleScoreStep(this.stepIdx % 16, this.nextStepTime, stepDur, isChase);
        this.nextStepTime += stepDur;
        this.stepIdx += 1;
      }
    }, 65);
  }

  private scheduleScoreStep(
    step: number,
    time: number,
    stepDur: number,
    isChase: boolean,
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const playScale = this.gameplayActive ? 1.0 : 0.34;

    if (!isChase) {
      // Sneaky D-harmonic-minor pizzicato bass & mischief pluck
      const bassNote = D_MINOR_STEALTH_BASS[step];
      if (bassNote > 0) {
        this.playPluck(bassNote, time, stepDur * 0.9, 0.11 * playScale, "triangle", 760);
      }

      const pluckNote = D_MINOR_STEALTH_PLUCK[step];
      if (pluckNote > 0 && this.gameplayActive) {
        this.playPluck(pluckNote, time, stepDur * 0.72, 0.048 * playScale, "sine", 2400);
      }

      // Soft brushed frame drum on downbeats
      if (step % 4 === 0) {
        this.playDrumThump(time, 92, 42, 0.13, 0.075 * playScale);
      } else if (step % 4 === 2 && this.gameplayActive) {
        this.playHatTick(time, 0.032, 2200, 0.022 * playScale);
      }

      // Suspenseful pocketwatch tick when sunrise approaches (< 45s)
      if (this.gameplayActive && this.clockRemainingMs < 45_000) {
        const doubleTick = this.clockRemainingMs < 20_000;
        if (doubleTick || step % 2 === 0) {
          this.playWatchTick(time, step % 2 === 0 ? 1950 : 1480, 0.055);
        }
      }
      return;
    }

    // CHASE MODE: 148 BPM war drums + urgent brass/cello stabs
    const cBass = D_MINOR_CHASE_BASS[step];
    if (cBass > 0) {
      this.playPluck(cBass, time, stepDur * 0.85, 0.17 * playScale, "sawtooth", 560);
    }

    const cStab = D_MINOR_CHASE_STAB[step];
    if (cStab > 0) {
      this.playPluck(cStab, time, stepDur * 0.65, 0.08 * playScale, "sawtooth", 1480);
    }

    if (step % 4 === 0 || step === 10) {
      this.playDrumThump(time, 128, 42, 0.14, 0.22 * playScale);
    }
    if (step % 4 === 2) {
      this.playHatTick(time, 0.085, 1650, 0.075 * playScale);
    } else if (step % 2 === 1) {
      this.playHatTick(time, 0.04, 3800, 0.032 * playScale);
    }

    if (this.gameplayActive && this.clockRemainingMs < 35_000 && step % 2 === 0) {
      this.playWatchTick(time, step % 4 === 0 ? 2100 : 1550, 0.06);
    }
  }

  private playPluck(
    freq: number,
    time: number,
    dur: number,
    amp: number,
    wave: OscillatorType,
    cutoff: number,
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);
    filt.type = "lowpass";
    filt.frequency.setValueAtTime(cutoff * 1.4, time);
    filt.frequency.exponentialRampToValueAtTime(Math.max(180, cutoff * 0.45), time + dur);
    gain.gain.setValueAtTime(0.0008, time);
    gain.gain.linearRampToValueAtTime(amp, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playDrumThump(
    time: number,
    startFreq: number,
    endFreq: number,
    dur: number,
    amp: number,
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + dur);
    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur + 0.02);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private playHatTick(time: number, dur: number, hpFreq: number, amp: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(hpFreq, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.musicGain);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private playWatchTick(time: number, freq: number, amp: number): void {
    if (!this.ctx || !this.eavesdropFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.65, time + 0.025);
    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.03);
    osc.connect(gain);
    gain.connect(this.eavesdropFilter);
    osc.start(time);
    osc.stop(time + 0.035);
  }

  public setUrgency(
    clockRemainingMs: number,
    hunterAlert: number,
    gameplayActive: boolean,
  ): void {
    this.clockRemainingMs = clockRemainingMs;
    this.hunterAlert = Math.max(0, Math.min(1, hunterAlert));
    this.gameplayActive = gameplayActive;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(gameplayActive ? 0.56 : 0.2, now, 0.2);
    }
    if (this.tensionGain && this.tensionOscB) {
      const clockPressure = gameplayActive ? Math.max(0, 1 - clockRemainingMs / 180_000) : 0;
      const lvl = 0.025 + Math.max(this.hunterAlert, clockPressure) * 0.055;
      this.tensionGain.gain.setTargetAtTime(this.activeMusic === "chase" ? lvl * 1.35 : lvl, now, 0.25);
      this.tensionOscB.frequency.setTargetAtTime(
        this.activeMusic === "chase" ? 207.65 : 233.08,
        now,
        0.35,
      );
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setEavesdrop(active: boolean): void {
    if (this.eavesdropActive === active) return;
    this.eavesdropActive = active;
    if (this.eavesdropFilter && this.ctx) {
      this.eavesdropFilter.frequency.setTargetAtTime(
        active ? 520 : 18000,
        this.ctx.currentTime,
        0.08,
      );
      this.eavesdropFilter.Q.setTargetAtTime(active ? 3.0 : 1.0, this.ctx.currentTime, 0.08);
    }
    if (this.stealthHowl) {
      this.stealthHowl.volume(this.muted ? 0 : active ? 0.1 : 0.24);
    }
  }

  public setMusicMood(mood: "stealth" | "chase"): void {
    if (this.activeMusic === mood) return;
    this.activeMusic = mood;
    if (this.stealthHowl && this.chaseHowl && !this.muted) {
      if (mood === "chase") {
        this.stealthHowl.fade(0.24, 0.04, 420);
        if (!this.chaseHowl.playing()) this.chaseHowl.play();
        this.chaseHowl.fade(0, 0.34, 420);
      } else {
        this.chaseHowl.fade(0.34, 0, 620);
        this.stealthHowl.fade(0.04, 0.24, 620);
      }
    }
  }

  public playNpcVoice(npcId: NpcId): void {
    if (this.muted) return;
    const now = performance.now();
    if (now - this.lastVoiceAtMs < 1350) return;

    const list = this.npcVoiceHowls.get(npcId);
    if (list && list.length > 0) {
      const idx = this.npcVoiceCursor.get(npcId) ?? 0;
      this.npcVoiceCursor.set(npcId, (idx + 1) % list.length);
      this.lastVoiceAtMs = now;
      list[idx].play();
      return;
    }
    this.playGasp();
  }

  public playHunterVoice(kind: "spot" | "horn" | "counter"): void {
    if (this.muted) return;
    const now = performance.now();
    if (kind === "spot" && now - this.lastHunterSpotAtMs < 7500) return;
    if (kind !== "horn" && now - this.lastVoiceAtMs < 1100) return;

    const h = this.hunterVoiceHowls[kind];
    if (h) {
      this.lastVoiceAtMs = now;
      if (kind === "spot") this.lastHunterSpotAtMs = now;
      h.play();
    }
  }

  public playSqueak(): void {
    if (this.muted) return;
    if (this.squeakHowl) {
      this.squeakHowl.play();
      return;
    }
    if (!this.ctx || !this.eavesdropFilter) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.07);
    osc.frequency.exponentialRampToValueAtTime(510, t + 0.16);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain);
    gain.connect(this.eavesdropFilter);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  public playPropTopple(propTags: string[]): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    const joined = propTags.join(" ");
    const metallic = /iron|metal|chain|ring/.test(joined);
    const fiery = /spark|sulfur|ember|tallow/.test(joined);

    // Tactile crash/spill noise burst
    const buf = this.noiseBuffer ?? this.buildNoiseBuffer(0.24);
    if (buf) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = fiery ? "bandpass" : "lowpass";
      filter.frequency.value = fiery ? 1400 : metallic ? 900 : 620;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.26, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.eavesdropFilter);
      noise.start(t);
      noise.stop(t + 0.24);
    }

    // Playful cartoon-mischief bassoon/marimba riff: F3 -> F#3 -> G3 -> D4 pop
    const notes: ReadonlyArray<[number, number, number]> = [
      [174.61, 0.05, 0.07],
      [185.0, 0.11, 0.07],
      [196.0, 0.17, 0.08],
      [293.66, 0.24, 0.14],
    ];
    for (const [freq, delay, dur] of notes) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = metallic ? "square" : "triangle";
      osc.frequency.setValueAtTime(freq, t + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + delay + dur);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.14, t + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
      osc.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.02);
    }
  }

  public playCloseDodgeSting(): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    // Cheeky 3-note syncopated "missed me!" brass/whistle flourish
    const notes: ReadonlyArray<[number, number, number]> = [
      [587.33, 0, 0.07],
      [698.46, 0.065, 0.07],
      [880.0, 0.13, 0.17],
    ];
    for (const [freq, delay, dur] of notes) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.08, t + delay + dur);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.16, t + delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
      osc.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.02);
    }
  }

  public playStreakSting(streak: number): void {
    if (this.muted) return;
    if (streak >= 2 && this.impGiggleHowl && performance.now() - this.lastVoiceAtMs > 1800) {
      this.lastVoiceAtMs = performance.now();
      this.impGiggleHowl.play();
    }
    if (!this.ctx || !this.eavesdropFilter) return;
    const t = this.ctx.currentTime;
    const shift = Math.min(4, Math.max(0, streak - 1)) * 2;
    const root = 523.25 * Math.pow(2, shift / 12);
    for (const [mult, delay] of [
      [1, 0],
      [1.25, 0.055],
      [1.5, 0.11],
    ] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(root * mult, t + delay);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.12, t + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.22);
      osc.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t + delay);
      osc.stop(t + delay + 0.24);
    }
  }

  public playKeyPickupSting(): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    // Sparkling celesta triad arpeggio: F5 -> A5 -> C6 -> F6
    const freqs = [698.46, 880.0, 1046.5, 1396.91];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.eavesdropFilter) return;
      const delay = idx * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t + delay);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.16, t + delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.42);
      osc.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t + delay);
      osc.stop(t + delay + 0.45);
    });
  }

  public playGasp(): void {
    if (this.muted) return;
    if (this.gaspHowls.length > 0) {
      const idx = Math.floor(Math.random() * this.gaspHowls.length);
      this.gaspHowls[idx].play();
      return;
    }
    if (!this.ctx || !this.eavesdropFilter) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(310, t);
    osc.frequency.exponentialRampToValueAtTime(610, t + 0.1);
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1100;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this.eavesdropFilter);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  public playBell(): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    for (const [freq, amp, dur] of [
      [523.25, 0.22, 1.3],
      [1046.5, 0.12, 0.9],
      [1567.98, 0.06, 0.6],
    ] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  public playManifestCinematic(power: PowerType): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    const baseFreq =
      power === "FIRE_BREATH"
        ? 110
        : power === "FLIGHT"
          ? 220
          : power === "ARMOUR"
            ? 82.4
            : 164.8;

    for (const [mult, delay, dur] of [
      [1, 0, 1.3],
      [1.5, 0.08, 1.2],
      [2, 0.16, 1.0],
    ] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(220, t + delay);
      lp.frequency.exponentialRampToValueAtTime(1600, t + delay + 0.35);
      lp.frequency.exponentialRampToValueAtTime(280, t + delay + dur);
      osc.frequency.setValueAtTime(baseFreq * mult, t + delay);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.14, t + delay + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.03);
    }
  }

  public playPowerBurst(power: PowerType): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (power === "FIRE_BREATH") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(65, t + 0.35);
    } else if (power === "FLIGHT") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.25);
    } else if (power === "ARMOUR") {
      osc.type = "square";
      osc.frequency.setValueAtTime(95, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.28);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(760, t);
      osc.frequency.exponentialRampToValueAtTime(190, t + 0.4);
    }
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(g);
    g.connect(this.eavesdropFilter);
    osc.start(t);
    osc.stop(t + 0.42);
  }

  public playCrackWarning(): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.setValueAtTime(310, t + 0.11);
    osc.frequency.setValueAtTime(260, t + 0.22);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(g);
    g.connect(this.eavesdropFilter);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  public playHornBlast(): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    for (const [freq, delay] of [
      [146.83, 0],
      [220.0, 0.06],
    ] as const) {
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq * 0.94, t + delay);
      osc.frequency.linearRampToValueAtTime(freq, t + delay + 0.09);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.86, t + delay + 0.72);
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(420, t + delay);
      lp.frequency.linearRampToValueAtTime(1180, t + delay + 0.16);
      lp.frequency.exponentialRampToValueAtTime(320, t + delay + 0.75);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.16, t + delay + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.76);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t + delay);
      osc.stop(t + delay + 0.78);
    }
  }

  public playSealShatter(): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1400;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      noise.connect(hp);
      hp.connect(ng);
      ng.connect(this.eavesdropFilter);
      noise.start(t);
      noise.stop(t + 0.23);
    }

    for (const [freq, delay, dur] of [
      [880, 0, 0.34],
      [1318.5, 0.04, 0.28],
      [659.25, 0.08, 0.42],
    ] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, t + delay + dur);
      g.gain.setValueAtTime(0.14, t + delay);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
      osc.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.02);
    }
  }

  public playDodgeRoll(): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    const buf = this.noiseBuffer;
    if (buf) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(460, t);
      bp.frequency.exponentialRampToValueAtTime(1100, t + 0.12);
      bp.Q.value = 1.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      noise.connect(bp);
      bp.connect(g);
      g.connect(this.eavesdropFilter);
      noise.start(t);
      noise.stop(t + 0.17);
    }
  }

  public playHeartHit(): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(185, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.24);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 640;
    g.gain.setValueAtTime(0.26, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.eavesdropFilter);
    osc.start(t);
    osc.stop(t + 0.27);
  }

  public playHideoutPop(entering = true): void {
    if (!this.ctx || !this.eavesdropFilter || this.muted) return;
    const t = this.ctx.currentTime;
    // Playful xylophone/woodblock barrel-dive run!
    const seq = entering
      ? [523.25, 659.25, 783.99, 1046.5]
      : [1046.5, 783.99, 622.25];
    seq.forEach((freq, i) => {
      if (!this.ctx || !this.eavesdropFilter) return;
      const delay = i * 0.042;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t + delay);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.15, t + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.11);
      osc.connect(g);
      g.connect(this.eavesdropFilter);
      osc.start(t + delay);
      osc.stop(t + delay + 0.13);
    });
  }

  public dispose(): void {
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.stealthHowl?.unload();
    this.chaseHowl?.unload();
    this.squeakHowl?.unload();
    this.squeakHowl = null;
    this.impGiggleHowl?.unload();
    this.impGiggleHowl = null;
    for (const h of this.gaspHowls) h.unload();
    this.gaspHowls = [];
    for (const list of this.npcVoiceHowls.values()) {
      for (const h of list) h.unload();
    }
    this.npcVoiceHowls.clear();
    this.hunterVoiceHowls.spot?.unload();
    this.hunterVoiceHowls.horn?.unload();
    this.hunterVoiceHowls.counter?.unload();
    this.hunterVoiceHowls = { spot: null, horn: null, counter: null };
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
