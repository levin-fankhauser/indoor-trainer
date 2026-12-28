import type { MatchWhistleKind } from "@shared/types";
import konterClipUrl from "../assets/audio/coach/konter.mp3";
import zweikampfClipUrl from "../assets/audio/coach/zweikampf.mp3";

const REACTIVE_CLIP_URLS: Record<string, string> = {
  konter: konterClipUrl,
  zweikampf: zweikampfClipUrl,
};

export type AudioPreviewId =
  | "countdown-go"
  | "end-countdown"
  | "effort-end"
  | "konter"
  | "zweikampf"
  | "whistle-kickoff"
  | "whistle-halftime"
  | "whistle-fulltime"
  | "erg-up"
  | "erg-down"
  | "shift"
  | "disconnect"
  | "complete";

interface ToneOptions {
  frequencyHz: number;
  durationSec: number;
  peakGain: number;
  volumePct: number;
  delaySec?: number;
  waveform?: OscillatorType;
  harmonicGain?: number;
  attackSec?: number;
}

function clampVolumePct(volumePct: number): number {
  if (!Number.isFinite(volumePct)) return 80;
  return Math.max(0, Math.min(100, volumePct));
}

function webAudioVolumeScale(volumePct: number): number {
  const clamped = clampVolumePct(volumePct);
  if (clamped <= 0) return 0;
  return (clamped / 100) ** 1.35;
}

function mediaVolumeScale(volumePct: number): number {
  return clampVolumePct(volumePct) / 100;
}

function normalizeCueKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/g, "");
}

function resolveReactiveClipUrl(keys: string[]): string | null {
  for (const rawKey of keys) {
    const key = normalizeCueKey(rawKey);
    if (key && key in REACTIVE_CLIP_URLS) {
      return REACTIVE_CLIP_URLS[key];
    }
  }
  return null;
}

export class AudioCuesEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private clipElements = new Map<string, HTMLAudioElement>();
  private activeClip: HTMLAudioElement | null = null;
  private pendingClipTimer: ReturnType<typeof setTimeout> | null = null;
  private previewTimers: Array<ReturnType<typeof setTimeout>> = [];

  unlock(): void {
    const AudioCtx = this.getAudioContextCtor();
    if (AudioCtx) {
      try {
        if (!this.ctx) {
          this.ctx = new AudioCtx();
        }
        if (this.ctx.state === "suspended") {
          void this.ctx.resume().catch(() => {});
        }
      } catch {
        // Audio playback is optional and must never break workout execution.
      }
    }

    this.preloadReactiveClips();
  }

  playCountdownTick(sec: 3 | 2 | 1, enabled: boolean, volumePct = 80): void {
    if (!enabled) return;
    const isFinal = sec === 1;
    this.playTone({
      frequencyHz: isFinal ? 880 : 587,
      durationSec: isFinal ? 0.095 : 0.085,
      peakGain: isFinal ? 0.18 : 0.14,
      volumePct,
      waveform: "sine",
      harmonicGain: 0.18,
    });
  }

  playEndCountdownTick(sec: 3 | 2 | 1, enabled: boolean, volumePct = 80): void {
    if (!enabled) return;
    const isFinal = sec === 1;
    this.playTone({
      frequencyHz: isFinal ? 523 : 440,
      durationSec: isFinal ? 0.075 : 0.065,
      peakGain: isFinal ? 0.11 : 0.09,
      volumePct,
      waveform: "sine",
      harmonicGain: 0.12,
    });
  }

  playGoCue(enabled: boolean, volumePct = 80): void {
    if (!enabled) return;
    this.playTone({
      frequencyHz: 1046,
      durationSec: 0.13,
      peakGain: 0.2,
      volumePct,
      waveform: "triangle",
      harmonicGain: 0.18,
    });
    this.playTone({
      frequencyHz: 1318,
      durationSec: 0.19,
      peakGain: 0.18,
      volumePct,
      delaySec: 0.085,
      waveform: "sine",
      harmonicGain: 0.2,
    });
  }

  playEffortEndCue(enabled: boolean, volumePct = 80): void {
    if (!enabled) return;
    this.playTone({
      frequencyHz: 784,
      durationSec: 0.1,
      peakGain: 0.15,
      volumePct,
      waveform: "sine",
      harmonicGain: 0.18,
    });
    this.playTone({
      frequencyHz: 523,
      durationSec: 0.19,
      peakGain: 0.16,
      volumePct,
      delaySec: 0.095,
      waveform: "sine",
      harmonicGain: 0.14,
    });
  }

  playErgStepCue(
    direction: "up" | "down",
    enabled: boolean,
    volumePct = 80,
  ): void {
    if (!enabled) return;
    const first = direction === "up" ? 523 : 587;
    const second = direction === "up" ? 659 : 440;
    this.playTone({
      frequencyHz: first,
      durationSec: 0.065,
      peakGain: 0.085,
      volumePct,
      waveform: "sine",
      harmonicGain: 0.14,
    });
    this.playTone({
      frequencyHz: second,
      durationSec: 0.09,
      peakGain: 0.09,
      volumePct,
      delaySec: 0.075,
      waveform: "sine",
      harmonicGain: 0.14,
    });
  }

  playWhistleCue(
    kind: MatchWhistleKind,
    enabled: boolean,
    volumePct = 80,
  ): void {
    if (!enabled) return;
    if (kind === "kickoff") {
      // Bright 3-note rising triad
      this.playTone({
        frequencyHz: 784,
        durationSec: 0.085,
        peakGain: 0.17,
        volumePct,
        delaySec: 0,
        waveform: "triangle",
        harmonicGain: 0.18,
      });
      this.playTone({
        frequencyHz: 1046,
        durationSec: 0.085,
        peakGain: 0.19,
        volumePct,
        delaySec: 0.075,
        waveform: "triangle",
        harmonicGain: 0.18,
      });
      this.playTone({
        frequencyHz: 1568,
        durationSec: 0.21,
        peakGain: 0.2,
        volumePct,
        delaySec: 0.15,
        waveform: "sine",
        harmonicGain: 0.2,
      });
    } else if (kind === "halftime") {
      // Clean double descending pair
      this.playTone({
        frequencyHz: 880,
        durationSec: 0.09,
        peakGain: 0.15,
        volumePct,
        delaySec: 0,
        waveform: "sine",
        harmonicGain: 0.18,
      });
      this.playTone({
        frequencyHz: 659,
        durationSec: 0.13,
        peakGain: 0.15,
        volumePct,
        delaySec: 0.09,
        waveform: "sine",
        harmonicGain: 0.16,
      });
      this.playTone({
        frequencyHz: 880,
        durationSec: 0.09,
        peakGain: 0.15,
        volumePct,
        delaySec: 0.32,
        waveform: "sine",
        harmonicGain: 0.18,
      });
      this.playTone({
        frequencyHz: 659,
        durationSec: 0.2,
        peakGain: 0.16,
        volumePct,
        delaySec: 0.41,
        waveform: "sine",
        harmonicGain: 0.14,
      });
    } else {
      // Decisive 3-step descending C-major resolution
      this.playTone({
        frequencyHz: 1046,
        durationSec: 0.1,
        peakGain: 0.17,
        volumePct,
        delaySec: 0,
        waveform: "triangle",
        harmonicGain: 0.18,
      });
      this.playTone({
        frequencyHz: 784,
        durationSec: 0.1,
        peakGain: 0.17,
        volumePct,
        delaySec: 0.1,
        waveform: "triangle",
        harmonicGain: 0.18,
      });
      this.playTone({
        frequencyHz: 523,
        durationSec: 0.28,
        peakGain: 0.19,
        volumePct,
        delaySec: 0.2,
        waveform: "sine",
        harmonicGain: 0.16,
      });
    }
  }

  playReactiveCommandCue(
    commandId: string,
    label: string,
    audioEnabled: boolean,
    speechEnabled: boolean,
    volumePct = 80,
  ): void {
    if (audioEnabled) {
      this.playTone({
        frequencyHz: 880,
        durationSec: 0.085,
        peakGain: 0.2,
        volumePct,
        waveform: "triangle",
        harmonicGain: 0.18,
      });
      this.playTone({
        frequencyHz: 1175,
        durationSec: 0.11,
        peakGain: 0.21,
        volumePct,
        delaySec: 0.1,
        waveform: "triangle",
        harmonicGain: 0.18,
      });
      this.playTone({
        frequencyHz: 1397,
        durationSec: 0.16,
        peakGain: 0.19,
        volumePct,
        delaySec: 0.21,
        waveform: "sine",
        harmonicGain: 0.2,
      });
    }
    if (speechEnabled) {
      this.playReactiveVoice(
        commandId,
        label,
        audioEnabled ? 140 : 0,
        volumePct,
      );
    }
  }

  playShiftClick(
    direction: "up" | "down",
    enabled: boolean,
    volumePct = 80,
  ): void {
    if (!enabled) return;
    const scale = webAudioVolumeScale(volumePct);
    if (scale <= 0) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const start = ctx.currentTime;
      const noiseBuf = this.getNoiseBuffer(ctx);
      if (noiseBuf) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(direction === "up" ? 2400 : 1500, start);
        filter.Q.setValueAtTime(3.2, start);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.11 * scale, start + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.018);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(start);
        src.stop(start + 0.025);
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(direction === "up" ? 1150 : 780, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.06 * scale, start + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.014);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.02);
    } catch {
      // Ignore synthesis errors cleanly.
    }
  }

  playLapCue(enabled: boolean, volumePct = 80): void {
    if (!enabled) return;
    this.playTone({
      frequencyHz: 880,
      durationSec: 0.065,
      peakGain: 0.14,
      volumePct,
      waveform: "sine",
      harmonicGain: 0.18,
    });
  }

  playDisconnectWarningCue(enabled: boolean, volumePct = 80): void {
    if (!enabled) return;
    const scale = webAudioVolumeScale(volumePct);
    if (scale <= 0) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    for (const delaySec of [0, 0.28]) {
      try {
        const start = ctx.currentTime + delaySec;
        const stop = start + 0.16;

        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = "triangle";
        osc.frequency.setValueAtTime(330, start);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(900, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.24 * scale, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, stop);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(stop + 0.02);
      } catch {
        // Ignore synthesis errors cleanly.
      }
    }
  }

  playWorkoutCompleteCue(enabled: boolean, volumePct = 80): void {
    if (!enabled) return;
    const notes = [
      { f: 523, d: 0.12, g: 0.16, t: 0 },
      { f: 659, d: 0.12, g: 0.16, t: 0.12 },
      { f: 784, d: 0.14, g: 0.17, t: 0.24 },
      { f: 1046, d: 0.3, g: 0.2, t: 0.39 },
    ];
    for (const note of notes) {
      this.playTone({
        frequencyHz: note.f,
        durationSec: note.d,
        peakGain: note.g,
        volumePct,
        delaySec: note.t,
        waveform: "triangle",
        harmonicGain: 0.2,
      });
    }
  }

  previewSignal(id: AudioPreviewId, volumePct = 80): void {
    this.unlock();
    this.clearPreviewTimers();
    this.stopActiveVoice();

    switch (id) {
      case "countdown-go":
        this.playCountdownTick(3, true, volumePct);
        this.previewTimers.push(
          setTimeout(() => this.playCountdownTick(2, true, volumePct), 450),
          setTimeout(() => this.playCountdownTick(1, true, volumePct), 900),
          setTimeout(() => this.playGoCue(true, volumePct), 1350),
        );
        break;
      case "end-countdown":
        this.playEndCountdownTick(3, true, volumePct);
        this.previewTimers.push(
          setTimeout(() => this.playEndCountdownTick(2, true, volumePct), 420),
          setTimeout(() => this.playEndCountdownTick(1, true, volumePct), 840),
          setTimeout(() => this.playEffortEndCue(true, volumePct), 1260),
        );
        break;
      case "effort-end":
        this.playEffortEndCue(true, volumePct);
        break;
      case "konter":
        this.playReactiveCommandCue("konter", "Konter", true, true, volumePct);
        break;
      case "zweikampf":
        this.playReactiveCommandCue(
          "zweikampf",
          "Zweikampf",
          true,
          true,
          volumePct,
        );
        break;
      case "whistle-kickoff":
        this.playWhistleCue("kickoff", true, volumePct);
        break;
      case "whistle-halftime":
        this.playWhistleCue("halftime", true, volumePct);
        break;
      case "whistle-fulltime":
        this.playWhistleCue("fulltime", true, volumePct);
        break;
      case "erg-up":
        this.playErgStepCue("up", true, volumePct);
        break;
      case "erg-down":
        this.playErgStepCue("down", true, volumePct);
        break;
      case "shift":
        this.playShiftClick("up", true, volumePct);
        this.previewTimers.push(
          setTimeout(() => this.playShiftClick("down", true, volumePct), 180),
        );
        break;
      case "disconnect":
        this.playDisconnectWarningCue(true, volumePct);
        break;
      case "complete":
        this.playWorkoutCompleteCue(true, volumePct);
        break;
    }
  }

  private clearPreviewTimers(): void {
    for (const timer of this.previewTimers) {
      clearTimeout(timer);
    }
    this.previewTimers = [];
  }

  private preloadReactiveClips(): void {
    if (typeof Audio === "undefined") return;
    for (const url of Object.values(REACTIVE_CLIP_URLS)) {
      if (this.clipElements.has(url)) continue;
      try {
        const audio = new Audio(url);
        audio.preload = "auto";
        this.clipElements.set(url, audio);
      } catch {
        // Preloading is best-effort only.
      }
    }
  }

  private stopActiveVoice(): void {
    if (this.pendingClipTimer !== null) {
      clearTimeout(this.pendingClipTimer);
      this.pendingClipTimer = null;
    }
    if (this.activeClip) {
      try {
        this.activeClip.pause();
        this.activeClip.currentTime = 0;
      } catch {
        // Ignore media reset errors.
      }
      this.activeClip = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Speech synthesis is optional.
      }
    }
  }

  private playReactiveVoice(
    commandId: string,
    label: string,
    delayMs: number,
    volumePct: number,
  ): void {
    this.stopActiveVoice();
    const vol = mediaVolumeScale(volumePct);
    if (vol <= 0) return;

    const clipUrl = resolveReactiveClipUrl([commandId, label]);
    const run = () => {
      this.pendingClipTimer = null;
      if (clipUrl) {
        this.playClipUrl(clipUrl, label, volumePct);
      } else {
        this.speak(label, volumePct);
      }
    };

    if (delayMs > 0) {
      this.pendingClipTimer = setTimeout(run, delayMs);
    } else {
      run();
    }
  }

  private playClipUrl(
    url: string,
    fallbackText: string,
    volumePct: number,
  ): void {
    const vol = mediaVolumeScale(volumePct);
    if (vol <= 0) return;

    if (typeof Audio === "undefined") {
      this.speak(fallbackText, volumePct);
      return;
    }

    try {
      let audio = this.clipElements.get(url);
      if (!audio) {
        audio = new Audio(url);
        audio.preload = "auto";
        this.clipElements.set(url, audio);
      }
      audio.volume = vol;
      audio.currentTime = 0;
      this.activeClip = audio;
      void audio.play().catch(() => {
        if (this.activeClip === audio) {
          this.activeClip = null;
        }
        this.speak(fallbackText, volumePct);
      });
    } catch {
      this.speak(fallbackText, volumePct);
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    try {
      const length = Math.floor(ctx.sampleRate * 0.6);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private getAudioContextCtor(): typeof AudioContext | null {
    if (typeof window === "undefined") return null;
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    return win.AudioContext ?? win.webkitAudioContext ?? null;
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      this.unlock();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone({
    frequencyHz,
    durationSec,
    peakGain,
    volumePct,
    delaySec = 0,
    waveform = "sine",
    harmonicGain = 0.2,
    attackSec = 0.008,
  }: ToneOptions): void {
    const scale = webAudioVolumeScale(volumePct);
    if (scale <= 0) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const start = ctx.currentTime + delaySec;
      const stop = start + durationSec;

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, start);
      masterGain.gain.linearRampToValueAtTime(
        peakGain * scale,
        start + attackSec,
      );
      masterGain.gain.exponentialRampToValueAtTime(0.0001, stop);
      masterGain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      osc.type = waveform;
      osc.frequency.setValueAtTime(frequencyHz, start);
      osc.connect(masterGain);
      osc.start(start);
      osc.stop(stop + 0.02);

      if (harmonicGain > 0) {
        const overtone = ctx.createOscillator();
        const overtoneGain = ctx.createGain();
        overtone.type = "sine";
        overtone.frequency.setValueAtTime(frequencyHz * 2, start);
        overtoneGain.gain.setValueAtTime(harmonicGain, start);
        overtone.connect(overtoneGain);
        overtoneGain.connect(masterGain);
        overtone.start(start);
        overtone.stop(stop + 0.02);
      }
    } catch {
      // Ignore synthesis errors cleanly.
    }
  }

  private speak(text: string, volumePct: number): void {
    const vol = mediaVolumeScale(volumePct);
    if (vol <= 0) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "de-DE";
      utterance.rate = 1.15;
      utterance.volume = vol;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech synthesis is optional.
    }
  }
}

export const audioCues = new AudioCuesEngine();
